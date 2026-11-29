# -*- coding: utf-8 -*-
"""3D-Drehung mit echter FreeCAD-Geometrie: Koordinaten, Volumen, Bounding-Boxen, Vereinigung, Export (braucht FREECADCMD).

Erwartete Werte kommen aus der eigenen Rechnung in sidecar/drehung.py (Matrizen), die Geometrie aus FreeCAD
(shape.rotate). Beide müssen übereinstimmen; die Matrizen sind zusätzlich durch handgerechnete Vektoren abgesichert
(tests/test_drehung.py).
"""

from __future__ import annotations

import math
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sidecar import drehung as dreh  # noqa: E402
from sidecar.eigenteil import Eigenteil, form_huelle  # noqa: E402
from sidecar.layout import Projekt  # noqa: E402

FC = os.environ.get("FREECADCMD")
TOL = 2e-3  # mm: Netzpunkte sind auf 1 µm gerundet


def euler(x=0.0, y=0.0, z=0.0, drehpunkt="mitte", p=None, versatz=None):
    s = {"art": "euler", "x": x, "y": y, "z": z, "drehpunkt": drehpunkt}
    if p is not None:
        s["p"] = list(p)
    d = {"schritte": [s]}
    if versatz is not None:
        d["versatz"] = list(versatz)
    return d


def rechteck(x, y, b, t, z=0.0, h=10.0, loch=False, **extra):
    return {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t, "loch": loch, "z_mm": z, "h_mm": h, **extra}


def kreis(x, y, r, z=0.0, h=10.0, loch=False, **extra):
    return {"typ": "kreis", "x": x, "y": y, "r": r, "loch": loch, "z_mm": z, "h_mm": h, **extra}


def teil(formen, hoehe=10.0, **kw):
    return Eigenteil(id="E1", name="Test", hoehe_mm=hoehe, formen=formen, **kw)


def netz(t: Eigenteil) -> dict:
    from sidecar.engine import vorschau_bauen

    r = vorschau_bauen(Projekt(nur_eigene=True, eigene=[t]).to_dict(), [t.id], FC)
    assert r["ok"], r["fehler"]
    assert len(r["netze"]) == 1
    return r["netze"][0]


def punkte(n: dict) -> list[tuple]:
    p = n["punkte"]
    return [(p[i], p[i + 1], p[i + 2]) for i in range(0, len(p), 3)]


def erwartete_ecken(form: dict, hoehe: float, teil_dreh=None) -> list[tuple]:
    """Ecken der gedrehten Quader-Form, wie sie nach der Drucklage (z-Min = 0) vorliegen müssen."""
    box = form_huelle(form, hoehe)[0]
    mitte = dreh.box_mitte(box)
    ecken = [dreh.punkt_drehen(form.get("dreh3d"), e, mitte) for e in dreh.ecken(box)]
    if teil_dreh is not None:
        ecken = [dreh.punkt_drehen(teil_dreh, e, mitte) for e in ecken]
    zmin = min(e[2] for e in ecken)
    return [(e[0], e[1], e[2] - zmin) for e in ecken]


def bbox_von(ecken) -> tuple:
    return tuple(min(e[i] for e in ecken) for i in range(3)) + tuple(max(e[i] for e in ecken) for i in range(3))


@unittest.skipUnless(FC, "FREECADCMD fehlt")
class Geometrie(unittest.TestCase):
    def assertEcken(self, n: dict, soll: list[tuple], delta=TOL):
        """Jede erwartete Ecke ist ein Netzpunkt, und die Netz-Box entspricht der Box der Ecken."""
        pts = punkte(n)
        for e in soll:
            naechster = min(math.dist(e, p) for p in pts)
            self.assertLess(naechster, delta, "Ecke %s fehlt im Netz (Abstand %.4f)" % (tuple(round(c, 3) for c in e), naechster))
        erwartet = bbox_von(soll)
        for ist, s in zip(n["bbox_mm"], erwartet):
            self.assertAlmostEqual(ist, s, delta=0.011)  # bbox_mm ist auf 0,01 gerundet

    def pruefe_quader(self, form, hoehe=10.0, teil_dreh=None, **kw):
        t = teil([form], hoehe=hoehe, dreh3d=teil_dreh, **kw)
        n = netz(t)
        self.assertEcken(n, erwartete_ecken(form, hoehe, teil_dreh))
        b, tt = form["b"], form["t"]
        self.assertAlmostEqual(n["volumen_mm3"], b * tt * form["h_mm"], delta=max(0.2, b * tt * form["h_mm"] * 2e-4))
        return n

    # ------------------------------------------------------------ Achsen, Winkel, Reihenfolge
    def test_drehung_um_x_y_z_mit_vielen_winkeln(self):
        winkel = (0, 90, 180, 360, -90, 45, -30, 12.5, -270.25, 719.5)
        for achse in "xyz":
            for w in winkel:
                with self.subTest(achse=achse, winkel=w):
                    d = euler(**{achse: w}, drehpunkt="mitte")
                    self.pruefe_quader(rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=d))

    def test_kombinierte_drehungen(self):
        d = {"schritte": [euler(20, -35, 70, "mitte")["schritte"][0], {"art": "achse", "w": 33.3, "p": [3, 4, 5], "r": [1, 2, -1]}], "versatz": [1.5, -2.5, 0]}
        self.pruefe_quader(rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=d))

    def test_reihenfolge_x_dann_y_dann_z(self):
        # Ein Schritt (x, y, z) ist Rz·Ry·Rx: gleich dem Hintereinander von drei Einzelschritten um denselben Punkt
        form_a = rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=euler(30, 40, 50, "punkt", p=(0, 0, 0)))
        einzeln = {"schritte": [euler(30, 0, 0, "punkt", (0, 0, 0))["schritte"][0], euler(0, 40, 0, "punkt", (0, 0, 0))["schritte"][0], euler(0, 0, 50, "punkt", (0, 0, 0))["schritte"][0]]}
        form_b = rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=einzeln)
        na, nb = self.pruefe_quader(form_a), self.pruefe_quader(form_b)
        for u, v in zip(na["bbox_mm"], nb["bbox_mm"]):
            self.assertAlmostEqual(u, v, delta=0.011)
        # und die umgekehrte Reihenfolge (z, dann y, dann x) ergibt eine andere Lage
        umgekehrt = {"schritte": [euler(0, 0, 50, "punkt", (0, 0, 0))["schritte"][0], euler(0, 40, 0, "punkt", (0, 0, 0))["schritte"][0], euler(30, 0, 0, "punkt", (0, 0, 0))["schritte"][0]]}
        nc = self.pruefe_quader(rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=umgekehrt))
        self.assertNotEqual([round(c, 1) for c in na["bbox_mm"]], [round(c, 1) for c in nc["bbox_mm"]])

    # ------------------------------------------------------------ Drehpunkte
    def test_drehpunkte(self):
        for name, d in (
            ("mitte", euler(0, 0, 33, "mitte")),
            ("ursprung", euler(15, 25, 35, "ursprung")),
            ("punkt", euler(15, 25, 35, "punkt", p=(100, 50, 20))),
            ("kante", {"schritte": [{"art": "achse", "w": 40, "p": [10, 5, 0], "r": [20, 0, 0]}]}),  # untere Vorderkante
            ("schraege-kante", {"schritte": [{"art": "achse", "w": -25, "p": [10, 5, 0], "r": [-10, 20, 3]}]}),
        ):
            with self.subTest(drehpunkt=name):
                self.pruefe_quader(rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=d))

    def test_drehung_um_kante_bewegt_die_kante_nicht(self):
        # Untere Vorderkante: (10,5,0) bis (50,5,0). Drehung um diese Kante: beide Endpunkte bleiben Netzpunkte (bis auf Drucklage)
        d = {"schritte": [{"art": "achse", "w": 70, "p": [10, 5, 0], "r": [1, 0, 0]}]}
        form = rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=d)
        n = self.pruefe_quader(form)
        zmin = min(e[2] for e in [dreh.punkt_drehen(d, c) for c in dreh.ecken((10, 5, 0, 50, 25, 10))])
        for kantenpunkt in ((10, 5, -zmin), (50, 5, -zmin)):
            self.assertLess(min(math.dist(kantenpunkt, p) for p in punkte(n)), TOL)

    # ------------------------------------------------------------ Mehrfachauswahl, Löcher, Kanten
    def test_mehrfachauswahl_wie_ganzes_teil(self):
        d = euler(20, -15, 40, "punkt", p=(30, 20, 5))
        a = rechteck(0, 0, 60, 40, z=0, h=8)
        b = rechteck(10, 10, 20, 20, z=4, h=12)
        loch = kreis(40, 20, 4, loch=True)
        je_form = teil([dict(f, dreh3d=d) for f in (a, b, loch)], hoehe=8)
        ganz = teil([a, b, loch], hoehe=8, dreh3d=d)
        n1, n2 = netz(je_form), netz(ganz)
        self.assertAlmostEqual(n1["volumen_mm3"], n2["volumen_mm3"], delta=0.5)
        for u, v in zip(n1["bbox_mm"], n2["bbox_mm"]):
            self.assertAlmostEqual(u, v, delta=0.011)
        # gleiche Eckpunkte (gerundet auf 0,05 mm)
        gerundet = lambda n: {tuple(round(c / 0.05) for c in p) for p in punkte(n)}  # noqa: E731
        fehlend = gerundet(n2) - gerundet(n1)
        self.assertLess(len(fehlend), max(4, len(gerundet(n2)) // 20))

    def test_vorhandene_bohrung_dreht_mit_dem_koerper(self):
        platte = rechteck(0, 0, 60, 40, z=0, h=10)
        loch = kreis(30, 20, 5, loch=True)
        ohne = netz(teil([platte, loch]))
        volumen0 = 60 * 40 * 10 - math.pi * 25 * 10
        self.assertAlmostEqual(ohne["volumen_mm3"], volumen0, delta=1.0)
        d = euler(25, 35, 15, "punkt", p=(30, 20, 5))
        mit = netz(teil([dict(platte, dreh3d=d), dict(loch, dreh3d=d)]))
        # Wäre das Loch nicht mitgedreht, läge es schräg neben der Platte oder nur teilweise darin: das Volumen stimmte nicht
        self.assertAlmostEqual(mit["volumen_mm3"], volumen0, delta=1.0)
        # Gegenprobe: nur die Platte gedreht, Loch bleibt stehen -> anderes Volumen (Loch schneidet die gedrehte Platte anders)
        nur_platte = netz(teil([dict(platte, dreh3d=d), loch]))
        self.assertGreater(abs(nur_platte["volumen_mm3"] - volumen0), 20.0)

    def test_rundung_an_gedrehter_form(self):
        form = rechteck(0, 0, 30, 20, z=0, h=10, kante_art="rund", kante_mm=2.0)
        gerade = netz(teil([form]))
        gedreht = netz(teil([dict(form, dreh3d=euler(30, 20, 10, "mitte"))]))
        self.assertAlmostEqual(gedreht["volumen_mm3"], gerade["volumen_mm3"], delta=0.5)
        # die Rundung bleibt erhalten: Volumen kleiner als der eckige Quader
        self.assertLess(gerade["volumen_mm3"], 30 * 20 * 10 - 1.0)
        fase = dict(form, kante_art="fase", kante_mm=2.0)
        self.assertAlmostEqual(netz(teil([dict(fase, dreh3d=euler(0, 45, 0, "mitte"))]))["volumen_mm3"], netz(teil([fase]))["volumen_mm3"], delta=0.5)

    def test_gedrehtes_loch_mit_senkung(self):
        platte = rechteck(0, 0, 40, 40, z=0, h=12)
        loch = kreis(20, 20, 2, loch=True, senk_art="senkung", senk_d_mm=8, senk_seite="oben")
        d = euler(0, 0, 0, "punkt", p=(20, 20, 6))
        gerade = netz(teil([platte, loch], hoehe=12))
        # um die senkrechte Lochachse gedreht ändert sich nichts
        gedreht = netz(teil([platte, dict(loch, dreh3d=euler(0, 0, 77, "punkt", p=(20, 20, 6)))], hoehe=12))
        self.assertAlmostEqual(gedreht["volumen_mm3"], gerade["volumen_mm3"], delta=0.5)
        # um die Querachse gekippt: das Loch schneidet schräg und entfernt (fast) gleich viel Material wie ein senkrechtes
        gekippt = netz(teil([platte, dict(loch, dreh3d=euler(20, 0, 0, "punkt", p=(20, 20, 6)))], hoehe=12))
        self.assertLess(gekippt["volumen_mm3"], 40 * 40 * 12 - 20.0)
        del d

    # ------------------------------------------------------------ Verschieben und Maße
    def test_verschieben_nach_drehung(self):
        d = euler(25, 0, 40, "mitte")
        basis = rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=d)
        n0 = netz(teil([basis]))
        # lokale Verschiebung (x, y) mit Drehpunkt Mitte: der Körper wandert starr um (dx, dy)
        n1 = netz(teil([dict(basis, x=basis["x"] + 7, y=basis["y"] - 3)]))
        for i, delta in ((0, 7), (1, -3), (3, 7), (4, -3)):
            self.assertAlmostEqual(n1["bbox_mm"][i] - n0["bbox_mm"][i], delta, delta=0.011)
        self.assertAlmostEqual(n1["volumen_mm3"], n0["volumen_mm3"], delta=0.2)
        # globaler Versatz nach der Drehung
        dv = dict(d, versatz=[5, 6, 0])
        n2 = netz(teil([dict(basis, dreh3d=dv)]))
        for i, delta in ((0, 5), (1, 6), (3, 5), (4, 6)):
            self.assertAlmostEqual(n2["bbox_mm"][i] - n0["bbox_mm"][i], delta, delta=0.011)
        # feste Drehpunkte wandern bei der Form-Verschiebung nur mit, wenn man sie mitverschiebt (starre Verschiebung)
        fest = euler(25, 0, 40, "punkt", p=(100, 100, 0))
        f0 = rechteck(10, 5, 40, 20, z=0, h=10, dreh3d=fest)
        starr = rechteck(17, 2, 40, 20, z=0, h=10, dreh3d=dreh.versetzt(fest, 7, -3))
        a, b = netz(teil([f0])), netz(teil([starr]))
        for i, delta in ((0, 7), (1, -3), (3, 7), (4, -3)):
            self.assertAlmostEqual(b["bbox_mm"][i] - a["bbox_mm"][i], delta, delta=0.011)

    def test_massaenderung_nach_drehung(self):
        d = euler(15, 25, 35, "mitte")
        for b, t, h in ((40, 20, 10), (55.5, 20, 10), (40, 33, 10), (40, 20, 18.25)):
            with self.subTest(b=b, t=t, h=h):
                self.pruefe_quader(rechteck(10, 5, b, t, z=0, h=h, dreh3d=d), hoehe=h)

    # ------------------------------------------------------------ Vereinigung / Fold-Handyhalter
    def _fold_formen(self):
        platte = rechteck(0, 0, 160, 90, z=0, h=6)
        # Rückenlehne 150 × 6 × 100, 20° nach hinten (hinten = +y) um die untere Vorderkante; 3 mm Überlappung in die Platte
        pivot = (5, 84, 3)
        lehne = rechteck(5, 84, 150, 6, z=3, h=100, dreh3d={"schritte": [{"art": "achse", "w": -20, "p": list(pivot), "r": [1, 0, 0]}]})
        lippe = rechteck(0, 0, 160, 6, z=0, h=16)  # vordere Abrutschsicherung
        return platte, lehne, lippe

    def test_fold_handyhalter(self):
        platte, lehne, lippe = self._fold_formen()
        t = teil([platte, lehne, lippe], hoehe=6)
        n = netz(t)
        # Box: Lehne oben vorne z = 3 + 100·cos20, hinten y = 84 + 6·cos20 + 100·sin20
        c, s = math.cos(math.radians(20)), math.sin(math.radians(20))
        self.assertAlmostEqual(n["bbox_mm"][5], 3 + 100 * c, delta=0.011)
        self.assertAlmostEqual(n["bbox_mm"][4], 84 + 6 * c + 100 * s, delta=0.011)
        self.assertAlmostEqual(n["bbox_mm"][3], 160.0, delta=0.011)
        self.assertAlmostEqual(n["bbox_mm"][2], 0.0, delta=0.011)
        # Volumen unabhängig berechnet: Summe minus Überlappungen
        v_platte, v_lippe, v_lehne = 160 * 90 * 6, 160 * 6 * 16, 150 * 6 * 100
        v_platte_lippe = 160 * 6 * 6
        schritt = 0.02
        im_schnitt = 0
        y = 78.0
        while y < 90.0:  # die Platte endet bei y = 90
            z = 0.0
            while z < 6.0:
                # Rückdrehung des Punktes (y, z): +20° um (84, 3)
                dy, dz = y + schritt / 2 - 84, z + schritt / 2 - 3
                cc, ss = math.cos(math.radians(20)), math.sin(math.radians(20))
                ly, lz = 84 + dy * cc - dz * ss, 3 + dy * ss + dz * cc
                if 84 <= ly <= 90 and 3 <= lz <= 103:
                    im_schnitt += 1
                z += schritt
            y += schritt
        v_lehne_platte = im_schnitt * schritt * schritt * 150
        erwartet = v_platte + v_lippe + v_lehne - v_platte_lippe - v_lehne_platte
        self.assertAlmostEqual(n["volumen_mm3"], erwartet, delta=erwartet * 2e-3)

    def test_fold_handyhalter_roundtrip_und_alle_exporte(self):
        from sidecar.engine import generiere
        from sidecar.layout import projekt_laden, projekt_speichern
        import zipfile

        platte, lehne, lippe = self._fold_formen()
        t = teil([platte, lehne, lippe], hoehe=6)
        vorschau = netz(t)
        with tempfile.TemporaryDirectory() as tmp:
            projekt_pfad = Path(tmp) / "handyhalter.cadstudio.json"
            projekt_speichern(Projekt(nur_eigene=True, eigene=[t]), projekt_pfad)
            projekt = projekt_laden(projekt_pfad)
            self.assertEqual(projekt.eigene[0].formen[1]["dreh3d"], lehne["dreh3d"])
            r = generiere(projekt, Path(tmp), freecad_pfad=FC)
            self.assertTrue(r["ok"], r["fehler"])
            datei = r["teile"][0]["dateien"][0]
            self.assertTrue(datei["ok"])
            solid = datei["solid"]
            self.assertTrue(solid["valid"])
            self.assertEqual(solid["solids"], 1)  # zusammenhängender Volumenkörper
            self.assertTrue(Path(datei["stl"]).is_file() and Path(datei["fcstd"]).is_file())
            self.assertTrue(datei["fcstd_erneut_geladen"]["ok"])
            self.assertTrue(Path(datei["step"]).is_file())
            with zipfile.ZipFile(datei["threemf"]) as archiv:
                self.assertIsNone(archiv.testzip())
                self.assertTrue(any(name.endswith(".model") for name in archiv.namelist()))
            mesh = datei["mesh_unabhaengig"]
            self.assertTrue(mesh["ok"], mesh["fehler"])
            self.assertTrue(mesh["wasserdicht"] and mesh["mannigfaltig"])
            # Vorschau und Export zeigen dieselbe Geometrie
            self.assertAlmostEqual(solid["volume_mm3"], vorschau["volumen_mm3"], delta=0.2)
            for u, v in zip(solid["bbox_mm"], (vorschau["bbox_mm"][3] - vorschau["bbox_mm"][0], vorschau["bbox_mm"][4] - vorschau["bbox_mm"][1], vorschau["bbox_mm"][5] - vorschau["bbox_mm"][2])):
                self.assertAlmostEqual(u, v, delta=0.03)
            self.assertAlmostEqual(mesh["volumen_mm3"], solid["volume_mm3"], delta=solid["volume_mm3"] * 2e-3)
            self.assertAlmostEqual(mesh["bbox_mm"][2], solid["bbox_mm"][2], delta=0.03)

    def test_getrennte_gedrehte_form_wird_gemeldet(self):
        from sidecar.engine import generiere

        platte = rechteck(0, 0, 60, 40, z=0, h=6)
        schwebt = rechteck(0, 0, 20, 20, z=30, h=10, dreh3d=euler(0, 0, 20, "mitte"))
        with tempfile.TemporaryDirectory() as tmp:
            r = generiere(Projekt(nur_eigene=True, eigene=[teil([platte, schwebt], hoehe=6)]), Path(tmp), freecad_pfad=FC)
        self.assertFalse(r["ok"])  # keine Vereinigung ohne Überlappung: ehrliche Fehlermeldung statt zwei Körper
        self.assertIn("getrennten", " ".join(r["fehler"]))

    def test_ausschnitt_in_gedrehtem_koerper(self):
        d = euler(0, 30, 0, "punkt", p=(0, 0, 0))
        platte = rechteck(10, 10, 60, 40, z=0, h=10)
        ausschnitt = rechteck(25, 20, 20, 10, z=0, h=11, loch=True)
        ohne = netz(teil([platte, ausschnitt]))
        gedreht = netz(teil([dict(platte, dreh3d=d), dict(ausschnitt, dreh3d=d)]))
        self.assertAlmostEqual(gedreht["volumen_mm3"], ohne["volumen_mm3"], delta=1.0)

    # ------------------------------------------------------------ ganzes Teil
    def test_ganzes_teil_mit_seitenloch_und_kante(self):
        form = rechteck(0, 0, 60, 40, z=0, h=12)
        loch = {"seite": "vorne", "art": "rund", "pos_mm": 30, "z_mm": 6, "d_mm": 4}
        basis = teil([form], hoehe=12, seitenloecher=[loch], kante_oben_art="fase", kante_oben_mm=1.5)
        v0 = netz(basis)["volumen_mm3"]
        for d in (euler(90, 0, 0, "mitte"), euler(10, 20, 30, "ursprung"), {"schritte": [{"art": "achse", "w": 50, "p": [0, 0, 0], "r": [1, 1, 0]}]}):
            with self.subTest(d=d["schritte"][0]["art"]):
                t = teil([form], hoehe=12, seitenloecher=[loch], kante_oben_art="fase", kante_oben_mm=1.5, dreh3d=d)
                self.assertAlmostEqual(netz(t)["volumen_mm3"], v0, delta=0.5)

    def test_duplikat_einer_gedrehten_form(self):
        d = euler(30, 10, 60, "punkt", p=(10, 10, 0))
        original = rechteck(0, 0, 20, 10, z=0, h=8, dreh3d=d)
        kopie = dict(original, x=100.0, y=0.0, dreh3d=dreh.versetzt(d, 100.0, 0.0))
        a = netz(teil([original]))
        b = netz(teil([kopie]))
        for i, delta in ((0, 100), (1, 0), (3, 100), (4, 0)):
            self.assertAlmostEqual(b["bbox_mm"][i] - a["bbox_mm"][i], delta, delta=0.011)
        self.assertAlmostEqual(a["volumen_mm3"], b["volumen_mm3"], delta=0.1)

    def test_speichern_und_laden_gleiche_geometrie(self):
        from sidecar.layout import projekt_laden, projekt_speichern

        platte, lehne, lippe = self._fold_formen()
        t = teil([platte, lehne, lippe], hoehe=6, dreh3d=euler(0, 0, 25, "mitte"))
        vorher = netz(t)
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "halter.cadstudio.json"
            projekt_speichern(Projekt(nur_eigene=True, eigene=[t]), pfad)
            geladen = projekt_laden(pfad)
        nachher = netz(geladen.eigene[0])
        self.assertEqual(vorher["bbox_mm"], nachher["bbox_mm"])
        self.assertEqual(vorher["volumen_mm3"], nachher["volumen_mm3"])
        self.assertEqual(vorher["punkte"], nachher["punkte"])


if __name__ == "__main__":
    unittest.main()
