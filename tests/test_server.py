# -*- coding: utf-8 -*-
"""Lokaler Dienst: fremde Webseiten dürfen nicht schreiben, relative Pfade bleiben im Benutzerordner."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, TimeoutError
from unittest.mock import patch
from uuid import uuid4

import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["CADSTUDIO_HOME"] = self.tmp.name
        os.environ["CADSTUDIO_TOKEN"] = "a" * 32
        import sidecar.server as server

        server.TOKEN = ""
        self.server = server
        self.httpd = server.baue_server("127.0.0.1", 0)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.tmp.cleanup()

    def _rufen(self, methode: str, pfad: str, koerper=None, ursprung: str | None = None, token: str | None = None):
        daten = None if koerper is None else json.dumps(koerper).encode("utf-8")
        anfrage = urllib.request.Request(
            "http://127.0.0.1:%d%s" % (self.port, pfad),
            data=daten,
            method=methode,
        )
        anfrage.add_header("Content-Type", "application/json")
        if ursprung:
            anfrage.add_header("Origin", ursprung)
        if token:
            anfrage.add_header("X-CADStudio-Token", token)
        try:
            with urllib.request.urlopen(anfrage) as antwort:
                return antwort.status, json.loads(antwort.read().decode("utf-8"))
        except urllib.error.HTTPError as fehler:
            roh = fehler.read().decode("utf-8")
            try:
                inhalt = json.loads(roh)
            except json.JSONDecodeError:
                inhalt = {"roh": roh}
            return fehler.code, inhalt

    def test_abbruch_braucht_token_und_lokalen_ursprung(self):
        event = threading.Event()
        with self.server.JOBS_LOCK:
            self.server.JOBS["test-cancel"] = {"status": "laeuft"}
            self.server.ABBRUECHE["test-cancel"] = event
        try:
            payload = {"cmd": "cancel", "job": "test-cancel"}
            self.assertEqual(self._rufen("POST", "/api", payload)[0], 403)
            self.assertFalse(event.is_set())
            self.assertEqual(self._rufen("POST", "/api", payload, ursprung="https://evil.example", token="a" * 32)[0], 403)
            self.assertFalse(event.is_set())
            code, result = self._rufen("POST", "/api", payload, ursprung="http://localhost:1420", token="a" * 32)
            self.assertEqual(code, 200)
            self.assertTrue(result["abgebrochen"])
            self.assertTrue(event.is_set())
        finally:
            with self.server.JOBS_LOCK:
                self.server.JOBS.pop("test-cancel", None)
                self.server.ABBRUECHE.pop("test-cancel", None)

    def test_fremde_website_darf_nicht_speichern(self):
        code, _inhalt = self._rufen(
            "POST",
            "/api",
            {"cmd": "save", "path": str(Path(self.tmp.name) / "fremd.json"), "projekt": {"name": "Fremd", "schublade": {}, "boxen": []}},
            ursprung="https://evil.example",
            token="a" * 32,
        )
        self.assertEqual(code, 403)
        self.assertFalse((Path(self.tmp.name) / "fremd.json").exists())

    def test_sitzung_nur_fuer_die_oberflaeche(self):
        code, _inhalt = self._rufen("GET", "/sitzung", ursprung="https://evil.example")
        self.assertEqual(code, 403)
        code, inhalt = self._rufen("GET", "/sitzung", ursprung="http://localhost:1420")
        self.assertEqual(code, 200)
        self.assertEqual(inhalt["token"], "a" * 32)

    def test_ohne_token_kein_schreiben(self):
        code, _inhalt = self._rufen(
            "POST",
            "/api",
            {"cmd": "save", "path": "schublade.cadstudio.json", "projekt": {"name": "Ohne", "schublade": {}, "boxen": []}},
            ursprung="http://localhost:1420",
        )
        self.assertEqual(code, 403)
        self.assertFalse((Path(self.tmp.name) / "projekte" / "schublade.cadstudio.json").exists())

    def test_relativer_pfad_landet_im_benutzerordner(self):
        code, inhalt = self._rufen(
            "POST",
            "/api",
            {"cmd": "save", "path": "kueche.cadstudio.json", "projekt": {"name": "Kueche", "schublade": {}, "boxen": []}},
            ursprung="http://127.0.0.1:1420",
            token="a" * 32,
        )
        self.assertEqual(code, 200, inhalt)
        ziel = Path(inhalt["pfad"])
        self.assertTrue(ziel.is_file())
        self.assertEqual(ziel.parent, (Path(self.tmp.name) / "projekte").resolve())
        self.assertFalse((Path.cwd() / "kueche.cadstudio.json").exists())

    def test_leerer_pfad_nutzt_den_projektnamen(self):
        code, inhalt = self._rufen(
            "POST",
            "/api",
            {"cmd": "save", "path": "", "projekt": {"name": "Neue Schublade", "schublade": {}, "boxen": []}},
            token="a" * 32,
        )
        self.assertEqual(code, 200, inhalt)
        self.assertTrue(Path(inhalt["pfad"]).name.startswith("Neue_Schublade"))
        self.assertEqual(Path(inhalt["pfad"]).parent, (Path(self.tmp.name) / "projekte").resolve())

    def test_webview_diagnose_nur_fuer_authentifizierte_tauri_anfragen(self):
        befehl = {"cmd": "settings_get"}
        webview = "http://tauri.localhost"
        token = "a" * 32
        with patch("builtins.print") as protokoll:
            with patch.dict(os.environ, {"CADSTUDIO_LOG_WEBVIEW_AUTH": "0"}):
                self.assertEqual(self._rufen("POST", "/api", befehl, webview, token)[0], 200)
            with patch.dict(os.environ, {"CADSTUDIO_LOG_WEBVIEW_AUTH": "1"}):
                self.assertEqual(self._rufen("POST", "/api", befehl, webview)[0], 403)
                self.assertEqual(self._rufen("POST", "/api", befehl, "http://localhost:1420", token)[0], 200)
                protokoll.assert_not_called()
                self.assertEqual(self._rufen("POST", "/api", befehl, webview, token)[0], 200)
                protokoll.assert_called_once_with(f"CADSTUDIO_WEBVIEW_AUTH {self.port}", flush=True)

    def _speichern(self, breite, pfad="", identitaet="", folge=0):
        projekt = {
            "format": "cadstudio.projekt", "version": 2, "name": "Parallel",
            "schublade": {}, "boxen": [], "nur_eigene": True,
            "eigene": [{"id": "E1", "formen": [
                {"typ": "rechteck", "x": 0, "y": 0, "b": breite, "t": 10, "loch": False},
            ]}],
        }
        status, antwort = self._rufen("POST", "/api", {
            "cmd": "save", "path": pfad, "projekt": projekt,
            "speicher_id": identitaet, "speicher_folge": folge,
        }, token="a" * 32)
        self.assertEqual(status, 200)
        return antwort

    def test_alter_speicherstand_wird_bei_vertauschter_ausfuehrung_abgelehnt(self):
        pfad = str(Path(self.tmp.name) / "reihenfolge.json")
        identitaet = uuid4().hex
        self.assertTrue(self._speichern(43, pfad, identitaet, 2)["ok"])
        self.assertFalse(self._speichern(41, pfad, identitaet, 1)["ok"])
        self.assertEqual(json.loads(Path(pfad).read_text())["eigene"][0]["formen"][0]["b"], 43)

    def test_parallele_erste_speicherungen_reservieren_verschiedene_pfade(self):
        from sidecar import engine

        schreiben = engine.projekt_speichern
        wartet = threading.Event()
        freigabe = threading.Event()

        def angehalten(projekt, ziel, **optionen):
            if projekt.eigene[0].formen[0]["b"] == 41:
                wartet.set()
                if not freigabe.wait(5):
                    raise TimeoutError("Testfreigabe für erste Speicherung fehlt")
            schreiben(projekt, ziel, **optionen)

        with patch.object(engine, "projekt_speichern", angehalten), ThreadPoolExecutor(2) as pool:
            erste = pool.submit(self._speichern, 41)
            try:
                self.assertTrue(wartet.wait(5))
                zweite = pool.submit(self._speichern, 43)
                try:
                    zweite.result(timeout=0.25)
                except TimeoutError:
                    pass
            finally:
                freigabe.set()
            a, b = erste.result(), zweite.result()

        self.assertTrue(a["ok"])
        self.assertTrue(b["ok"])
        self.assertNotEqual(a["pfad"], b["pfad"])
        for antwort, breite in ((a, 41), (b, 43)):
            gespeichert = json.loads(Path(antwort["pfad"]).read_text())
            self.assertEqual(gespeichert["eigene"][0]["formen"][0]["b"], breite)


if __name__ == "__main__":
    unittest.main()
