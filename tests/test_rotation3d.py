"""Numerik, Projektkompatibilität und echte FreeCAD-/STL-Abnahme der 3D-Rotation."""
import json
import math
import os
import tempfile
import unittest
from pathlib import Path
from sidecar.rotation3d import matrix, punkt, pruefe, teil_bbox
from sidecar.eigenteil import Eigenteil, eigenteil_pruefen
from sidecar.layout import Projekt, auftrag_bauen, projekt_speichern, projekt_laden
from sidecar.engine import generiere, externe_dateipruefung, vorschau_bauen


def rot(angles, pivot=(0, 0, 0), name="r"):
    return dict(id=name, winkel=list(angles), punkt=list(pivot), drehpunkt="ursprung")


def rect(x=0, y=0, b=20, t=10, **kw):
    return dict(typ="rechteck", x=x, y=y, b=b, t=t, loch=False, **kw)


def teil(**kw):
    return Eigenteil(id=kw.pop("id", "E1"), hoehe_mm=kw.pop("hoehe_mm", 6), formen=kw.pop("formen", [rect()]), **kw)


class RotationMathematik(unittest.TestCase):
    def assertP(self, actual, expected):
        for a, b in zip(actual, expected): self.assertAlmostEqual(a, b, places=9)

    def test_achsen_kombination_negativ(self):
        for p, a, expected in [((0, 1, 0), (90, 0, 0), (0, 0, 1)), ((0, 0, 1), (0, 90, 0), (1, 0, 0)), ((1, 0, 0), (0, 0, 90), (0, 1, 0)), ((1, 2, 3), (90, 90, 0), (2, -3, -1))]:
            self.assertP(punkt(matrix([rot(a)]), p), expected)
        a = math.radians(-20.125)
        self.assertP(punkt(matrix([rot((-20.125, 0, 0))]), (0, 1, 0)), (0, math.cos(a), math.sin(a)))

    def test_pivot_und_mehrfachauswahl(self):
        m = matrix([rot((20, 30, -15), (10, 20, 3))])
        self.assertP(punkt(m, (10, 20, 3)), (10, 20, 3))
        self.assertAlmostEqual(math.dist(punkt(m, (0, 0, 0)), punkt(m, (30, 0, 0))), 30)

    def test_ungueltige_werte(self):
        for value in ([rot((float("nan"), 0, 0))], [rot((0, 0, 0), (float("inf"), 0, 0))], [rot((0, 0, 0)), rot((0, 0, 0))], "ungueltig"):
            self.assertTrue(pruefe(value))
        self.assertEqual(pruefe([]), [])
        self.assertTrue(eigenteil_pruefen(teil(rotationen3d=[rot((float("nan"), 0, 0))])))

    def test_speichern_laden_und_alte_datei(self):
        with tempfile.TemporaryDirectory() as tmp:
            t = teil(rotationen3d=[rot((12.25, -20, 90), (10, 5, 3))], formen=[rect(rotationen3d=[rot((20, 0, 0))])])
            p = Projekt(nur_eigene=True, eigene=[t], koerperrotationen={"E1": [rot((0, 0, 25))]})
            path = Path(tmp) / "rotation.cadstudio.json"
            projekt_speichern(p, path)
            self.assertEqual(projekt_laden(path).to_dict(), p.to_dict())
            alt = Projekt.from_dict({"eigene": [{"id": "E1", "formen": [rect()]}]})
            self.assertEqual(alt.eigene[0].rotationen3d, [])
            self.assertEqual(alt.koerperrotationen, {})

    def test_lageplan_beruecksichtigt_neue_hoehe_und_grundflaeche(self):
        t = teil(rotationen3d=[rot((90, 0, 0))])
        b = teil_bbox(t)
        self.assertP([b[i+3]-b[i] for i in range(3)], [20, 6, 10])
        p = Projekt(nur_eigene=True, eigene=[t], koerperrotationen={"E1": [rot((0, 0, 90))]})
        self.assertEqual(auftrag_bauen(p)["teile"][0]["params"]["_KoerperRotationen3D"][0]["winkel"], [0, 0, 90])


@unittest.skipUnless(os.environ.get("FREECADCMD"), "Echte FreeCAD-1.1-Installation erforderlich")
class RotationFreeCAD(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self): self.tmp.cleanup()

    def export(self, teile, **kw):
        p = Projekt(nur_eigene=True, eigene=teile, **kw)
        r = generiere(p, self.root, freecad_pfad=os.environ["FREECADCMD"])
        self.assertTrue(r["ok"], r.get("fehler"))
        dateien = [d for t in r["teile"] for d in t["dateien"]]
        for d in dateien:
            self.assertTrue(d["mesh_unabhaengig"]["wasserdicht"])
            self.assertTrue(d["mesh_unabhaengig"]["mannigfaltig"])
            self.assertEqual(d["solid"]["solids"], 1)
            self.assertTrue(d["fcstd_erneut_geladen"]["ok"])
        return r, dateien

    def test_alle_achsen_kombination_negativ_und_stl(self):
        teile = [teil(id="E"+str(i), rotationen3d=[rot(a)]) for i, a in enumerate(((90, 0, 0), (0, 90, 0), (0, 0, 90), (30, -15, 12.5), (-20.125, 0, 0)), 1)]
        _, dateien = self.export(teile)
        for t, d in zip(teile, dateien):
            bbox = teil_bbox(t)
            expected = [bbox[i+3]-bbox[i] for i in range(3)]
            for a, b in zip(d["mesh_unabhaengig"]["bbox_mm"], expected): self.assertAlmostEqual(a, b, delta=0.01)
            self.assertAlmostEqual(d["solid"]["volume_mm3"], 1200, delta=0.01)
        self.assertTrue(externe_dateipruefung(os.environ["FREECADCMD"], dateien)["ok"])

    def test_handyhalter_untere_kante_20_grad_vereinigt(self):
        r = rot((20, 0, 0), (35, 45, 4)); r["drehpunkt"] = "kante"
        t = teil(hoehe_mm=90, formen=[rect(b=70, t=60, h_mm=6), rect(y=45, b=70, t=6, z_mm=4, h_mm=90, rotationen3d=[r])])
        _, dateien = self.export([t])
        d = dateien[0]
        self.assertAlmostEqual(d["solid"]["bbox_mm"][2], 4 + 90*math.cos(math.radians(20)) + 6*math.sin(math.radians(20)), delta=0.001)
        self.assertGreater(d["solid"]["volume_mm3"], 60000)
        self.assertLess(d["solid"]["volume_mm3"], 70*60*6 + 70*6*90)

    def test_bohrungen_ausschnitte_und_kanten_drehen_als_teil_mit(self):
        formen = [rect(b=40, t=30), dict(typ="kreis", x=10, y=10, r=2, loch=True, senk_art="senkung", senk_d_mm=6)]
        basis = teil(id="E1", formen=formen, hoehe_mm=12, seitenloecher=[dict(seite="vorne", art="rund", pos_mm=25, z_mm=6, d_mm=3, tiefe_mm=0)])
        gedreht = Eigenteil.from_dict({**basis.to_dict(), "id": "E2", "rotationen3d": [rot((22.5, -15, 12))]})
        _, dateien = self.export([basis, gedreht])
        self.assertAlmostEqual(dateien[0]["solid"]["volume_mm3"], dateien[1]["solid"]["volume_mm3"], delta=0.001)

    def test_gedrehte_ausschnittkoerper(self):
        loch = dict(typ="rechteck", x=8, y=3, b=4, t=4, loch=True, rotationen3d=[rot((0, 0, -25), (10, 5, 0))])
        _, dateien = self.export([teil(formen=[rect(), loch])])
        self.assertLess(dateien[0]["solid"]["volume_mm3"], 1200)
        self.assertGreater(dateien[0]["solid"]["volume_mm3"], 1000)

    def test_mehrfachauswahl_gemeinsamer_pivot_ohne_druckverschiebung(self):
        r = rot((0, 0, 90), (25, 5, 3))
        teile = [teil(id="E1", rotationen3d=[r]), teil(id="E2", formen=[rect(x=30)], rotationen3d=[r])]
        v = vorschau_bauen(Projekt(nur_eigene=True, eigene=teile).to_dict(), freecad_pfad=os.environ["FREECADCMD"], modellkoordinaten=True)
        self.assertTrue(v["ok"], v.get("fehler"))
        centers = [[(n["bbox_mm"][i]+n["bbox_mm"][i+3])/2 for i in range(3)] for n in v["netze"]]
        for actual, expected in zip(centers, ((25, -10, 3), (25, 20, 3))):
            for a, b in zip(actual, expected): self.assertAlmostEqual(a, b, places=2)
        self.export(teile)

    def test_drehpunkt_kantenmetadaten_und_einzelformen(self):
        t = teil(formen=[rect(), dict(typ="kreis", x=5, y=5, r=1, loch=True)])
        v = vorschau_bauen(Projekt(nur_eigene=True, eigene=[t]).to_dict(), freecad_pfad=os.environ["FREECADCMD"], einzelformen=True)
        self.assertTrue(v["ok"], v.get("fehler"))
        self.assertEqual(len(v["netze"]), 2)
        self.assertEqual(v["netze"][0]["schluessel"], "E1:form:0")
        self.assertTrue(v["netze"][1]["loch"])
        self.assertEqual(len(v["netze"][0]["kanten"]), 12)

    def test_ersatzteil_rotation_und_geometrischer_export(self):
        p = Projekt(nur_ersatz=True, ersatzteile=[dict(id="ET1", art="unterlegscheibe", name="Scheibe", parameter=dict(aussen_mm=20, innen_mm=5, dicke_mm=3))], koerperrotationen={"ET1": [rot((90, 0, 0))]})
        # Katalogparameter aus der bestehenden Bibliothek verwenden.
        from sidecar.ersatzteil import katalog_nach_id
        p.ersatzteile[0]["parameter"] = dict(katalog_nach_id("unterlegscheibe")["standard"])
        r = generiere(p, self.root, freecad_pfad=os.environ["FREECADCMD"])
        self.assertTrue(r["ok"], r.get("fehler"))
        self.assertTrue(r["teile"][0]["dateien"][0]["mesh_unabhaengig"]["ok"])
