import base64
import struct
import tempfile
import unittest
from pathlib import Path

from sidecar.engine import vorschau_bauen
from sidecar.fc_worker import baue_teil
from sidecar.layout import Projekt, auftrag_bauen, projekt_laden, projekt_speichern


def _make_box_stl_b64(w: float = 20.0, d: float = 20.0, h: float = 10.0) -> str:
    pts = [
        (0, 0, 0), (w, 0, 0), (w, d, 0), (0, d, 0),
        (0, 0, h), (w, 0, h), (w, d, h), (0, d, h),
    ]
    faces = [
        (0, 2, 1), (0, 3, 2),
        (4, 5, 6), (4, 6, 7),
        (0, 1, 5), (0, 5, 4),
        (1, 2, 6), (1, 6, 5),
        (2, 3, 7), (2, 7, 6),
        (3, 0, 4), (3, 4, 7),
    ]
    tris = b"".join(
        struct.pack("<3f3f3f3fH", 0.0, 0.0, 1.0, *pts[a], *pts[b], *pts[c], 0)
        for a, b, c in faces
    )
    raw = b"test_stl" + b"\x00" * 72 + struct.pack("<I", len(faces)) + tris
    return base64.b64encode(raw).decode("ascii")


class TestStlPlusQuaderPersistence(unittest.TestCase):
    def _sample_project(self) -> dict:
        return {
            "format": "cadstudio.projekt",
            "version": 2,
            "name": "STL_Plus_Quader",
            "nur_eigene": True,
            "schublade": {
                "breite_mm": 300,
                "tiefe_mm": 300,
                "nutzhoehe_mm": 50,
                "boden_platte_mm": 3,
                "wandstaerke_mm": 2,
                "verbinder_spiel_mm": 0.2,
                "bauraum_mm": [250, 250, 250],
            },
            "eigene": [
                {
                    "id": "E1",
                    "name": "STLTeil",
                    "hoehe_mm": 10,
                    "boden_mm": 0,
                    "mesh_stl": {
                        "stl_b64": _make_box_stl_b64(20.0, 20.0, 10.0),
                        "dateiname": "box.stl",
                        "bbox_mm": [0.0, 0.0, 0.0, 20.0, 20.0, 10.0],
                        "dreiecke": 12,
                    },
                    "formen": [
                        {
                            "typ": "rechteck",
                            "fid": "q1",
                            "x": 0.0,
                            "y": 0.0,
                            "b": 10.0,
                            "t": 10.0,
                            "z_mm": 10.0,
                            "h_mm": 10.0,
                            "loch": False,
                        }
                    ],
                }
            ],
        }

    def test_vorschau_und_export_enthalten_quader_auf_stl_teil(self):
        daten = self._sample_project()
        res = vorschau_bauen(daten, ["E1"])
        self.assertTrue(res["ok"], res.get("fehler"))
        self.assertEqual(len(res["netze"]), 1)
        netz = res["netze"][0]
        # 20x20x10 (4000 mm3) + 10x10x10 (1000 mm3) = 5000 mm3, ZMax = 20 mm
        self.assertAlmostEqual(netz["volumen_mm3"], 5000.0, delta=5.0)
        self.assertAlmostEqual(netz["bbox_mm"][5], 20.0, delta=0.1)

        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            projekt_pfad = out_dir / "projekt.cadstudio.json"
            projekt_speichern(Projekt.from_dict(daten), projekt_pfad)
            geladen = projekt_laden(projekt_pfad)
            auftrag = auftrag_bauen(geladen)
            self.assertTrue(auftrag["ok"], auftrag.get("fehler"))
            exp = baue_teil(auftrag["teile"][0], out_dir)
            self.assertTrue(exp["ok"], exp.get("fehler"))
            datei = exp["dateien"][0]
            self.assertAlmostEqual(datei["solid"]["volume_mm3"], 5000.0, delta=5.0)
            self.assertTrue(Path(datei["stl"]).is_file())
            self.assertTrue(Path(datei["step"]).is_file())
            import Part

            step_shape = Part.read(datei["step"])
            self.assertAlmostEqual(step_shape.Volume, 5000.0, delta=5.0)


if __name__ == "__main__":
    unittest.main()
