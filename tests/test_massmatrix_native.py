# -*- coding: utf-8 -*-
"""Maßmatrix 0.9.4-beta.3: alle Grundkörper über die gesamte Verarbeitungskette.

Läuft nativ in FreeCADCmd (`scripts/windows-freecad-tests.py`, Gruppe NATIVE_MODULES). Je Körper und Prüfmaß wird
die Kette Eingabe → Prüfung → gespeicherte Projektdatei → Wiederöffnen → FreeCAD-Geometrie → STL/STEP/3MF/FCStd
durchlaufen und die exportierte Geometrie UNABHÄNGIG vermessen (STEP und FCStd neu gelesen, STL und 3MF als Netz).

Numerische Toleranzen (Begründung in `docs/qa/massaudit.md`):
- STEP/FCStd (exakte BRep): Länge 1e-6 mm, Volumen relativ 1e-6 (OpenCascade rechnet mit 1e-7 mm).
- STL/3MF (Netz): Hüllmaß höchstens um die Tesselierungstoleranz (`_tess_toleranz`) kleiner als das exakte Maß,
  Volumen höchstens um den Sehnenfehler kleiner (gekrümmt 3 %, ebene Körper 1e-6 relativ).
"""

from __future__ import annotations

import math
import tempfile
import unittest
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

try:
    import FreeCAD  # noqa: F401
    import Mesh
    import Part

    MIT_FREECAD = True
except ImportError:  # normaler Python-Lauf: nur im nativen Lauf in FreeCADCmd ausführen
    MIT_FREECAD = False

from sidecar.eigenteil import MIN_MASS_MM, Eigenteil, eigenteil_pruefen
from sidecar.layout import Projekt, auftrag_bauen, projekt_laden, projekt_speichern

MASSE = [0.049, 0.05, 0.051, 0.1, 0.4, 1.0, 10.0, 100.0]
# Nicht gerundete Zwischenwerte (beta.4) und deterministisch erzeugte Werte (LCG, jeder Lauf prüft dieselben Zahlen)
ZWISCHENWERTE = [0.0501, 0.0567, 0.057, 0.0999, 0.12345, 1.23456, 12.34567]


def zufallswerte(anzahl=10, von=0.05, bis=12.0, seed=20260102):
    s, werte = seed, []
    for i in range(anzahl):
        s = (s * 1664525 + 1013904223) % 4294967296
        werte.append(round(von + (s / 4294967296) * (bis - von), 3 + (i % 4)))
    return werte


ALLE_GUELTIGEN_MASSE = [d for d in MASSE if d >= MIN_MASS_MM] + ZWISCHENWERTE + [d for d in zufallswerte() if d >= MIN_MASS_MM]
TOL_LAENGE = 1e-6
TOL_VOL_REL = 1e-6
SEHNEN_REL = 0.03
NS = {"m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"}


def _rechteck(x, y, b, t, h=None, z=0.0, loch=False):
    form = {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t, "loch": loch}
    if h is not None:
        form["h_mm"] = h
        form["z_mm"] = z
    return form


def fall_liste(d):
    """(Name, Formen, Teilhöhe, erwartete Hülle (x, y, z), erwartetes Volumen, gekrümmtes Volumen, kleinstes Maß)

    „gekrümmtes Volumen“ ist das Volumen der gekrümmten Geometrie (Körper selbst oder Loch): Nur dort darf das Netz um den
    Sehnenfehler abweichen (Körper: Netz kleiner, Loch: Netz größer)."""
    r = d / 2.0
    pi = math.pi
    f = []
    f.append(("Quader", [_rechteck(0, 0, d, d, d)], d, (d, d, d), d ** 3, 0.0, d))
    f.append(("Zylinder", [{"typ": "kreis", "x": r, "y": r, "r": r, "h_mm": d, "loch": False}], d, (d, d, d), pi * r * r * d, pi * r * r * d, d))
    f.append(("Kugel", [{"typ": "kugel", "x": r, "y": r, "r": r, "loch": False}], d, (d, d, d), 4.0 / 3.0 * pi * r ** 3, 4.0 / 3.0 * pi * r ** 3, d))
    f.append(("Kegel mit Spitze oben", [{"typ": "kegel", "x": r, "y": r, "r": r, "r2": 0, "h_mm": d, "loch": False}], d, (d, d, d), pi * r * r * d / 3.0, pi * r * r * d / 3.0, d))
    f.append(("Kegel mit Spitze unten", [{"typ": "kegel", "x": r, "y": r, "r": 0, "r2": r, "h_mm": d, "loch": False}], d, (d, d, d), pi * r * r * d / 3.0, pi * r * r * d / 3.0, d))
    rg = d  # größerer Radius: Ø = 2 d (passt für d = 100 in den Bauraum)
    f.append((
        "Kegelstumpf (oberer Ø = Prüfmaß)",
        [{"typ": "kegel", "x": rg, "y": rg, "r": rg, "r2": r, "h_mm": d, "loch": False}],
        d, (2 * d, 2 * d, d), pi * d / 3.0 * (rg * rg + rg * r + r * r), pi * d / 3.0 * (rg * rg + rg * r + r * r), d,
    ))
    f.append((
        "Kegelstumpf (unterer Ø = Prüfmaß)",
        [{"typ": "kegel", "x": r, "y": r, "r": r, "r2": rg, "h_mm": d, "loch": False}],
        d, (2 * d, 2 * d, d), pi * d / 3.0 * (rg * rg + rg * r + r * r), pi * d / 3.0 * (rg * rg + rg * r + r * r), d,
    ))
    f.append(("Ellipse (x = Prüfmaß)", [{"typ": "ellipse", "x": r, "y": d, "rx": r, "ry": d, "h_mm": d, "loch": False}], d, (d, 2 * d, d), pi * r * d * d, pi * r * d * d, d))
    f.append(("Ellipse (y = Prüfmaß)", [{"typ": "ellipse", "x": d, "y": r, "rx": d, "ry": r, "h_mm": d, "loch": False}], d, (2 * d, d, d), pi * r * d * d, pi * r * d * d, d))
    # Bohrung in einer großen Platte
    pb = max(20.0, 1.5 * d)
    ph = max(10.0, 2 * d)
    f.append((
        "Bohrung in großer Platte",
        [_rechteck(0, 0, pb, pb, ph), {"typ": "kreis", "x": pb / 2, "y": pb / 2, "r": r, "loch": True}],
        ph, (pb, pb, ph), pb * pb * ph - pi * r * r * ph, pi * r * r * ph, d,
    ))
    # Sackloch in großer Platte (B3-01: kleines Detail in großem Netz, FreeCAD meldete fälschlich Selbstüberschneidung)
    sb = max(60.0, 2.5 * d)
    st = min(d, 9.0)
    f.append((
        "Sackloch in großer Platte",
        [_rechteck(0, 0, sb, sb, 10), {"typ": "kreis", "x": sb / 2, "y": sb / 2, "r": r, "z_mm": 10 - st, "h_mm": st + 1, "loch": True}],
        10, (sb, sb, 10), sb * sb * 10 - pi * r * r * st, pi * r * r * st, d,
    ))
    # kleines Detail auf großem Körper
    f.append((
        "Detail auf großem Körper",
        [_rechteck(0, 0, 100, 100, 10), _rechteck(20, 20, d, d, d, z=10)],
        10, (max(100, 20 + d), max(100, 20 + d), 10 + d), 1e5 + d ** 3, 0.0, d,
    ))
    # kleiner Ausschnitt in großem Körper
    gh = 120.0
    f.append((
        "Kleiner Ausschnitt in großem Körper",
        [_rechteck(0, 0, 150, 150, gh), _rechteck(20, 20, d, d, d, z=gh - d, loch=True)],
        gh, (150, 150, gh), 150 * 150 * gh - d ** 3, 0.0, d,
    ))
    return f


def _mesh_volumen_und_hoehe(punkte, dreiecke):
    vol = 0.0
    for a, b, c in dreiecke:
        p, q, s = punkte[a], punkte[b], punkte[c]
        vol += (
            p[0] * (q[1] * s[2] - q[2] * s[1])
            + q[0] * (s[1] * p[2] - s[2] * p[1])
            + s[0] * (p[1] * q[2] - p[2] * q[1])
        )
    xs, ys, zs = zip(*punkte)
    return abs(vol) / 6.0, (max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))


@unittest.skipUnless(MIT_FREECAD, "läuft nativ in FreeCADCmd")
class MassMatrixNativ(unittest.TestCase):
    def _kette(self, name, formen, hoehe, huelle, volumen, gekruemmt_vol, d):
        from sidecar.fc_worker import _tess_toleranz, baue_teil

        teil = Eigenteil(id="M1", name=name, hoehe_mm=hoehe, formen=formen)
        fehler = eigenteil_pruefen(teil)
        self.assertEqual(fehler, [], "%s %s: %s" % (name, d, fehler))
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            # gespeicherte Projektdatei und Wiederöffnen: Maße bleiben bit-identisch
            pfad = tmp / "p.cadstudio.json"
            geladen = Projekt(nur_eigene=True, eigene=[teil])
            for zyklus in range(5):  # wiederholtes Speichern und Wiederöffnen: keine schleichende Maßänderung
                projekt_speichern(geladen, pfad)
                geladen = projekt_laden(pfad)
                self.assertEqual(geladen.eigene[0].formen, formen, "Projektdatei verändert Maße (%s %s, Zyklus %d)" % (name, d, zyklus + 1))
            auftrag = auftrag_bauen(geladen)
            self.assertTrue(auftrag.get("teile"), auftrag.get("fehler"))
            ergebnis = baue_teil(auftrag["teile"][0], tmp)
            self.assertTrue(ergebnis["ok"], "%s %s: %s" % (name, d, ergebnis.get("fehler")))
            datei = ergebnis["dateien"][0]
            for art in ("stl", "step", "fcstd"):
                self.assertTrue(Path(datei[art]).is_file(), art)
            threemf = next(tmp.glob("*.3mf"), None)
            self.assertIsNotNone(threemf, "3MF fehlt")

            # STEP: unabhängig neu gelesen, exakte BRep
            shape = Part.read(datei["step"])
            self.assertTrue(shape.isValid() and len(shape.Solids) == 1, "STEP kein gültiger Solid (%s %s)" % (name, d))
            bb = shape.optimalBoundingBox()
            for ist, soll, achse in zip((bb.XLength, bb.YLength, bb.ZLength), huelle, "XYZ"):
                self.assertAlmostEqual(ist, soll, delta=TOL_LAENGE + 1e-7 * soll, msg="STEP %s %s %s" % (name, d, achse))
            self.assertLessEqual(abs(shape.Volume - volumen), TOL_VOL_REL * volumen + 1e-12, "STEP-Volumen %s %s" % (name, d))

            # FCStd: neu geöffnet, neu berechnet
            import FreeCAD as App

            doc = App.openDocument(datei["fcstd"])
            try:
                doc.recompute()
                koerper = [o.Shape for o in doc.Objects if hasattr(o, "Shape") and o.Shape.Solids]
                self.assertEqual(len(koerper), 1, "FCStd-Körper")
                self.assertLessEqual(abs(koerper[0].Volume - volumen), TOL_VOL_REL * volumen + 1e-12, "FCStd-Volumen %s %s" % (name, d))
            finally:
                App.closeDocument(doc.Name)

            # STL: geschlossenes Netz, Hülle und Volumen
            mesh = Mesh.Mesh(datei["stl"])
            self.assertTrue(mesh.isSolid() and not mesh.hasNonManifolds(), "STL nicht geschlossen (%s %s)" % (name, d))
            tess = _tess_toleranz(shape)
            sehne_abs = SEHNEN_REL * gekruemmt_vol + 1e-6 * volumen + 1e-12
            stl_bb = mesh.BoundBox
            for ist, soll in zip((stl_bb.XLength, stl_bb.YLength, stl_bb.ZLength), huelle):
                self.assertLessEqual(ist, soll + 1e-6, "STL-Hülle zu groß (%s %s)" % (name, d))
                self.assertGreaterEqual(ist, soll - (tess + 1e-6), "STL-Hülle zu klein (%s %s): %s < %s" % (name, d, ist, soll))
            self.assertLessEqual(abs(mesh.Volume - volumen), sehne_abs, "STL-Volumen (%s %s): %s vs %s" % (name, d, mesh.Volume, volumen))
            if datei.get("mesh_unabhaengig"):
                self.assertTrue(datei["mesh_unabhaengig"]["ok"], datei["mesh_unabhaengig"])

            # 3MF: Einheit, Indizes, geschlossen, Hülle und Volumen wie STL
            with zipfile.ZipFile(threemf) as zf:
                modell = ET.fromstring(zf.read("3D/3dmodel.model"))
            self.assertEqual(modell.attrib["unit"], "millimeter")
            punkte = [tuple(float(v.attrib[a]) for a in "xyz") for v in modell.findall(".//m:vertex", NS)]
            dreiecke = [tuple(int(t.attrib["v%d" % i]) for i in (1, 2, 3)) for t in modell.findall(".//m:triangle", NS)]
            self.assertTrue(all(len({a, b, c}) == 3 and max(a, b, c) < len(punkte) for a, b, c in dreiecke), "3MF: ungültige Dreiecke")
            kanten = {}
            for a, b, c in dreiecke:
                for u, w in ((a, b), (b, c), (c, a)):
                    kanten[(min(u, w), max(u, w))] = kanten.get((min(u, w), max(u, w)), 0) + 1
            self.assertEqual(set(kanten.values()), {2}, "3MF nicht geschlossen (%s %s)" % (name, d))
            vol3, huell3 = _mesh_volumen_und_hoehe(punkte, dreiecke)
            self.assertLessEqual(abs(vol3 - volumen), sehne_abs, "3MF-Volumen (%s %s): %s vs %s" % (name, d, vol3, volumen))
            for ist, soll in zip(huell3, huelle):
                self.assertLessEqual(ist, soll + 1e-6)
                self.assertGreaterEqual(ist, soll - (tess + 1e-6), "3MF-Hülle (%s %s)" % (name, d))
            return ergebnis

    def test_matrix_gueltige_masse(self):
        anzahl = 0
        for d in ALLE_GUELTIGEN_MASSE:
            for name, formen, hoehe, huelle, volumen, gekruemmt, klein in fall_liste(d):
                with self.subTest(form=name, mass=d):
                    self._kette(name, formen, hoehe, huelle, volumen, gekruemmt, d)
                    anzahl += 1
        self.assertGreaterEqual(anzahl, len(ALLE_GUELTIGEN_MASSE) * 12)

    def test_bestandskegel_aus_frueheren_betas_bleiben_exportierbar(self):
        """B3-03: Kegel mit einem Ø zwischen 0,01 und 0,05 mm (in Beta 1/2 gespeichert) behalten ihre Geometrie im Export."""
        for oben in (0.01, 0.0125, 0.0249, 0.03, 0.049):
            for unten_gross in (True, False):
                r_gross, r_klein = 3.0, oben / 2
                r1, r2 = (r_gross, r_klein) if unten_gross else (r_klein, r_gross)
                projekt = Projekt.from_dict(Projekt(nur_eigene=True, eigene=[Eigenteil(
                    id="K1", name="Bestand", hoehe_mm=10,
                    formen=[{"typ": "kegel", "x": 10, "y": 10, "r": r1, "r2": r2, "h_mm": 10, "loch": False}])]).to_dict())
                teil = projekt.eigene[0]
                self.assertEqual(eigenteil_pruefen(teil), [], "Ø %s" % oben)
                self.assertEqual((teil.formen[0]["r"], teil.formen[0]["r2"]), (r1, r2), "keine automatische Veränderung")
                from sidecar.fc_worker import baue_teil

                with tempfile.TemporaryDirectory() as tmp:
                    auftrag = auftrag_bauen(projekt)
                    ergebnis = baue_teil(auftrag["teile"][0], Path(tmp))
                    self.assertTrue(ergebnis["ok"], "Ø %s: %s" % (oben, ergebnis.get("fehler")))
                    shape = Part.read(ergebnis["dateien"][0]["step"])
                    soll = math.pi * 10 / 3.0 * (r1 * r1 + r1 * r2 + r2 * r2)
                    self.assertTrue(shape.isValid() and len(shape.Solids) == 1)
                    self.assertLessEqual(abs(shape.Volume - soll), TOL_VOL_REL * soll, "STEP-Volumen Ø %s" % oben)
                    mesh = Mesh.Mesh(ergebnis["dateien"][0]["stl"])
                    self.assertTrue(mesh.isSolid() and not mesh.hasNonManifolds())

    def test_matrix_mass_unter_der_grenze_wird_abgewiesen(self):
        for name, formen, hoehe, huelle, volumen, gekruemmt, klein in fall_liste(0.049):
            with self.subTest(form=name):
                fehler = eigenteil_pruefen(Eigenteil(id="M1", name=name, hoehe_mm=hoehe, formen=formen))
                self.assertTrue(fehler, "0,049 mm muss abgewiesen werden: %s" % name)
                self.assertIn("0,05 mm", " ".join(fehler))


if __name__ == "__main__":
    unittest.main()
