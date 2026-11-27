# -*- coding: utf-8 -*-
"""Tests für AP2: Kugel, Kegel, Kegelstumpf und Ellipse mit FreeCAD 1.1.x."""

from __future__ import annotations

import math
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sidecar.detect_freecad import detect
from sidecar.engine import generiere
from sidecar.layout import Projekt


class AP2GrundkoerperTest(unittest.TestCase):
    def setUp(self):
        info = detect(os.environ.get("FREECADCMD") or None, probe=True)
        if not info.get("gefunden"):
            self.skipTest("FreeCAD 1.1.x nicht verfügbar.")
        self.fc = info["pfad"]

    def _exportiere(self, formen: list[dict], hoehe: float = 10.0):
        p = Projekt.from_dict(
            {
                "format": "cadstudio.projekt",
                "version": 2,
                "name": "AP2",
                "schublade": {"innenbreite_mm": 480, "innentiefe_mm": 420},
                "boxen": [],
                "nur_eigene": True,
                "eigene": [{"id": "E1", "name": "AP2Teil", "hoehe_mm": hoehe, "formen": formen}],
            }
        )
        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(p, Path(tmp), freecad_pfad=self.fc)
            self.assertTrue(res["ok"], res.get("fehler"))
            return res["teile"][0]["dateien"][0]

    def test_kugel_volumen_und_bbox(self):
        r = 12.0
        d = self._exportiere([{"typ": "kugel", "x": 20, "y": 20, "r": r, "loch": False}])
        self.assertAlmostEqual(d["solid"]["volume_mm3"], (4.0 / 3.0) * math.pi * r**3, delta=2.0)
        for m in d["solid"]["bbox_mm"]:
            self.assertAlmostEqual(m, 2 * r, delta=0.05)

    def test_kegelstumpf_volumen_und_bbox(self):
        r1, r2, h = 15.0, 7.0, 20.0
        d = self._exportiere([{"typ": "kegel", "x": 20, "y": 20, "r": r1, "r2": r2, "h_mm": h, "loch": False}], hoehe=h)
        soll = (math.pi * h / 3.0) * (r1**2 + r1 * r2 + r2**2)
        self.assertAlmostEqual(d["solid"]["volume_mm3"], soll, delta=2.0)
        self.assertAlmostEqual(d["solid"]["bbox_mm"][2], h, delta=0.05)

    def test_ellipse_volumen_und_bbox(self):
        rx, ry, h = 25.0, 12.0, 8.0
        d = self._exportiere([{"typ": "ellipse", "x": 30, "y": 20, "rx": rx, "ry": ry, "loch": False}], hoehe=h)
        self.assertAlmostEqual(d["solid"]["volume_mm3"], math.pi * rx * ry * h, delta=2.0)
        self.assertAlmostEqual(d["solid"]["bbox_mm"][0], 2 * rx, delta=0.05)
        self.assertAlmostEqual(d["solid"]["bbox_mm"][1], 2 * ry, delta=0.05)


if __name__ == "__main__":
    unittest.main()
