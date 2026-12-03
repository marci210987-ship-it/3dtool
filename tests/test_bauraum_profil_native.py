# -*- coding: utf-8 -*-
"""Review-Befund beta.10: Der Worker prüft den Bauraum des Druckprofils (nicht fest 256 mm), auch bei importierter STL ohne KeyError."""

import tempfile
import unittest
from pathlib import Path

try:
    import FreeCAD  # noqa: F401

    MIT_FREECAD = True
except ImportError:
    MIT_FREECAD = False


def _projekt(breite, bauraum):
    return {"format": "cadstudio.projekt", "version": 2, "name": "Bauraum", "nur_eigene": True,
            "schublade": {"bauraum_mm": bauraum},
            "eigene": [{"id": "E1", "name": "Teil", "hoehe_mm": 10, "boden_mm": 0, "anzahl": 1,
                        "formen": [{"typ": "rechteck", "x": 0, "y": 0, "b": breite, "t": 50, "h_mm": 10, "loch": False}]}]}


@unittest.skipUnless(MIT_FREECAD, "läuft nativ in FreeCADCmd")
class BauraumProfil(unittest.TestCase):
    def _lauf(self, breite, bauraum):
        from sidecar.engine import generiere
        from sidecar.layout import Projekt

        with tempfile.TemporaryDirectory() as tmp:
            return generiere(Projekt.from_dict(_projekt(breite, bauraum)), Path(tmp) / "export")

    def test_groesserer_bauraum_des_profils_erlaubt_300_mm(self):
        res = self._lauf(300, [350, 350, 350])
        self.assertTrue(res["ok"], res.get("fehler"))

    def test_ueberschreitung_meldet_den_profilbauraum(self):
        res = self._lauf(300, [256, 256, 256])
        self.assertFalse(res["ok"])
        self.assertTrue(any("Bauraum" in str(f) for f in res["fehler"]), res["fehler"])


if __name__ == "__main__":
    unittest.main()
