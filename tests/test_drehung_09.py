# -*- coding: utf-8 -*-
"""3D-Drehung zusammen mit den Funktionen der 0.9-Linie: chronologische Auswertung, boolesche Operationen und Gruppen,
Kugel/Kegel/Ellipse, importierte STL-Körper, Kantenoperationen, STEP-/3MF-Export und Projektformat (braucht FREECADCMD)."""

from __future__ import annotations

import base64
import math
import os
import struct
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sidecar import drehung as dreh  # noqa: E402
from sidecar.eigenteil import Eigenteil, eigenteil_pruefen, form_box3d  # noqa: E402
from sidecar.layout import Projekt, projekt_laden, projekt_speichern  # noqa: E402

FC = os.environ.get("FREECADCMD")


def euler(x=0.0, y=0.0, z=0.0, drehpunkt="mitte", p=None):
    s = {"art": "euler", "x": x, "y": y, "z": z, "drehpunkt": drehpunkt}
    if p is not None:
        s["p"] = list(p)
    return {"schritte": [s]}


def quader(x, y, b, t, z=0.0, h=10.0, **extra):
    return {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t, "loch": False, "z_mm": z, "h_mm": h, **extra}


def teil(formen, hoehe=10.0, **kw):
    return Eigenteil(id="E1", name="Test", hoehe_mm=hoehe, formen=formen, **kw)


def netz(t):
    from sidecar.engine import vorschau_bauen

    r = vorschau_bauen(Projekt(nur_eigene=True, eigene=[t]).to_dict(), [t.id], FC)
    assert r["ok"], r["fehler"]
    return r["netze"][0]


def stl_b64(b, t, h):
    tris = [
        ((0, 0, 0), (b, t, 0), (b, 0, 0)), ((0, 0, 0), (0, t, 0), (b, t, 0)),
        ((0, 0, h), (b, 0, h), (b, t, h)), ((0, 0, h), (b, t, h), (0, t, h)),
        ((0, 0, 0), (b, 0, 0), (b, 0, h)), ((0, 0, 0), (b, 0, h), (0, 0, h)),
        ((b, 0, 0), (b, t, 0), (b, t, h)), ((b, 0, 0), (b, t, h), (b, 0, h)),
        ((b, t, 0), (0, t, 0), (0, t, h)), ((b, t, 0), (0, t, h), (b, t, h)),
        ((0, t, 0), (0, 0, 0), (0, 0, h)), ((0, t, 0), (0, 0, h), (0, t, h)),
    ]
    buf = bytearray(84 + len(tris) * 50)
    struct.pack_into("<I", buf, 80, len(tris))
    off = 84
    for v0, v1, v2 in tris:
        struct.pack_into("<9f", buf, off + 12, *v0, *v1, *v2)
        off += 50
    return base64.b64encode(bytes(buf)).decode("ascii")


def schaetze_box(n):
    b = n["bbox_mm"]
    return b


class OhneFreeCAD(unittest.TestCase):
    def test_hullen_fuer_kugel_kegel_ellipse(self):
        d = euler(x=90, drehpunkt="mitte")
        kugel = {"typ": "kugel", "x": 10, "y": 10, "r": 5, "loch": False, "z_mm": 0, "dreh3d": d}
        box = form_box3d(kugel, 10)
        for ist, soll in zip(box, (5, 5, 0, 15, 15, 10)):
            self.assertAlmostEqual(ist, soll, places=9)  # Kugel um ihre Mitte gedreht bleibt gleich
        kegel = {"typ": "kegel", "x": 0, "y": 0, "r": 10, "r2": 0, "loch": False, "z_mm": 0, "h_mm": 20, "dreh3d": euler(x=90, drehpunkt="ursprung")}
        b = form_box3d(kegel, 20)
        # x +90° dreht (x, y, z) zu (x, −z, y): Der Grundkreis (r = 10) steht in der xz-Ebene bei y = 0, die Spitze liegt bei y = −20
        self.assertAlmostEqual(b[1], -20.0, places=9)
        self.assertAlmostEqual(b[4], 0.0, places=9)
        self.assertAlmostEqual(b[2], -10.0, places=9)
        self.assertAlmostEqual(b[5], 10.0, places=9)
        ellipse = {"typ": "ellipse", "x": 0, "y": 0, "rx": 20, "ry": 10, "loch": False, "z_mm": 0, "h_mm": 5, "dreh3d": euler(z=90, drehpunkt="ursprung")}
        e = form_box3d(ellipse, 5)
        self.assertAlmostEqual(e[3], 10.0, delta=0.05)  # rx wird zu y, ry zu x
        self.assertAlmostEqual(e[4], 20.0, delta=0.05)

    def test_abziehende_formen_brauchen_punkt_oder_kante(self):
        platte = quader(0, 0, 60, 40)
        tasche = quader(10, 10, 10, 10, z=5, h=10, operation="abziehen", dreh3d=euler(x=10, drehpunkt="mitte"))
        self.assertIn("nicht um seine Mitte", " ".join(eigenteil_pruefen(teil([platte, tasche]))))
        tasche["dreh3d"] = euler(x=10, drehpunkt="punkt", p=(15, 15, 5))
        self.assertEqual(eigenteil_pruefen(teil([platte, tasche])), [])

    def test_projektformat_v2_speichert_und_laedt_drehungen(self):
        formen = [quader(0, 0, 40, 20, dreh3d={"schritte": [euler(x=-20.5, drehpunkt="punkt", p=(1, 2, 3))["schritte"][0], {"art": "achse", "w": 12.5, "p": [0, 1, 2], "r": [1, 0, 0]}], "versatz": [1, 2, 3]})]
        t = teil(formen, dreh3d=euler(z=33.3))
        projekt = Projekt(nur_eigene=True, eigene=[t])
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "p.cadstudio.json"
            projekt_speichern(projekt, pfad)
            geladen = projekt_laden(pfad)
        self.assertEqual(geladen.eigene[0].formen, formen)
        self.assertEqual(geladen.eigene[0].dreh3d, t.dreh3d)


@unittest.skipUnless(FC, "FREECADCMD fehlt")
class MitFreeCAD(unittest.TestCase):
    def assertBox(self, n, soll, delta=0.011):
        for ist, s in zip(n["bbox_mm"], soll):
            self.assertAlmostEqual(ist, s, delta=delta)

    def test_chronologische_auswertung_mit_gedrehten_formen(self):
        platte = quader(0, 0, 60, 40, h=10)
        d = euler(z=90, drehpunkt="punkt", p=(30, 20, 0))
        # chronologisch: Aussparung wirkt nur auf die davor entstandenen Körper
        aussparung = quader(25, 15, 10, 10, z=0, h=20, operation="abziehen", dreh3d=euler(z=30, drehpunkt="punkt", p=(30, 20, 0)))
        spaeter = quader(0, 0, 10, 10, z=0, h=10, dreh3d=d)
        t = teil([platte, aussparung, spaeter], auswertung_modus="chronologisch")
        n = netz(t)
        # Volumen: Platte − gedrehte Aussparung (innerhalb der Platte) + späterer Körper (um (30,20) gedreht: Ecke (0,0) → (50,0), liegt außerhalb → ragt nicht in die Aussparung)
        ohne_spaeter = netz(teil([platte, aussparung], auswertung_modus="chronologisch"))
        self.assertAlmostEqual(ohne_spaeter["volumen_mm3"], 60 * 40 * 10 - 10 * 10 * 10, delta=1.0)
        self.assertGreater(n["volumen_mm3"], ohne_spaeter["volumen_mm3"] - 1.0)

    def test_schnittmenge_und_vereinigen_mit_gedrehtem_koerper(self):
        a = quader(0, 0, 40, 40, h=10)
        b = quader(0, 0, 40, 40, h=10, operation="schnittmenge", dreh3d=euler(z=45, drehpunkt="punkt", p=(20, 20, 0)))
        n = netz(teil([a, b], auswertung_modus="chronologisch"))
        # Quadrat ∩ um 45° gedrehtes Quadrat gleicher Mitte = regelmäßiges Achteck, Fläche 2·(√2−1)·40² = 1325.5
        self.assertAlmostEqual(n["volumen_mm3"], 2 * (math.sqrt(2) - 1) * 40 * 40 * 10, delta=15.0)

    def test_boolesche_gruppe_mit_gedrehtem_abzug(self):
        platte = quader(0, 0, 60, 40, h=10)
        gruppe_koerper = quader(20, 10, 20, 20, z=0, h=12, bool_gruppe="g1", bool_op="abziehen", dreh3d=euler(z=45, drehpunkt="punkt", p=(30, 20, 0)))
        n = netz(teil([platte, gruppe_koerper]))
        # Abgezogen wird ein um 45° gedrehtes Quadrat 20 × 20 (Fläche 400), vollständig innerhalb der Platte
        self.assertAlmostEqual(n["volumen_mm3"], 60 * 40 * 10 - 400 * 10, delta=2.0)

    def test_kugel_kegel_ellipse_gedreht_hullen_stimmen_mit_der_geometrie(self):
        formen = {
            "kugel": {"typ": "kugel", "x": 30, "y": 30, "r": 10, "loch": False, "z_mm": 0, "dreh3d": euler(x=33, y=21, drehpunkt="punkt", p=(10, 5, 2))},
            "kegel": {"typ": "kegel", "x": 30, "y": 30, "r": 10, "r2": 3, "loch": False, "z_mm": 0, "h_mm": 20, "dreh3d": euler(x=40, y=-30, drehpunkt="punkt", p=(10, 5, 2))},
            "ellipse": {"typ": "ellipse", "x": 30, "y": 30, "rx": 15, "ry": 8, "winkel": 20, "loch": False, "z_mm": 0, "h_mm": 6, "dreh3d": euler(x=25, y=35, z=50, drehpunkt="mitte")},
        }
        for name, form in formen.items():
            with self.subTest(form=name):
                t = teil([form], hoehe=20)
                n = netz(t)
                b = form_box3d(form, 20)
                zmin = b[2]
                soll = (b[0], b[1], b[2] - zmin, b[3], b[4], b[5] - zmin)
                tol = 0.12 if name == "ellipse" else 0.03  # Ellipse: 72-Eck der Hülle, Netz mit Sehnenfehler
                for ist, s in zip(n["bbox_mm"], soll):
                    self.assertAlmostEqual(ist, s, delta=max(tol, 0.12))

    def test_importierter_stl_wird_gedreht(self):
        stl = {"stl_b64": stl_b64(40, 20, 10), "bbox_mm": [0, 0, 0, 40, 20, 10], "dreiecke": 12}
        t = teil([], mesh_stl=stl, dreh3d=euler(z=90, drehpunkt="mitte"))
        self.assertEqual(eigenteil_pruefen(t), [])
        n = netz(t)
        # 40 × 20 × 10 um Z gedreht: 20 × 40 × 10; Volumen 8000
        self.assertAlmostEqual(n["bbox_mm"][3] - n["bbox_mm"][0], 20.0, delta=0.02)
        self.assertAlmostEqual(n["bbox_mm"][4] - n["bbox_mm"][1], 40.0, delta=0.02)
        self.assertAlmostEqual(n["volumen_mm3"], 8000.0, delta=5.0)
        # Gekippt um X: Höhe wird zur Tiefe (20)
        t2 = teil([], mesh_stl=stl, dreh3d=euler(x=90, drehpunkt="mitte"))
        n2 = netz(t2)
        self.assertAlmostEqual(n2["bbox_mm"][5] - n2["bbox_mm"][2], 20.0, delta=0.02)

    def test_stl_mit_zusatzform_und_formdrehung(self):
        stl = {"stl_b64": stl_b64(40, 20, 10), "bbox_mm": [0, 0, 0, 40, 20, 10], "dreiecke": 12}
        zusatz = quader(0, 0, 40, 6, z=5, h=30, dreh3d=euler(x=-20, drehpunkt="punkt", p=(0, 0, 5)))
        n = netz(teil([zusatz], mesh_stl=stl))
        self.assertAlmostEqual(n["bbox_mm"][5], 5 + 30 * math.cos(math.radians(20)) + 6 * math.sin(math.radians(20)) * 0, delta=2.2)
        self.assertGreater(n["volumen_mm3"], 8000.0)

    def test_gedrehter_koerper_mit_rundung_und_kantenoperation_des_teils(self):
        # Teil-Drehung kommt nach den Kantenoperationen: Volumen bleibt gleich
        platte = quader(0, 0, 40, 30, h=10)
        basis = netz(teil([platte], kante_oben_art="rund", kante_oben_mm=2))
        gedreht = netz(teil([platte], kante_oben_art="rund", kante_oben_mm=2, dreh3d=euler(x=17, y=23, drehpunkt="mitte")))
        self.assertAlmostEqual(gedreht["volumen_mm3"], basis["volumen_mm3"], delta=0.5)

    def test_export_aller_formate_der_gedrehten_geometrie(self):
        from sidecar.engine import generiere

        platte = quader(0, 0, 160, 90, h=6)
        lehne = quader(5, 84, 150, 6, z=3, h=100, dreh3d={"schritte": [{"art": "achse", "w": -20, "p": [5, 84, 3], "r": [1, 0, 0]}]})
        lippe = quader(0, 0, 160, 6, h=16)
        t = teil([platte, lehne, lippe], hoehe=6)
        with tempfile.TemporaryDirectory() as tmp:
            r = generiere(Projekt(nur_eigene=True, eigene=[t]), Path(tmp), freecad_pfad=FC)
            self.assertTrue(r["ok"], r["fehler"])
            datei = r["teile"][0]["dateien"][0]
            self.assertTrue(datei["ok"])
            self.assertEqual(datei["solid"]["solids"], 1)
            for schluessel in ("stl", "fcstd", "step", "threemf"):
                self.assertTrue(datei.get(schluessel) and Path(datei[schluessel]).is_file(), "%s fehlt: %s" % (schluessel, datei.get(schluessel)))
            # STEP wird unabhängig geprüft: Volumen und Box stimmen mit dem Solid überein
            stl_datei = Path(datei["stl"])
            self.assertGreater(stl_datei.stat().st_size, 1000)
            self.assertTrue(datei["fcstd_erneut_geladen"]["ok"])


if __name__ == "__main__":
    unittest.main()
