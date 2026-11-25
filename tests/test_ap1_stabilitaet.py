import os
import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sidecar.detect_freecad import detect  # noqa: E402
from sidecar.engine import vorschau_bauen  # noqa: E402


class AP1StabilitaetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        info = detect(os.environ.get("FREECADCMD") or None, probe=True)
        if not info.get("gefunden"):
            raise unittest.SkipTest("FreeCADCmd nicht gefunden")
        cls.fc = info["pfad"]

    def test_montagewinkel_mehrere_koerper_unterschiedliche_hoehen_und_seitenbohrung(self):
        """AP1: 2. Quader 60x5x40 auf Grundplatte 60x40x5 + gestapelter Zylinder z=5, h=12 + Seitenbohrung."""
        projekt = {
            "name": "AP1 Winkel",
            "nur_eigene": True,
            "eigene": [
                {
                    "id": "w1",
                    "name": "Montagewinkel",
                    "hoehe_mm": 5,
                    "boden_mm": 0,
                    "anzahl": 1,
                    "formen": [
                        {"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 60, "t": 40, "h_mm": 5, "loch": False},
                        {"typ": "rechteck", "fid": "f2", "x": 0, "y": 35, "b": 60, "t": 5, "h_mm": 40, "loch": False},
                        {"typ": "kreis", "fid": "f3", "x": 30, "y": 20, "r": 4, "h_mm": 5, "loch": True},
                    ],
                    "bedingungen": [],
                    "kante_oben_art": "rund",
                    "kante_oben_mm": 0.5,
                    "kante_unten_mm": 0.4,
                    "seitenloecher": [
                        {"seite": "hinten", "art": "rund", "pos_mm": 30, "z_mm": 25, "d_mm": 6, "tiefe_mm": 10},
                    ],
                    "profil": [],
                }
            ],
        }
        r = vorschau_bauen(projekt, ["w1"], self.fc)
        self.assertTrue(r.get("ok"), r)
        netze = r.get("netze", [])
        self.assertEqual(len(netze), 1)
        bb = netze[0]["bbox_mm"]
        self.assertAlmostEqual(bb[3] - bb[0], 60.0, delta=0.2)
        self.assertAlmostEqual(bb[4] - bb[1], 40.0, delta=0.2)
        self.assertAlmostEqual(bb[5] - bb[2], 40.0, delta=0.2)

    def test_gestapelte_starthoehen_und_schnittmenge(self):
        """AP1: Mehrere Koerper mit unterschiedlichen Starthoehen (z_mm) und ueberlappende Boolesche Ops."""
        projekt = {
            "name": "AP1 Stapel",
            "nur_eigene": True,
            "eigene": [
                {
                    "id": "s1",
                    "name": "Stapel",
                    "hoehe_mm": 6,
                    "boden_mm": 0,
                    "anzahl": 1,
                    "formen": [
                        {"typ": "rechteck", "fid": "a", "x": 0, "y": 0, "b": 40, "t": 40, "h_mm": 6, "z_mm": 0, "loch": False},
                        {"typ": "kreis", "fid": "b", "x": 20, "y": 20, "r": 12, "h_mm": 10, "z_mm": 6, "loch": False},
                        {"typ": "kreis", "fid": "c", "x": 20, "y": 20, "r": 5, "h_mm": 8, "z_mm": 16, "loch": False},
                    ],
                    "bedingungen": [],
                    "kante_oben_art": "keine",
                    "kante_oben_mm": 0,
                    "kante_unten_mm": 0,
                    "seitenloecher": [],
                    "profil": [],
                }
            ],
        }
        r = vorschau_bauen(projekt, ["s1"], self.fc)
        self.assertTrue(r.get("ok"), r)
        bb = r["netze"][0]["bbox_mm"]
        self.assertAlmostEqual(bb[5] - bb[2], 24.0, delta=0.2)


if __name__ == "__main__":
    unittest.main()
