import json
import tempfile
import unittest
from pathlib import Path

from sidecar.engine import speichere_und_merke

PROJEKT = {
    "format": "cadstudio.projekt", "version": 2, "name": "Schutz", "schublade": {}, "boxen": [], "nur_eigene": True,
    "eigene": [{"id": "E1", "formen": [{"typ": "rechteck", "x": 0, "y": 0, "b": 10, "t": 10, "loch": False}]}],
}


class SpeichernSchutz(unittest.TestCase):
    def test_fremde_vorhandene_datei_wird_nicht_still_ueberschrieben(self):
        with tempfile.TemporaryDirectory() as tmp:
            fremd = Path(tmp) / "andere.cadstudio.json"
            fremd.write_text('{"original": true}', encoding="utf-8")
            antwort = speichere_und_merke(PROJEKT, str(fremd), "", 0, eigener_pfad="")
            self.assertFalse(antwort["ok"])
            self.assertTrue(antwort["existiert"])
            self.assertEqual(json.loads(fremd.read_text(encoding="utf-8")), {"original": True})
            ok = speichere_und_merke(PROJEKT, str(fremd), "", 0, eigener_pfad="", ersetzen=True)
            self.assertTrue(ok["ok"])

    def test_eigene_datei_wird_normal_ueberschrieben(self):
        with tempfile.TemporaryDirectory() as tmp:
            ziel = Path(tmp) / "mein.cadstudio.json"
            self.assertTrue(speichere_und_merke(PROJEKT, str(ziel), "", 0, eigener_pfad="")["ok"])
            self.assertTrue(speichere_und_merke(PROJEKT, str(ziel), "", 0, eigener_pfad=str(ziel))["ok"])

    def test_ohne_eigener_pfad_bleibt_verhalten_wie_bisher(self):
        with tempfile.TemporaryDirectory() as tmp:
            ziel = Path(tmp) / "alt.cadstudio.json"
            ziel.write_text("{}", encoding="utf-8")
            self.assertTrue(speichere_und_merke(PROJEKT, str(ziel))["ok"])


if __name__ == "__main__":
    unittest.main()
