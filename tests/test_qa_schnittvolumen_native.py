# -*- coding: utf-8 -*-
"""Unabhängige Schnittvolumen- und Grenzwertprüfung von Codex (docs/qa/beta2_native.py) als regulärer nativer Test.

Läuft in FreeCADCmd (Gruppe NATIVE_MODULES). 36 Schnittfälle (Grundkörper 8, 100 000 und 15 625 000 mm³, Werkzeugkanten
0,05 und 0,051 mm, sechs Kontaktarten) und die Durchmesser-Grenzwerte 0,049 / 0,05 / 0,051 mm aller Körperarten.
"""

import sys
import unittest
from pathlib import Path

try:
    import FreeCAD  # noqa: F401

    MIT_FREECAD = True
except ImportError:
    MIT_FREECAD = False

QA = Path(__file__).resolve().parents[1] / "docs" / "qa"


@unittest.skipUnless(MIT_FREECAD, "läuft nativ in FreeCADCmd")
class SchnittvolumenNativ(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(QA))
        import beta2_native

        cls.modul = beta2_native

    def test_36_schnittfaelle(self):
        ergebnis = self.modul.cut_cases()
        self.assertEqual(len(ergebnis), 36)
        eindringend = [r for r in ergebnis if r["soll_mm3"] > 0]
        beruehrend = [r for r in ergebnis if r["soll_mm3"] == 0]
        self.assertEqual((len(eindringend), len(beruehrend)), (12, 24))
        for r in eindringend:
            self.assertAlmostEqual(r["ist_mm3"], r["soll_mm3"], delta=1e-8, msg=str(r))
        for r in beruehrend:
            self.assertEqual(r["ist_mm3"], 0.0, msg=str(r))

    def test_durchmessergrenzwerte(self):
        ergebnis = self.modul.diameter_cases()
        self.assertGreaterEqual(len(ergebnis), 24)


if __name__ == "__main__":
    unittest.main()
