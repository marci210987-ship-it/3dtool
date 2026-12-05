# -*- coding: utf-8 -*-
"""Bedingungen (Mittig, Randabstand, Abstand, verteilt) für Ellipse, Kegel und Kugel als Bezug und Ziel (B9-01), Spiegel der Oberfläche."""

import math
import unittest

from sidecar.bedingungen import anwenden

PLATTE = {"typ": "rechteck", "fid": "p", "x": 0, "y": 0, "b": 80, "t": 60, "loch": False}
ELLIPSE = {"typ": "ellipse", "fid": "e", "x": 19, "y": 18, "rx": 12, "ry": 8, "loch": False}
KEGEL = {"typ": "kegel", "fid": "k", "x": 40, "y": 30, "r": 10, "r2": 4, "loch": False}
KUGEL = {"typ": "kugel", "fid": "g", "x": 15, "y": 45, "r": 6, "loch": False}


def loch(fid="l", **kw):
    d = {"typ": "kreis", "fid": fid, "x": 0, "y": 0, "r": 1.5, "loch": True}
    d.update(kw)
    return d


class BedingungenZentrierteFormen(unittest.TestCase):
    def test_mittig_folgt_der_ellipse(self):
        for bezug, soll in ((ELLIPSE, (19, 18)), (KEGEL, (40, 30)), (KUGEL, (15, 45))):
            formen = anwenden([PLATTE, bezug, loch()], [{"art": "mittig", "quelle": bezug["fid"], "ziel": "l"}])
            self.assertEqual((formen[2]["x"], formen[2]["y"]), soll)
            verschoben = dict(bezug, x=bezug["x"] + 7, y=bezug["y"] - 3)
            formen = anwenden([PLATTE, verschoben, loch()], [{"art": "mittig", "quelle": bezug["fid"], "ziel": "l"}])
            self.assertEqual((formen[2]["x"], formen[2]["y"]), (soll[0] + 7, soll[1] - 3))

    def test_randabstand_an_der_ellipse(self):
        regel = {"art": "randabstand", "quelle": "e", "ziel": "l", "seite_x": "links", "abstand_x": 4, "seite_y": "oben", "abstand_y": 2}
        l = anwenden([PLATTE, ELLIPSE, loch()], [regel])[2]
        self.assertAlmostEqual(l["x"], 19 - 12 + 4)
        self.assertAlmostEqual(l["y"], 18 + 8 - 2)

    def test_randabstand_an_der_gedrehten_ellipse_nutzt_die_huelle(self):
        e = dict(ELLIPSE, winkel=90)
        regel = {"art": "randabstand", "quelle": "e", "ziel": "l", "seite_x": "rechts", "abstand_x": 1, "seite_y": "unten", "abstand_y": 1}
        l = anwenden([PLATTE, e, loch()], [regel])[2]
        self.assertAlmostEqual(l["x"], 19 + 8 - 1, places=9)  # gedreht: halbe Breite 8, halbe Tiefe 12
        self.assertAlmostEqual(l["y"], 18 - 12 + 1, places=9)

    def test_ziel_ist_eine_ellipse_oder_kugel(self):
        regel = {"art": "mittig", "quelle": "p", "ziel": "e"}
        e = anwenden([PLATTE, dict(ELLIPSE, x=1, y=1)], [regel])[1]
        self.assertEqual((e["x"], e["y"]), (40, 30))
        regel = {"art": "abstand", "quelle": "p", "ziel": "g", "dx": 5, "dy": -5}
        g = anwenden([PLATTE, KUGEL], [regel])[1]
        self.assertEqual((g["x"], g["y"]), (45, 25))

    def test_nicht_unterstuetzte_form_wird_abgelehnt(self):
        text = {"typ": "text", "fid": "t", "x": 0, "y": 0, "text": "A", "schrift_mm": 5, "loch": False}
        with self.assertRaises(ValueError):
            anwenden([PLATTE, text, loch()], [{"art": "mittig", "quelle": "t", "ziel": "l"}])


if __name__ == "__main__":
    unittest.main()
