# -*- coding: utf-8 -*-
"""Tests für Phase 2: Randabstand-Bedingungen, 3MF/STEP-Export und cad_kernel."""

from __future__ import annotations

import math
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sidecar.bedingungen import anwenden
from sidecar.cad_kernel import CadKernel, pruefe_3mf, schreibe_3mf
from sidecar.detect_freecad import detect
from sidecar.engine import FreeCADSession, generiere
from sidecar.layout import Projekt


class RandabstandUnd3MFTest(unittest.TestCase):
    def test_freecad_session_erfuellt_cad_kernel_protokoll(self):
        self.assertIsInstance(FreeCADSession([sys.executable]), CadKernel)

    def test_randabstand_haelt_bohrungen_bei_massanderung_exakt(self):
        formen = [
            {"fid": "platte", "typ": "rechteck", "x": 0, "y": 0, "b": 80, "t": 50, "loch": False},
            {"fid": "mitte", "typ": "kreis", "x": 0, "y": 0, "r": 5, "loch": True},
            {"fid": "ecke_ro", "typ": "kreis", "x": 0, "y": 0, "r": 2.5, "loch": True},
        ]
        regeln = [
            {"art": "mittig", "quelle": "platte", "ziel": "mitte"},
            {
                "art": "randabstand",
                "quelle": "platte",
                "ziel": "ecke_ro",
                "seite_x": "rechts",
                "abstand_x": 10,
                "seite_y": "oben",
                "abstand_y": 12,
            },
        ]
        g1 = anwenden(formen, regeln)
        self.assertEqual((g1[1]["x"], g1[1]["y"]), (40.0, 25.0))
        self.assertEqual((g1[2]["x"], g1[2]["y"]), (70.0, 38.0))

        # Platte vergrößern auf 120 x 90 mm -> abhängige Bohrungen wandern automatisch mit
        formen[0]["b"] = 120
        formen[0]["t"] = 90
        g2 = anwenden(formen, regeln)
        self.assertEqual((g2[1]["x"], g2[1]["y"]), (60.0, 45.0))
        self.assertEqual((g2[2]["x"], g2[2]["y"]), (110.0, 78.0))

    def test_3mf_writer_und_validator(self):
        with tempfile.TemporaryDirectory() as tmp:
            ziel = Path(tmp) / "wuerfel.3mf"
            pts = [
                (0.0, 0.0, 0.0), (10.0, 0.0, 0.0), (10.0, 10.0, 0.0), (0.0, 10.0, 0.0),
                (0.0, 0.0, 10.0), (10.0, 0.0, 10.0), (10.0, 10.0, 10.0), (0.0, 10.0, 10.0),
            ]
            tris = [
                (0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7),
                (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5),
                (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7),
            ]
            schreibe_3mf(ziel, [("Wuerfel", pts, tris)])
            check = pruefe_3mf(ziel)
            self.assertTrue(check["ok"], check)
            self.assertEqual(check["unit"], "millimeter")
            self.assertEqual(check["dreiecke"], 12)


class Export3MFUndSTEPTest(unittest.TestCase):
    def test_export_erzeugt_valide_stl_3mf_step_und_fcstd(self):
        info = detect(os.environ.get("FREECADCMD") or None, probe=True)
        if not info.get("gefunden"):
            self.skipTest("FreeCAD 1.1.x nicht verfügbar.")
        projekt = Projekt.from_dict(
            {
                "format": "cadstudio.projekt",
                "version": 2,
                "name": "Phase2Export",
                "schublade": {"innenbreite_mm": 480, "innentiefe_mm": 420},
                "boxen": [],
                "nur_eigene": True,
                "eigene": [
                    {
                        "id": "E1",
                        "name": "Halter",
                        "hoehe_mm": 6.0,
                        "formen": [
                            {"fid": "p", "typ": "rechteck", "x": 0, "y": 0, "b": 60, "t": 40, "loch": False},
                            {"fid": "l", "typ": "kreis", "x": 0, "y": 0, "r": 4.0, "loch": True},
                        ],
                        "bedingungen": [
                            {"art": "randabstand", "quelle": "p", "ziel": "l", "seite_x": "rechts", "abstand_x": 15, "seite_y": "mitte", "abstand_y": 0}
                        ],
                    }
                ],
            }
        )
        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(projekt, Path(tmp), freecad_pfad=info["pfad"])
            self.assertTrue(res["ok"], res.get("fehler"))
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(Path(d["step"]).is_file())
            self.assertTrue(Path(d["fcstd"]).is_file())
            self.assertTrue(pruefe_3mf(d["threemf"])["ok"])
            self.assertIn("ISO-10303-21", Path(d["step"]).read_text(encoding="utf-8", errors="ignore"))
            soll_vol = 60.0 * 40.0 * 6.0 - math.pi * 16.0 * 6.0
            self.assertAlmostEqual(d["solid"]["volume_mm3"], soll_vol, delta=1.0)


if __name__ == "__main__":
    unittest.main()
