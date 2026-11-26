import base64
import struct
import tempfile
import unittest
from pathlib import Path

from sidecar.detect_freecad import detect
from sidecar.eigenteil import Eigenteil, eigenteil_pruefen, eigenteil_sollgroesse
from sidecar.engine import generiere, vorschau_bauen
from sidecar.layout import Projekt


def _binaer_quader_b64(b: float, t: float, h: float) -> str:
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


class StlImportBackendTest(unittest.TestCase):
    def test_eigenteil_mit_mesh_stl_validierung_und_groesse(self):
        teil = Eigenteil.from_dict(
            {
                "id": "E1",
                "name": "Halter",
                "hoehe_mm": 10,
                "formen": [],
                "mesh_stl": {
                    "stl_b64": _binaer_quader_b64(40, 25, 10),
                    "bbox_mm": [0, 0, 0, 40, 25, 10],
                    "dreiecke": 12,
                    "skala": [1.5, 1.0, 2.0],
                },
            }
        )
        self.assertEqual(eigenteil_pruefen(teil), [])
        self.assertEqual(eigenteil_sollgroesse(teil), [60.0, 25.0, 20.0])

    def test_freecad_vorschau_und_export_fuer_importiertes_stl(self):
        info = detect()
        if not info.get("gefunden"):
            self.skipTest("FreeCAD nicht gefunden")
        teil = Eigenteil.from_dict(
            {
                "id": "E1",
                "name": "ImportBox",
                "hoehe_mm": 10,
                "x_mm": 15,
                "y_mm": 5,
                "z_mm": 5,
                "drehung": 90,
                "formen": [],
                "mesh_stl": {
                    "stl_b64": _binaer_quader_b64(40, 20, 10),
                    "bbox_mm": [0, 0, 0, 40, 20, 10],
                    "dreiecke": 12,
                    "skala": [1.5, 1.0, 1.0],
                },
            }
        )
        projekt_obj = Projekt(name="stl_test", nur_eigene=True, eigene=[teil])
        projekt = projekt_obj.to_dict()
        vs = vorschau_bauen(projekt)
        self.assertTrue(vs["ok"], vs)
        self.assertEqual(len(vs["netze"]), 1)
        bb = vs["netze"][0]["bbox_mm"]
        # 40*1.5=60 gedreht um 90° -> Breite 20, Tiefe 60
        self.assertAlmostEqual(bb[3] - bb[0], 20.0, places=1)
        self.assertAlmostEqual(bb[4] - bb[1], 60.0, places=1)
        self.assertAlmostEqual(bb[5] - bb[2], 10.0, places=1)
        self.assertAlmostEqual(bb[2], 5.0, places=1)

        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(projekt_obj, Path(tmp))
            self.assertTrue(res["ok"], res)
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(d["mesh_unabhaengig"]["ok"])
            self.assertAlmostEqual(d["mesh_freecad"]["zmin"], 5.0, places=1)

    def test_offenes_stl_meldet_verstaendliche_warnung(self):
        # Offenes 1-Dreieck-Mesh darf keinen Volume-Absturz auslösen und liefert verständliche Warnung
        buf = bytearray(84 + 50)
        buf[:10] = b"OffenSTL  "
        struct.pack_into("<I", buf, 80, 1)
        struct.pack_into("<3f3f3f", buf, 84 + 12, 0.0, 0.0, 0.0, 20.0, 0.0, 0.0, 0.0, 20.0, 0.0)
        teil = Eigenteil.from_dict(
            {
                "id": "E1",
                "name": "OffeneHalterung",
                "hoehe_mm": 10,
                "formen": [],
                "mesh_stl": {
                    "stl_b64": base64.b64encode(bytes(buf)).decode("ascii"),
                    "bbox_mm": [0, 0, 0, 20, 20, 1],
                    "dreiecke": 1,
                },
            }
        )
        projekt_obj = Projekt(name="offen_test", nur_eigene=True, eigene=[teil])
        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(projekt_obj, Path(tmp))
            self.assertFalse(res["ok"])
            text = " ".join(res["teile"][0].get("fehler") or [])
            self.assertIn("nicht geschlossen", text)


if __name__ == "__main__":
    unittest.main()
