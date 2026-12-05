# -*- coding: utf-8 -*-
"""B8-01: Bohrungen am richtigen Höhenbezug, unabhängig mit FreeCAD gemessen (läuft nativ in FreeCADCmd, Gruppe NATIVE_MODULES).

Die Projekte entsprechen dem, was das Bohrungs-Panel erzeugt (Startpunkt des Sacklochs = Oberkante der Form minus Tiefe). Gemessen wird
am exportierten STEP-Körper ohne Annahmen über das Koordinatensystem (gilt auch für gedrehte und verschobene Körper):
  * Zylinderfläche der Bohrung: Radius, Achsrichtung und axiale Ausdehnung (= Tiefe),
  * Eintrittsseite: Abstand der Zylinderoberkante zur höchsten Körperkante entlang der Achse (0 = die Bohrung beginnt oben),
  * Restboden: Abstand der Zylinderunterkante zur tiefsten Körperkante entlang der Achse, zusätzlich über den Schnitt einer Linie
    durch die Bohrachse mit dem Körper,
  * Volumen (genügt allein nicht: ein falsch positioniertes Loch kann das richtige Volumen haben).

„Oben“ ist ohne Koordinatenannahme nicht bestimmbar (ein nach unten geöffnetes Loch mit Deckel sieht geometrisch wie ein gültiges Sackloch
aus). Jeder Testkörper trägt deshalb eine kleine Markiernase (Zylinder Ø 1,2 mm, 1,5 mm hoch) auf seiner Oberseite; ihre Richtung vom
Fuß zur Spitze ist die Richtung „oben“ im exportierten (verschobenen, gedrehten) Körper.
"""

import math
import tempfile
import unittest
from pathlib import Path

try:
    import FreeCAD as App
    import Part

    MIT_FREECAD = True
except ImportError:
    MIT_FREECAD = False

R = 1.6585  # Ø 3,317 mm


def platte(z=0.0, h=4.0, b=61.0, t=43.0, **kw):
    f = {"typ": "rechteck", "x": 0, "y": 0, "b": b, "t": t, "loch": False, "h_mm": h}
    if z:
        f["z_mm"] = z
    f.update(kw)
    return f


def sack(oberkante, tiefe, x=30.5, y=21.5, r=R):
    """Sackloch wie vom Panel erzeugt: Start = Oberkante − Tiefe (nie negativ), Werkzeughöhe Tiefe + 1."""
    return {"typ": "kreis", "x": x, "y": y, "r": r, "loch": True, "sackloch": True,
            "z_mm": max(0.0, round(oberkante - tiefe, 9)), "h_mm": round(tiefe + 1, 9)}


NASE_R = 0.6
NASE_H = 1.5


def nase(oberkante, x=3.0, y=3.0):
    """Markiernase auf der Oberseite (Material, steht über der Oberkante)."""
    return {"typ": "kreis", "x": x, "y": y, "r": NASE_R, "loch": False, "z_mm": oberkante, "h_mm": NASE_H}


NASE_VOLUMEN = math.pi * NASE_R ** 2 * NASE_H


@unittest.skipUnless(MIT_FREECAD, "läuft nativ in FreeCADCmd")
class BohrungHoehenbezug(unittest.TestCase):
    def _export(self, formen, hoehe=4.0, **teil_kw):
        from sidecar.engine import generiere
        from sidecar.layout import Projekt

        projekt = {
            "format": "cadstudio.projekt", "version": 2, "name": "Bohrung", "nur_eigene": True,
            "eigene": [{"id": "E1", "name": "Teil", "hoehe_mm": hoehe, "boden_mm": 0, "anzahl": 1, "formen": formen, **teil_kw}],
        }
        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(Projekt.from_dict(projekt), Path(tmp) / "export")
            self.assertTrue(res["ok"], res.get("fehler"))
            shape = Part.read(res["teile"][0]["dateien"][0]["step"])
            self.assertTrue(shape.isValid() and len(shape.Solids) == 1)
            return shape

    @staticmethod
    def _oben(shape):
        """Richtung „oben“ und Ebene der Oberseite aus der Markiernase: (t, Fußpunkt-Projektion als Oberseite, Fußpunkt)."""
        for f in shape.Faces:
            if f.Surface.__class__.__name__ != "Cylinder" or abs(f.Surface.Radius - NASE_R) > 1e-6:
                continue
            a = App.Vector(f.Surface.Axis)
            a.normalize()
            c = App.Vector(f.Surface.Center)
            proj = [(v.Point - c).dot(a) for v in f.Vertexes]
            p0, p1 = min(proj), max(proj)
            # Fuß: auf dieser Seite (kurz dahinter) liegt Material, an der Spitze nicht
            if shape.isInside(c + a * (p0 - 1e-3), 1e-9, False):
                return a, 0.0, c + a * p0
            if shape.isInside(c + a * (p1 + 1e-3), 1e-9, False):
                a = a * (-1.0)
                return a, 0.0, c + a * (-p1)
        raise AssertionError("Markiernase nicht gefunden")

    def _loecher(self, shape, radius, parallel=True):
        """Alle Bohrungs-Zylinderflächen mit diesem Radius: (Mittelpunkt auf der Achse, pmin, pmax) entlang „oben“ (t), plus t."""
        t, _, fuss = self._oben(shape)
        ergebnis = []
        for f in shape.Faces:
            if f.Surface.__class__.__name__ != "Cylinder" or abs(f.Surface.Radius - radius) > 1e-6:
                continue
            a = App.Vector(f.Surface.Axis)
            a.normalize()
            if parallel:
                self.assertAlmostEqual(abs(a.dot(t)), 1.0, delta=1e-9, msg="Bohrachse parallel zur Teil-Z-Achse")
            elif abs(a.dot(t)) > 1e-9:
                continue
            c = App.Vector(f.Surface.Center)
            proj = [(v.Point - c).dot(t) for v in f.Vertexes]
            ergebnis.append((c, min(proj), max(proj)))
        return t, fuss, ergebnis

    def _messen_roh(self, shape, radius=R, anzahl=1):
        return self._messen(shape, radius, anzahl, strikt=False)

    def _messen(self, shape, radius=R, anzahl=1, strikt=True):
        """Je Bohrung: Tiefe, Eintrittsabstand zur Oberseite (0 = beginnt oben), Restboden (Zylinder und Linienschnitt)."""
        t, fuss, loecher = self._loecher(shape, radius)
        self.assertEqual(len(loecher), anzahl, "Zylinderflächen mit Radius %s: %d" % (radius, len(loecher)))
        werte = []
        for c, pmin, pmax in loecher:
            oberseite = (fuss - c).dot(t)  # Ebene der Oberseite (Fuß der Nase) entlang t
            unterseite = min((v.Point - c).dot(t) for v in shape.Vertexes)
            linie = Part.makeLine(c + t * (-1000.0), c + t * 1000.0)
            segmente = []
            for e in shape.common(linie).Edges:
                p0, p1 = (e.Vertexes[0].Point - c).dot(t), (e.Vertexes[-1].Point - c).dot(t)
                segmente.append((min(p0, p1), max(p0, p1)))
            boden_linie = None
            if segmente and strikt:
                self.assertEqual(len(segmente), 1, "Linie durch die Bohrachse: %s" % segmente)
                self.assertAlmostEqual(segmente[0][1], pmin, delta=1e-6, msg="Material endet am Lochboden")
                boden_linie = segmente[0][1] - segmente[0][0]
            werte.append({"tiefe": pmax - pmin, "eintritt": oberseite - pmax, "boden": pmin - unterseite, "boden_linie": boden_linie})
        return werte

    def _pruefe_sackloch(self, shape, tiefe, boden, radius=R, anzahl=1):
        for w in self._messen(shape, radius, anzahl):
            self.assertAlmostEqual(w["tiefe"], tiefe, delta=1e-6, msg="Tiefe")
            self.assertAlmostEqual(w["eintritt"], 0.0, delta=1e-6, msg="Eintritt an der Oberseite")
            self.assertAlmostEqual(w["boden"], boden, delta=1e-6, msg="Restboden (Zylinder)")
            self.assertIsNotNone(w["boden_linie"])
            self.assertAlmostEqual(w["boden_linie"], boden, delta=1e-6, msg="Restboden (Linienschnitt)")

    # --- die Codex-Reproduktion und Varianten der Körperhöhe ------------------------------------------------------------------
    def test_b8_01_angehobene_platte(self):
        shape = self._export([platte(z=2.0, h=4.0), sack(6.0, 3.2), nase(6.0)])
        self._pruefe_sackloch(shape, tiefe=3.2, boden=0.8)
        self.assertAlmostEqual(shape.Volume, 61 * 43 * 4 - math.pi * R * R * 3.2 + NASE_VOLUMEN, delta=1e-6)

    def test_negativkontrolle_messung_erkennt_den_beta8_fehler(self):
        # Fehlerhafte Werte aus beta.8 (Start aus der Standardhöhe 4 statt der Oberkante 6): z_mm 0,8, h_mm 4,2. Die Messung muss das
        # sichtbar machen: Loch nur 3,0 mm tief, oben 1,0 mm Material über der Bohrung, unten offen. Das Volumen allein genügt dafür nicht.
        fehlerhaft = {"typ": "kreis", "x": 30.5, "y": 21.5, "r": R, "loch": True, "sackloch": True, "z_mm": 0.8, "h_mm": 4.2}
        shape = self._export([platte(z=2.0, h=4.0), fehlerhaft, nase(6.0)])
        werte, = self._messen_roh(shape)
        self.assertAlmostEqual(werte["tiefe"], 3.0, delta=1e-6)
        self.assertAlmostEqual(werte["eintritt"], 1.0, delta=1e-6)  # 1,0 mm Material über der Bohrung: sie beginnt nicht an der Oberseite
        self.assertAlmostEqual(werte["boden"], 0.0, delta=1e-6)  # unten offen
        self.assertAlmostEqual(shape.Volume, 61 * 43 * 4 - math.pi * R * R * 3.0 + NASE_VOLUMEN, delta=1e-6)  # Volumen allein ist unauffällig

    def test_unterschiedliche_hoehen_und_anhebungen(self):
        faelle = [(0.0, 4.0, 3.2, 4.0), (2.0, 4.0, 3.2, 4.0), (5.0, 7.5, 6.1, 4.0), (30.0, 5.0, 2.5, 4.0), (1.0, 12.0, 11.0, 10.0),
                  (0.0, 4.0, 3.2, 10.0), (2.5, 6.0, 0.4, 3.0)]  # letzte Spalte: Standardhöhe der Teilvorgabe (muss ohne Einfluss bleiben)
        for z, h, tiefe, standard in faelle:
            shape = self._export([platte(z=z, h=h), sack(z + h, tiefe), nase(z + h)], hoehe=standard)
            self._pruefe_sackloch(shape, tiefe=tiefe, boden=h - tiefe)
            self.assertAlmostEqual(shape.Volume, 61 * 43 * h - math.pi * R * R * tiefe + NASE_VOLUMEN, delta=1e-6, msg=str((z, h, tiefe)))

    def test_exakt_definierter_restboden(self):
        for boden in (0.8, 0.2, 0.05, 1.0):
            shape = self._export([platte(z=2.0, h=4.0), sack(6.0, 4.0 - boden), nase(6.0)])
            self._pruefe_sackloch(shape, tiefe=4.0 - boden, boden=boden)

    def test_absichtlich_durchgehende_bohrungen(self):
        # Sackloch mit Tiefe über der Höhe und Durchgangsbohrung ohne Höhenangaben: ganze Plattendicke, unten offen
        for loch in (sack(6.0, 7.0), {"typ": "kreis", "x": 30.5, "y": 21.5, "r": R, "loch": True}):
            shape = self._export([platte(z=2.0, h=4.0), loch, nase(6.0)])
            for w in self._messen(shape):
                self.assertAlmostEqual(w["tiefe"], 4.0, delta=1e-6)
                self.assertAlmostEqual(w["eintritt"], 0.0, delta=1e-6)
                self.assertAlmostEqual(w["boden"], 0.0, delta=1e-6)
                self.assertIsNone(w["boden_linie"])
            self.assertAlmostEqual(shape.Volume, 61 * 43 * 4 - math.pi * R * R * 4.0 + NASE_VOLUMEN, delta=1e-6)

    def test_mehrere_bohrungen_am_selben_koerper(self):
        formen = [platte(z=2.0, h=4.0), sack(6.0, 3.2), sack(6.0, 2.0, x=10.0, y=10.0, r=1.0), sack(6.0, 1.0, x=50.0, y=30.0, r=2.0), nase(6.0)]
        shape = self._export(formen)
        self._pruefe_sackloch(shape, 3.2, 0.8, radius=R)
        self._pruefe_sackloch(shape, 2.0, 2.0, radius=1.0)
        self._pruefe_sackloch(shape, 1.0, 3.0, radius=2.0)

    # --- Koordinatensysteme: global verschoben, gedreht, geneigt ----------------------------------------------------------
    def test_global_verschobenes_und_gedrehtes_bauteil(self):
        formen = [platte(z=2.0, h=4.0), sack(6.0, 3.2), nase(6.0)]
        for extra in ({"x_mm": 25.0, "y_mm": -14.0, "z_mm": 7.5}, {"drehung": 33.0},
                      {"x_mm": -10.0, "y_mm": 40.0, "z_mm": -3.0, "drehung": -70.0}):
            shape = self._export(formen, **extra)
            self._pruefe_sackloch(shape, 3.2, 0.8)
            self.assertAlmostEqual(shape.Volume, 61 * 43 * 4 - math.pi * R * R * 3.2 + NASE_VOLUMEN, delta=1e-6, msg=str(extra))

    def test_geneigtes_bauteil_dreh3d(self):
        formen = [platte(z=2.0, h=4.0), sack(6.0, 3.2), nase(6.0)]
        for dreh in ({"schritte": [{"art": "euler", "x": 20, "y": 0, "z": 0, "drehpunkt": "mitte"}]},
                     {"schritte": [{"art": "euler", "x": -35, "y": 15, "z": 60, "drehpunkt": "mitte"}], "versatz": [5.0, -8.0, 12.0]}):
            shape = self._export(formen, dreh3d=dreh)
            self._pruefe_sackloch(shape, 3.2, 0.8)
            self.assertAlmostEqual(shape.Volume, 61 * 43 * 4 - math.pi * R * R * 3.2 + NASE_VOLUMEN, delta=1e-6)

    def test_bohrachse_ist_die_teil_z_achse(self):
        # Die Bohrung steht senkrecht zur Teilebene (Teil-Z-Achse): parallel zur Richtung der Markiernase, auch bei geneigtem Bauteil
        for extra in ({}, {"dreh3d": {"schritte": [{"art": "euler", "x": 25, "y": -10, "z": 40, "drehpunkt": "mitte"}]}}):
            shape = self._export([platte(z=2.0, h=4.0), sack(6.0, 3.2), nase(6.0)], **extra)
            self._messen(shape)  # prüft die Parallelität in _loecher

    # --- Seitenlöcher, Lochkreise und Flächenbohrungen am angehobenen Körper ----------------------------------------------
    def test_seitliche_sacklochbohrung_am_angehobenen_koerper(self):
        # Seitliche Bohrung (Achse senkrecht zur Teil-Z-Achse), lokale Höhe z = 4 mm = 2 mm unter der Oberkante (6 mm) der angehobenen Platte
        sl = {"seite": "vorne", "art": "rund", "pos_mm": 30.5, "z_mm": 4.0, "d_mm": 2 * R, "tiefe_mm": 20.0, "sackloch": True}
        shape = self._export([platte(z=2.0, h=4.0), nase(6.0)], seitenloecher=[sl])
        t, fuss, loecher = self._loecher(shape, R, parallel=False)
        (c, _, _), = loecher
        # Achsrichtung und Ausdehnung der Zylinderfläche
        zyl = [f for f in shape.Faces if f.Surface.__class__.__name__ == "Cylinder" and abs(f.Surface.Radius - R) < 1e-6][0]
        a = App.Vector(zyl.Surface.Axis)
        a.normalize()
        proj = [(v.Point - c).dot(a) for v in zyl.Vertexes]
        if not shape.isInside(c + a * (min(proj) - 1e-3), 1e-9, False):
            a = a * (-1.0)
            proj = [(v.Point - c).dot(a) for v in zyl.Vertexes]
        pmin, pmax = min(proj), max(proj)
        self.assertAlmostEqual(pmax - pmin, 20.0, delta=1e-6, msg="Tiefe")
        außen = max((v.Point - c).dot(a) for v in shape.Vertexes if v.Point.sub(fuss).Length > NASE_H + 1.0)
        self.assertAlmostEqual(außen - pmax, 0.0, delta=1e-6, msg="Öffnung an der Vorderseite")
        self.assertAlmostEqual(pmin - min((v.Point - c).dot(a) for v in shape.Vertexes), 23.0, delta=1e-6, msg="Restwand bis zur Rückseite")
        self.assertAlmostEqual((fuss - c).dot(t), 2.0, delta=1e-6, msg="Achse liegt 2 mm unter der Oberkante")

    def test_lochkreis_am_angehobenen_koerper_geht_ganz_durch(self):
        formen = [platte(z=2.0, h=4.0), nase(6.0)]
        for k in range(6):
            w = math.radians(60 * k)
            formen.append({"typ": "kreis", "x": 30.5 + 15 * math.cos(w), "y": 21.5 + 15 * math.sin(w), "r": 2.0, "loch": True})
        shape = self._export(formen)
        for wert in self._messen(shape, 2.0, 6):
            self.assertAlmostEqual(wert["tiefe"], 4.0, delta=1e-6)
            self.assertAlmostEqual(wert["eintritt"], 0.0, delta=1e-6)
            self.assertIsNone(wert["boden_linie"])

    def test_flaechenbohrung_auf_der_oberseite_des_angehobenen_koerpers(self):
        feature = {"id": "f1", "name": "Bohrung auf Fläche", "operation": "ausschneiden", "tiefe_mm": 3.2,
                   "ebene": {"ursprung": [30.5, 21.5, 6.0], "normal": [0, 0, 1], "u": [1, 0, 0], "v": [0, 1, 0]},
                   "kontur": {"typ": "kreis", "x": 0.0, "y": 0.0, "r": R}}
        shape = self._export([platte(z=2.0, h=4.0), nase(6.0)], flaechen_features=[feature])
        self._pruefe_sackloch(shape, tiefe=3.2, boden=0.8)

    def test_gestapelte_koerper_bohrung_von_der_oberkante_des_oberen(self):
        unten = platte(z=0.0, h=4.0)
        oben = {"typ": "rechteck", "x": 10, "y": 10, "b": 30, "t": 20, "loch": False, "z_mm": 4.0, "h_mm": 10.0}
        shape = self._export([unten, oben, sack(14.0, 6.0, x=25.0, y=20.0), nase(14.0, x=12.0, y=12.0)])
        self._pruefe_sackloch(shape, tiefe=6.0, boden=8.0)  # 14 − 6 = 8 mm Material bis zur Unterseite (0)


if __name__ == "__main__":
    unittest.main()
