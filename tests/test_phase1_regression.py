# -*- coding: utf-8 -*-
"""Regressionstests für Phase 1: Worker-Lifecycle, Fehlerbehandlung und geometrische Genauigkeit."""

from __future__ import annotations

import math
import os
import sys
import tempfile
import unittest
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sidecar.detect_freecad import detect, freecad_command
from sidecar.engine import FreeCADSession, generiere, vorschau_bauen
from sidecar.layout import Projekt


def _freecad_pfad() -> str | None:
    info = detect(os.environ.get("FREECADCMD") or None, probe=True)
    return info["pfad"] if info.get("gefunden") else None


class WorkerLifecycleTest(unittest.TestCase):
    def test_fehlerhafter_start_hinterlaesst_keine_offenen_handles_oder_portfile(self):
        with warnings.catch_warnings(record=True) as w:
            warnings.simplefilter("always", ResourceWarning)
            session = FreeCADSession([sys.executable, "-c", "import sys; sys.stderr.write('boom'); sys.exit(2)"])
            with self.assertRaises(RuntimeError) as ctx:
                session.start(timeout=10)
            self.assertIn("boom", str(ctx.exception))
            self.assertIsNone(session.proc)
            self.assertIsNone(session.sock)
            self.assertIsNone(session.portfile)
        res_warnings = [x for x in w if issubclass(x.category, ResourceWarning)]
        self.assertEqual(res_warnings, [], [str(x.message) for x in res_warnings])

    def test_request_ohne_aktive_sitzung_meldet_klaren_fehler(self):
        session = FreeCADSession([sys.executable])
        with self.assertRaises(RuntimeError) as ctx:
            session.request({"cmd": "ping"})
        self.assertIn("Keine aktive FreeCAD-Sitzung", str(ctx.exception))

    def test_vorschau_fehler_beim_worker_start_liefert_sauberen_fehler_statt_exception(self):
        from unittest.mock import patch

        projekt = {
            "format": "cadstudio.projekt",
            "version": 1,
            "name": "Test",
            "schublade": {"innenbreite_mm": 480, "innentiefe_mm": 420},
            "boxen": [],
            "nur_eigene": True,
            "eigene": [
                {
                    "id": "E1",
                    "name": "Platte",
                    "hoehe_mm": 5.0,
                    "formen": [{"typ": "rechteck", "x": 0, "y": 0, "b": 40, "t": 30, "loch": False}],
                }
            ],
        }
        with patch("sidecar.engine.freecad_befehl", return_value=([sys.executable, "-c", "import sys; sys.exit(3)"], {"gefunden": True})):
            antwort = vorschau_bauen(projekt)
        self.assertFalse(antwort["ok"])
        self.assertTrue(antwort.get("fehler"))
        self.assertEqual(antwort["netze"], [])


class GeometrieUndVorschauGenauigkeitTest(unittest.TestCase):
    def setUp(self):
        self.fc = _freecad_pfad()
        if not self.fc:
            self.skipTest("FreeCAD 1.1.x nicht verfügbar.")

    def test_session_sauber_ohne_resource_warning(self):
        befehl = freecad_command(Path(self.fc))
        with warnings.catch_warnings(record=True) as w:
            warnings.simplefilter("always", ResourceWarning)
            with FreeCADSession(befehl) as session:
                res = session.request({"cmd": "ping"}, timeout=30)
                self.assertTrue(res["ok"])
        res_warnings = [x for x in w if issubclass(x.category, ResourceWarning)]
        self.assertEqual(res_warnings, [], [str(x.message) for x in res_warnings])

    def test_mittige_bohrung_und_kreismuster_vorschau_gleich_export_und_parametrisch(self):
        # Platte 80 x 80 x 8 mm mit mittiger Bohrung (r=5) und 6er-Kreismuster (R=25, r=3)
        lochkreis = [
            {
                "typ": "kreis",
                "x": round(40.0 + 25.0 * math.cos(math.radians(60 * k)), 4),
                "y": round(40.0 + 25.0 * math.sin(math.radians(60 * k)), 4),
                "r": 3.0,
                "loch": True,
            }
            for k in range(6)
        ]
        basis_projekt = {
            "format": "cadstudio.projekt",
            "version": 1,
            "name": "Genauigkeit",
            "schublade": {"innenbreite_mm": 480, "innentiefe_mm": 420},
            "boxen": [],
            "nur_eigene": True,
            "eigene": [
                {
                    "id": "E1",
                    "name": "Flansch",
                    "hoehe_mm": 8.0,
                    "formen": [
                        {"fid": "platte", "typ": "rechteck", "x": 0, "y": 0, "b": 80, "t": 80, "loch": False},
                        {"fid": "mitte", "typ": "kreis", "x": 0, "y": 0, "r": 5.0, "loch": True},
                        *lochkreis,
                    ],
                    "bedingungen": [{"art": "mittig", "quelle": "platte", "ziel": "mitte"}],
                }
            ],
        }

        vorschau = vorschau_bauen(basis_projekt, teil_ids=["E1"], freecad_pfad=self.fc)
        self.assertTrue(vorschau["ok"], vorschau.get("fehler"))
        netz = vorschau["netze"][0]
        bb = netz["bbox_mm"]
        self.assertAlmostEqual(bb[3] - bb[0], 80.0, places=2)
        self.assertAlmostEqual(bb[4] - bb[1], 80.0, places=2)
        self.assertAlmostEqual(bb[5] - bb[2], 8.0, places=2)

        soll_vol = 80.0 * 80.0 * 8.0 - (math.pi * 25.0 + 6 * math.pi * 9.0) * 8.0
        self.assertAlmostEqual(netz["volumen_mm3"], soll_vol, delta=2.0)

        with tempfile.TemporaryDirectory() as tmp:
            export = generiere(Projekt.from_dict(basis_projekt), Path(tmp), freecad_pfad=self.fc)
            self.assertTrue(export["ok"], export.get("fehler"))
            datei = export["teile"][0]["dateien"][0]
            self.assertAlmostEqual(datei["solid"]["volume_mm3"], netz["volumen_mm3"], delta=0.5)
            for idx in range(3):
                self.assertAlmostEqual(datei["solid"]["bbox_mm"][idx], bb[idx + 3] - bb[idx], delta=0.05)

        # Wiederholbare parametrische Änderung: Höhe 8 mm -> 14 mm
        geaendert = {
            **basis_projekt,
            "eigene": [{**basis_projekt["eigene"][0], "hoehe_mm": 14.0}],
        }
        vorschau_neu = vorschau_bauen(geaendert, teil_ids=["E1"], freecad_pfad=self.fc)
        self.assertTrue(vorschau_neu["ok"], vorschau_neu.get("fehler"))
        netz_neu = vorschau_neu["netze"][0]
        self.assertAlmostEqual(netz_neu["bbox_mm"][5] - netz_neu["bbox_mm"][2], 14.0, places=2)
        self.assertAlmostEqual(netz_neu["volumen_mm3"], soll_vol * (14.0 / 8.0), delta=3.0)


if __name__ == "__main__":
    unittest.main()
