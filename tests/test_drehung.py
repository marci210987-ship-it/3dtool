# -*- coding: utf-8 -*-
"""3D-Drehung: Rechenregeln, Prüfung, Datenmodell und Verträglichkeit (ohne FreeCAD)."""

from __future__ import annotations

import json
import math
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sidecar import drehung as dreh  # noqa: E402
from sidecar.eigenteil import Eigenteil, eigenteil_hoehe, eigenteil_pruefen, eigenteil_sollgroesse, form_box3d  # noqa: E402
from sidecar.layout import Projekt, projekt_laden, projekt_speichern  # noqa: E402

VEKTOREN = json.loads((ROOT / "tests" / "drehung_vektoren.json").read_text(encoding="utf-8"))["faelle"]


def euler(x=0.0, y=0.0, z=0.0, drehpunkt="ursprung", p=None):
    s = {"art": "euler", "x": x, "y": y, "z": z, "drehpunkt": drehpunkt}
    if p is not None:
        s["p"] = list(p)
    return {"schritte": [s]}


def rechteck(x, y, b, t, z=0.0, h=10.0, loch=False, **extra):
    return {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t, "loch": loch, "z_mm": z, "h_mm": h, **extra}


def teil(formen, **kw):
    return Eigenteil(id="E1", name="Test", hoehe_mm=kw.pop("hoehe_mm", 10), formen=formen, **kw)


def fehler(t):
    return " | ".join(eigenteil_pruefen(t))


def nahe(test, a, b, delta=1e-6):
    for u, v in zip(a, b):
        test.assertAlmostEqual(u, v, delta=delta)


class Rechnen(unittest.TestCase):
    def test_handgerechnete_vektoren(self):
        for f in VEKTOREN:
            with self.subTest(f["name"]):
                nahe(self, dreh.punkt_drehen(f["d"], tuple(f["p"]), tuple(f["mitte"])), f["soll"], 1e-6)

    def test_rechte_hand_regel(self):
        # Daumen entlang der Achse: x → y wird z, y → z wird x... Jede Achse zyklisch x→y→z
        nahe(self, dreh.matrix_vek(dreh.drehung_x(90), (0, 1, 0)), (0, 0, 1))
        nahe(self, dreh.matrix_vek(dreh.drehung_y(90), (0, 0, 1)), (1, 0, 0))
        nahe(self, dreh.matrix_vek(dreh.drehung_z(90), (1, 0, 0)), (0, 1, 0))

    def test_winkelfamilie_0_90_180_360(self):
        p = (3.0, -4.0, 5.0)
        for achse in "xyz":
            w = {a: 0.0 for a in "xyz"}
            for grad, soll in ((0, p), (360, p), (-360, p)):
                w[achse] = grad
                nahe(self, dreh.punkt_drehen(euler(**w), p), soll)
            # 90 + 90 = 180, 4 × 90 = 360
            d90 = {"schritte": [euler(**{**{a: 0.0 for a in "xyz"}, achse: 90})["schritte"][0]] * 2}
            d180 = euler(**{**{a: 0.0 for a in "xyz"}, achse: 180})
            nahe(self, dreh.punkt_drehen(d90, p), dreh.punkt_drehen(d180, p))
            d4 = {"schritte": [euler(**{**{a: 0.0 for a in "xyz"}, achse: 90})["schritte"][0]] * 4}
            nahe(self, dreh.punkt_drehen(d4, p), p)

    def test_positiv_und_negativ_heben_sich_auf(self):
        p = (7.0, 2.0, -1.0)
        d = {"schritte": [euler(x=33.3, drehpunkt="punkt", p=(1, 2, 3))["schritte"][0], euler(x=-33.3, drehpunkt="punkt", p=(1, 2, 3))["schritte"][0]]}
        nahe(self, dreh.punkt_drehen(d, p), p)

    def test_dezimalwinkel_laengentreu(self):
        d = euler(x=12.345, y=-7.89, z=101.01, drehpunkt="punkt", p=(10, 20, 30))
        a, b = (1.0, 2.0, 3.0), (4.0, -5.0, 6.0)
        abstand = math.dist(a, b)
        self.assertAlmostEqual(math.dist(dreh.punkt_drehen(d, a), dreh.punkt_drehen(d, b)), abstand, places=9)
        R, _t = dreh.transformation(d)
        det = (R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]))
        self.assertAlmostEqual(det, 1.0, places=9)  # echte Drehung, keine Spiegelung

    def test_drehpunkt_bleibt_fest(self):
        for dp, p in (("ursprung", (0, 0, 0)), ("punkt", (5, -3, 8)), ("mitte", (11, 12, 13))):
            d = euler(17, 29, 41, drehpunkt=dp, p=(5, -3, 8))
            nahe(self, dreh.punkt_drehen(d, p, mitte=(11, 12, 13)), p)

    def test_achse_halten_punkte_auf_der_achse_fest(self):
        d = {"schritte": [{"art": "achse", "w": 37, "p": [1, 2, 3], "r": [2, -1, 4]}]}
        for k in (-1, 0, 2.5):
            auf = (1 + 2 * k, 2 - k, 3 + 4 * k)
            nahe(self, dreh.punkt_drehen(d, auf), auf)

    def test_kombination_ist_reihenfolge_abhaengig(self):
        a = euler(x=90, z=90)
        b = {"schritte": [euler(z=90)["schritte"][0], euler(x=90)["schritte"][0]]}
        self.assertNotEqual([round(c, 6) for c in dreh.punkt_drehen(a, (0, 1, 0))], [round(c, 6) for c in dreh.punkt_drehen(b, (0, 1, 0))])

    def test_hat_drehung(self):
        self.assertFalse(dreh.hat_drehung(None))
        self.assertFalse(dreh.hat_drehung({}))
        self.assertFalse(dreh.hat_drehung(euler()))
        self.assertTrue(dreh.hat_drehung(euler(z=0.01)))
        self.assertTrue(dreh.hat_drehung({"schritte": [], "versatz": [0, 0, 1]}))
        self.assertTrue(dreh.hat_drehung({"schritte": [{"art": "achse", "w": 1, "p": [0, 0, 0], "r": [1, 0, 0]}]}))

    def test_versetzt_ist_starre_verschiebung(self):
        for dp in ("punkt", "ursprung", "mitte"):
            d = {"schritte": [euler(10, 20, 30, drehpunkt=dp, p=(4, 5, 6))["schritte"][0], {"art": "achse", "w": 25, "p": [1, 1, 1], "r": [1, 2, 3]}], "versatz": [1, 2, 3]}
            p, mitte = (2.0, 3.0, 4.0), (8.0, 9.0, 10.0)
            v = (7.0, -3.0, 2.0)
            vorher = dreh.punkt_drehen(d, p, mitte)
            # Körper und „mitte“ wandern mit, das Ergebnis wandert genau um v
            nachher = dreh.punkt_drehen(dreh.versetzt(d, *v), tuple(p[i] + v[i] for i in range(3)), tuple(mitte[i] + v[i] for i in range(3)))
            nahe(self, nachher, tuple(vorher[i] + v[i] for i in range(3)))

    def test_huelle_kreisscheibe_exakt(self):
        # Scheibe r=10 in der xy-Ebene bei z=0, um x um 90° gedreht: stehend in der xz-Ebene
        box = dreh.huelle_gedreht(euler(x=90), [], (0, 0, 0), [((0, 0, 0), 10.0)])
        nahe(self, box, (-10, 0, -10, 10, 0, 10), 1e-9)
        # 45°: y- und z-Ausdehnung r·cos45
        box = dreh.huelle_gedreht(euler(x=45), [], (0, 0, 0), [((0, 0, 0), 10.0)])
        self.assertAlmostEqual(box[3], 10.0, places=9)
        self.assertAlmostEqual(box[4], 10 * math.cos(math.radians(45)), places=9)


class Pruefung(unittest.TestCase):
    def test_gueltige_formen(self):
        self.assertEqual(dreh.pruefen(None, "F"), [])
        self.assertEqual(dreh.pruefen({}, "F"), [])
        self.assertEqual(dreh.pruefen(euler(z=15.5), "F"), [])
        self.assertEqual(dreh.pruefen({"schritte": [{"art": "achse", "w": -10, "p": [0, 0, 0], "r": [0, 1, 0]}], "versatz": [1, 2, 3]}, "F"), [])

    def test_fehler(self):
        self.assertTrue(dreh.pruefen("x", "F"))
        self.assertIn("Unbekannte Art", " ".join(dreh.pruefen({"schritte": [{"art": "kippen"}]}, "F")))
        self.assertIn("keine Zahl", " ".join(dreh.pruefen({"schritte": [{"art": "euler", "x": "abc"}]}, "F")))
        self.assertIn("keine zulässige", " ".join(dreh.pruefen({"schritte": [{"art": "euler", "x": float("nan")}]}, "F")))
        self.assertIn("Drehpunkt", " ".join(dreh.pruefen({"schritte": [{"art": "euler", "drehpunkt": "punkt"}]}, "F")))
        self.assertIn("Unbekannter Drehpunkt", " ".join(dreh.pruefen({"schritte": [{"art": "euler", "drehpunkt": "irgendwo"}]}, "F")))
        self.assertIn("keine Richtung", " ".join(dreh.pruefen({"schritte": [{"art": "achse", "w": 5, "p": [0, 0, 0], "r": [0, 0, 0]}]}, "F")))
        self.assertIn("Zu viele", " ".join(dreh.pruefen({"schritte": [euler(z=1)["schritte"][0]] * 17}, "F")))
        self.assertIn("Versatz", " ".join(dreh.pruefen({"schritte": [], "versatz": [1, 2]}, "F")))
        self.assertIn("nicht um seine Mitte", " ".join(dreh.pruefen(euler(z=5, drehpunkt="mitte"), "F", drehpunkt_mitte_erlaubt=False)))


class MitEigenteil(unittest.TestCase):
    def test_ohne_drehung_alles_wie_zuvor(self):
        t = teil([rechteck(0, 0, 40, 20)])
        self.assertEqual(eigenteil_pruefen(t), [])
        self.assertEqual(eigenteil_sollgroesse(t), [40.0, 20.0, 10.0])

    def test_gedrehte_form_geaendert_hoehe_und_box(self):
        form = rechteck(0, 0, 40, 20, z=0, h=10, dreh3d=euler(z=90, drehpunkt="mitte"))
        t = teil([form])
        self.assertEqual(eigenteil_pruefen(t), [])
        # um die Mitte (20, 10) gedreht: 20 × 40 mm
        nahe(self, form_box3d(form, 10), (10, -10, 0, 30, 30, 10), 1e-9)
        self.assertEqual(eigenteil_sollgroesse(t), [20.0, 40.0, 10.0])
        # stehend: x-Drehung um die Mitte macht aus 10 mm Höhe 20 mm Höhe
        stehend = rechteck(0, 0, 40, 20, z=0, h=10, dreh3d=euler(x=90, drehpunkt="mitte"))
        self.assertAlmostEqual(eigenteil_hoehe(teil([stehend])), 15.0, places=6)  # Mitte z = 5, halbe Tiefe 10 → Oberkante 15

    def test_fold_handyhalter_ist_gueltig(self):
        platte = rechteck(0, 0, 160, 90, z=0, h=6)
        lehne = rechteck(5, 84, 150, 6, z=3, h=100, dreh3d=euler(x=-20, drehpunkt="punkt", p=(0, 84, 3)))
        lippe = rechteck(0, 0, 160, 6, z=0, h=16)
        self.assertEqual(eigenteil_pruefen(teil([platte, lehne, lippe], hoehe_mm=6)), [])

    def test_fehler_bei_loechern_und_konflikten(self):
        platte = rechteck(0, 0, 60, 40)
        loch_mitte = {"typ": "kreis", "x": 10, "y": 10, "r": 2, "loch": True, "dreh3d": euler(x=10, drehpunkt="mitte")}
        self.assertIn("nicht um seine Mitte", fehler(teil([platte, loch_mitte])))
        loch_kante = {"typ": "kreis", "x": 10, "y": 10, "r": 3, "loch": True, "kante_art": "fase", "kante_mm": 0.5, "dreh3d": euler(x=10, drehpunkt="punkt", p=(0, 0, 0))}
        self.assertIn("gedrehten Lochs", fehler(teil([platte, loch_kante])))
        gedreht = rechteck(0, 0, 20, 20, dreh3d=euler(z=10, drehpunkt="mitte"))
        self.assertIn("Kante des ganzen Teils", fehler(teil([platte, gedreht], kante_oben_art="fase", kante_oben_mm=1)))
        self.assertIn("Seitenlöcher", fehler(teil([platte, gedreht], seitenloecher=[{"seite": "vorne", "art": "rund", "pos_mm": 20, "z_mm": 5, "d_mm": 3}])))
        self.assertIn("nicht in der Schublade", fehler(teil([platte], dreh3d=euler(z=45, drehpunkt="mitte"), platziert=True)))
        self.assertTrue(eigenteil_pruefen(teil([platte, rechteck(0, 0, 10, 10, dreh3d={"schritte": [{"art": "kippen"}]})])))

    def test_kante_je_form_bleibt_bei_gedrehter_form_erlaubt(self):
        rund = rechteck(0, 0, 30, 20, kante_art="rund", kante_mm=1.5, dreh3d=euler(x=30, drehpunkt="mitte"))
        self.assertEqual(eigenteil_pruefen(teil([rund])), [])

    def test_bauraum_mit_gedrehter_form(self):
        lang = rechteck(0, 0, 250, 10, dreh3d=euler(z=90, drehpunkt="ursprung"))
        # um den Ursprung gedreht liegt der Körper bei negativem x; Ausdehnung 10 × 250 bleibt im Bauraum
        self.assertEqual(eigenteil_pruefen(teil([lang])), [])
        zu_gross = rechteck(0, 0, 250, 250, dreh3d=euler(z=45, drehpunkt="mitte"))
        self.assertIn("Bauraum", fehler(teil([zu_gross])))


class Datenmodell(unittest.TestCase):
    def test_alte_dateien_ohne_dreh3d_laden(self):
        alt = {"id": "E1", "name": "alt", "hoehe_mm": 10, "formen": [rechteck(0, 0, 10, 10)]}
        t = Eigenteil.from_dict(alt)
        self.assertIsNone(t.dreh3d)
        self.assertNotIn("dreh3d", t.formen[0])
        self.assertIsNone(t.to_dict()["dreh3d"])
        from sidecar.eigenteil import eigen_params

        self.assertNotIn("Dreh3d", eigen_params(t))  # keine Drehung: Parameter wie früher
        self.assertNotIn("Dreh3d", eigen_params(teil([rechteck(0, 0, 5, 5)], dreh3d=euler())))  # Nullwinkel zählt nicht

    def test_speichern_und_laden_erhaelt_drehung_exakt(self):
        formen = [rechteck(0, 0, 40, 20, dreh3d={"schritte": [euler(x=-20.5, y=3.25, z=181.125, drehpunkt="punkt", p=(1.5, 2.5, 3.5))["schritte"][0], {"art": "achse", "w": 12.5, "p": [0, 1, 2], "r": [1, 0, 0]}], "versatz": [1, 2, 3]})]
        t = teil(formen, dreh3d=euler(z=33.3, drehpunkt="mitte"))
        projekt = Projekt(nur_eigene=True, eigene=[t])
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "halter.cadstudio.json"
            projekt_speichern(projekt, pfad)
            geladen = projekt_laden(pfad)
        self.assertEqual(geladen.eigene[0].formen, formen)
        self.assertEqual(geladen.eigene[0].dreh3d, t.dreh3d)
        self.assertEqual(geladen.to_dict(), projekt.to_dict())

    def test_auftrag_enthaelt_drehung_genau_einmal(self):
        from sidecar.layout import auftrag_bauen

        form = rechteck(0, 0, 40, 20, dreh3d=euler(z=30, drehpunkt="mitte"))
        auftrag = auftrag_bauen(Projekt(nur_eigene=True, eigene=[teil([form], dreh3d=euler(x=10, drehpunkt="mitte"))]))
        self.assertTrue(auftrag["ok"], auftrag.get("fehler"))
        params = auftrag["teile"][0]["params"]
        self.assertEqual(params["Formen"][0]["dreh3d"], form["dreh3d"])
        self.assertEqual(params["Dreh3d"]["schritte"][0]["x"], 10)

    def test_ungueltige_drehung_blockiert_export(self):
        from sidecar.layout import auftrag_bauen

        form = rechteck(0, 0, 40, 20, dreh3d={"schritte": [{"art": "euler", "x": "oops"}]})
        auftrag = auftrag_bauen(Projekt(nur_eigene=True, eigene=[teil([form])]))
        self.assertFalse(auftrag["ok"])


if __name__ == "__main__":
    unittest.main()
