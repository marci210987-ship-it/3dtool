# -*- coding: utf-8 -*-
"""B2-02: Die STL-Prüfung akzeptiert kleine und große gültige Körper und erkennt weiterhin ungültige Netze."""

import struct
import tempfile
import unittest
from pathlib import Path

from sidecar.stlcheck import pruefe_stl

FLAECHEN = [
    (0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7), (0, 1, 5), (0, 5, 4),
    (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7),
]


def quader(b, t, h, ox=0.0, oy=0.0, oz=0.0):
    p = [(0, 0, 0), (b, 0, 0), (b, t, 0), (0, t, 0), (0, 0, h), (b, 0, h), (b, t, h), (0, t, h)]
    return [(x + ox, y + oy, z + oz) for x, y, z in p]


def schreibe(pfad: Path, punkte, flaechen=FLAECHEN):
    daten = b"test" + b"\x00" * 76 + struct.pack("<I", len(flaechen))
    for a, b, c in flaechen:
        daten += struct.pack("<12fH", 0, 0, 0, *punkte[a], *punkte[b], *punkte[c], 0)
    pfad.write_bytes(daten)


class StlPruefungKlein(unittest.TestCase):
    def pruefe(self, punkte, flaechen=FLAECHEN, **kw):
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "t.stl"
            schreibe(pfad, punkte, flaechen)
            return pruefe_stl(pfad, **kw)

    def test_gueltige_koerper_jeder_groesse(self):
        for kante in (0.05, 0.051, 0.1, 0.4, 1.0, 10.0, 100.0, 250.0):
            r = self.pruefe(quader(kante, kante, kante), soll_groesse=(kante, kante, kante))
            self.assertTrue(r["ok"], "%s: %s" % (kante, r["fehler"]))
            self.assertAlmostEqual(r["volumen_mm3"], kante ** 3, delta=kante ** 3 * 1e-5)

    def test_kleiner_koerper_weit_vom_ursprung(self):
        r = self.pruefe(quader(0.05, 0.05, 0.05, 200.0, 200.0, 0.0), soll_groesse=(0.05, 0.05, 0.05))
        self.assertTrue(r["ok"], r["fehler"])

    def test_duenne_platte_ist_gueltig(self):
        r = self.pruefe(quader(250, 250, 0.05), soll_groesse=(250, 250, 0.05))
        self.assertTrue(r["ok"], r["fehler"])

    def test_netz_ohne_dicke_wird_erkannt(self):
        # Höhe 0: Ober- und Unterseite fallen zusammen
        r = self.pruefe(quader(10, 10, 0.0))
        self.assertFalse(r["ok"])
        self.assertIn("zusammenfallenden Eckpunkten", r["fehler"])

    def test_offenes_netz_wird_erkannt(self):
        r = self.pruefe(quader(10, 10, 10), FLAECHEN[:-2])
        self.assertFalse(r["ok"])
        self.assertIn("nicht wasserdicht", r["fehler"])

    def test_zusammenfallende_eckpunkte_werden_erkannt(self):
        punkte = quader(10, 10, 10)
        punkte[1] = punkte[0]  # Eckpunkt 1 fällt auf Eckpunkt 0
        r = self.pruefe(punkte)
        self.assertFalse(r["ok"])
        self.assertIn("zusammenfallenden Eckpunkten", r["fehler"])

    def test_abweichende_groesse_wird_auch_bei_kleinen_teilen_erkannt(self):
        r = self.pruefe(quader(0.05, 0.05, 0.05), soll_groesse=(0.5, 0.05, 0.05))
        self.assertFalse(r["ok"])
        self.assertIn("weicht vom Soll", r["fehler"])

    def test_nicht_endliche_koordinaten(self):
        punkte = quader(10, 10, 10)
        punkte[3] = (float("nan"), 0.0, 0.0)
        r = self.pruefe(punkte)
        self.assertFalse(r["ok"])


if __name__ == "__main__":
    unittest.main()
