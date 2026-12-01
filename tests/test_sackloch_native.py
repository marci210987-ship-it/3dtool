# -*- coding: utf-8 -*-
"""B5-01: Sackloch-Prüfung mit Messung an den exportierten STEP-Körpern (läuft nativ in FreeCADCmd, Gruppe NATIVE_MODULES)."""

import math
import tempfile
import unittest
from pathlib import Path

try:
    import FreeCAD as App
    import Part

    MIT_FREECAD = True
except ImportError:
    MIT_FREECAD = False

R = 1.6585


def _formen(*extra):
    platte = {"typ": "rechteck", "x": 0, "y": 0, "b": 61, "t": 43, "z_mm": 0, "h_mm": 4}
    return [platte, *extra]


def _sack(z, h, x=30.0, y=21.5):
    return {"typ": "kreis", "x": x, "y": y, "r": R, "z_mm": z, "h_mm": h, "loch": True, "sackloch": True}


def _tasche(x, y, b, t):
    return {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t, "z_mm": 0, "h_mm": 2.5, "loch": True}


@unittest.skipUnless(MIT_FREECAD, "läuft nativ in FreeCADCmd")
class SacklochStepMessung(unittest.TestCase):
    def _export(self, formen):
        from sidecar.engine import generiere
        from sidecar.layout import Projekt

        projekt = {
            "format": "cadstudio.projekt", "version": 2, "name": "Sackloch", "nur_eigene": True,
            "eigene": [{"id": "E1", "name": "Platte", "hoehe_mm": 4, "formen": formen}],
        }
        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(Projekt.from_dict(projekt), Path(tmp) / "export")
            if not res["ok"]:
                return res, None
            shape = Part.read(res["teile"][0]["dateien"][0]["step"])
            return res, {"valid": shape.isValid(), "solids": len(shape.Solids), "volume": shape.Volume,
                         "inside": lambda x, y, z: shape.isInside(App.Vector(x, y, z), 1e-8, False)}

    def test_gueltiges_sackloch_hat_boden_und_wand(self):
        res, s = self._export(_formen(_sack(2.0, 3.0)))
        self.assertTrue(res["ok"], res.get("fehler"))
        self.assertTrue(s["valid"] and s["solids"] == 1)
        self.assertAlmostEqual(s["volume"], 61 * 43 * 4 - math.pi * R * R * 2.0, delta=1e-6)
        for z in (0.25, 1.99):
            self.assertTrue(s["inside"](30.0, 21.5, z), "Boden fehlt bei z=%s" % z)
        for z in (2.01, 3.99):
            self.assertFalse(s["inside"](30.0, 21.5, z), "Loch fehlt bei z=%s" % z)

    def test_versetzte_tasche_wird_abgelehnt_und_nichts_exportiert(self):
        res, s = self._export(_formen(_tasche(31.0, 19.0, 4.0, 5.0), _sack(2.0, 3.0)))
        self.assertFalse(res["ok"])
        self.assertIn("Das Sackloch würde das Bauteil durchbrechen", " ".join(res["fehler"]))
        self.assertIsNone(s)

    def test_dünner_boden_und_knappe_tasche_sind_gueltig(self):
        for rest in (0.05, 0.01):
            res, s = self._export(_formen(_sack(rest, 4.0 - rest + 1)))
            self.assertTrue(res["ok"], res.get("fehler"))
            self.assertAlmostEqual(s["volume"], 61 * 43 * 4 - math.pi * R * R * (4.0 - rest), delta=1e-6)
            self.assertTrue(s["inside"](30.0, 21.5, rest / 2.0))
        res, s = self._export(_formen(_tasche(31.67, 19.0, 4.0, 5.0), _sack(2.0, 3.0)))
        self.assertTrue(res["ok"], res.get("fehler"))
        self.assertAlmostEqual(s["volume"], 61 * 43 * 4 - 4 * 5 * 2.5 - math.pi * R * R * 2.0, delta=1e-6)
        # Zwischen Loch (x bis 31,6585) und Tasche (ab 31,67) bleibt Material
        self.assertTrue(s["inside"](31.664, 21.5, 1.0))

    def test_durchgangsbohrung_bleibt_durchgehend(self):
        res, s = self._export(_formen({"typ": "kreis", "x": 30, "y": 21.5, "r": R, "loch": True}))
        self.assertTrue(res["ok"], res.get("fehler"))
        self.assertAlmostEqual(s["volume"], 61 * 43 * 4 - math.pi * R * R * 4.0, delta=1e-6)
        self.assertFalse(s["inside"](30.0, 21.5, 0.25))


if __name__ == "__main__":
    unittest.main()
