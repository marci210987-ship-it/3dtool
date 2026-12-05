# -*- coding: utf-8 -*-
"""Sacklöcher auf Projektebene mit echtem FreeCAD (Fixtures von Codex, Reihenfolge, STL-Import).

Anforderungsänderung 0.9.4-beta.8: Die Endkörperprüfung (beta.5 bis beta.7) ist abgeschaltet; Durchbrüche und Überschneidungen sind
zulässige Bearbeitungen. Die Fälle, die bis beta.7 abgelehnt wurden, prüfen jetzt Maßtreue und gültige Exportgeometrie.
"""

import base64
import math
import os
import struct
import tempfile
import unittest
from pathlib import Path

from sidecar.eigenteil import Eigenteil
from sidecar.layout import Projekt, projekt_laden

FIXTURES = Path(__file__).resolve().parents[1] / "docs" / "qa" / "beta6-nachweise"
MELDUNG = "Das Sackloch würde das Bauteil durchbrechen."


def _freecad():
    from sidecar.detect_freecad import detect

    info = detect(os.environ.get("FREECADCMD") or None, probe=True)
    if not info.get("gefunden"):
        raise unittest.SkipTest("FreeCAD 1.1.x nicht verfügbar.")
    return info["pfad"]


def _export(projekt: Projekt):
    from sidecar.engine import generiere

    with tempfile.TemporaryDirectory() as tmp:
        res = generiere(projekt, Path(tmp), freecad_pfad=_freecad())
        if res.get("ok"):
            res["_volumen"] = float(res["teile"][0]["dateien"][0]["solid"]["volume_mm3"])
    return res


def _text(res) -> str:
    return " ".join(res.get("fehler") or [])


def _teil(formen, h=8.0, **kw):
    t = Eigenteil.from_dict({"id": "t1", "name": "T", "hoehe_mm": h, "boden_mm": 0, "anzahl": 1, "formen": formen, **kw})
    return Projekt(nur_eigene=True, eigene=[t])


def _platte(b=40.0, t=30.0, h=8.0):
    return {"typ": "rechteck", "x": 0, "y": 0, "b": b, "t": t, "loch": False, "h_mm": h}


def _sack(x=20.0, y=15.0, r=1.25, z=3.0, h=9.0, **kw):
    d = {"typ": "kreis", "x": x, "y": y, "r": r, "z_mm": z, "h_mm": h, "loch": True, "sackloch": True}
    d.update(kw)
    return d


class CodexFixtures(unittest.TestCase):
    """B6-01 bis B6-03: die Projekte der unabhängigen QA behalten ihre fachliche Erwartung."""

    def test_intakter_boden_nach_senkung_und_planschnitt_in_beiden_reihenfolgen(self):
        volumen = {}
        for name in ("senkung-nachher", "senkung-vorher", "planschnitt-nachher", "planschnitt-vorher"):
            res = _export(projekt_laden(FIXTURES / (name + ".cadstudio.json")))
            self.assertTrue(res["ok"], "%s: %s" % (name, _text(res)))
            volumen[name] = res["_volumen"]
        self.assertAlmostEqual(volumen["senkung-nachher"], volumen["senkung-vorher"], delta=1e-6)
        self.assertAlmostEqual(volumen["planschnitt-nachher"], volumen["planschnitt-vorher"], delta=1e-6)
        self.assertAlmostEqual(volumen["senkung-nachher"], 3530.1309794, delta=1e-4)
        self.assertAlmostEqual(volumen["planschnitt-nachher"], 2962.3008882, delta=1e-4)

    def test_steile_eintrittsflaeche(self):
        res = _export(projekt_laden(FIXTURES / "steiler-keil-sackloch.cadstudio.json"))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 2774.8672588, delta=1e-4)

    def test_gegenbohrung_von_unten_ist_exportierbar_und_massgetreu(self):
        res = _export(projekt_laden(FIXTURES / "untere-gegenbohrung-durchbruch.cadstudio.json"))
        self.assertTrue(res["ok"], _text(res))
        # Sollvolumen der unabhängigen FreeCAD-Messung des STEP-Körpers durch Codex (docs/qa/beta6-nachweise/export-proben.json)
        self.assertAlmostEqual(res["_volumen"], 3475.5929309, delta=1e-4)

    def test_boden_durchbruch_fixture_beta7_ist_exportierbar(self):
        pfad = Path(__file__).resolve().parents[1] / "docs" / "qa" / "beta7-unabhaengig" / "sackloch-boden-durchbruch.cadstudio.json"
        res = _export(projekt_laden(pfad))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 3147.2179588, delta=1e-4)  # unabhängige STEP-Messung (B7-01)


class Reihenfolge(unittest.TestCase):
    """Geometrisch gleichwertige Endkörper werden unabhängig von der Reihenfolge gleich bewertet."""

    def _beide(self, nachbearbeitung):
        vor = _export(_teil([_platte(), nachbearbeitung, _sack()]))
        nach = _export(_teil([_platte(), _sack(), nachbearbeitung]))
        return vor, nach

    def test_senkungen_und_planschnitte_gleich(self):
        faelle = (
            {"typ": "kreis", "x": 20, "y": 15, "r": 2.5, "z_mm": 7.0, "h_mm": 2.0, "loch": True},
            {"typ": "kreis", "x": 21.2, "y": 14.6, "r": 2.2, "z_mm": 6.5, "h_mm": 3.0, "loch": True},
            {"typ": "rechteck", "x": -2, "y": -2, "b": 44, "t": 34, "z_mm": 6.5, "h_mm": 2.0, "loch": True},
            {"typ": "rechteck", "x": 15.5, "y": 13, "b": 9, "t": 4, "z_mm": 6.5, "h_mm": 1.5, "loch": True},
        )
        for op in faelle:
            vor, nach = self._beide(op)
            self.assertTrue(vor["ok"] and nach["ok"], "%s / %s" % (_text(vor), _text(nach)))
            self.assertAlmostEqual(vor["_volumen"], nach["_volumen"], delta=1e-6)

    def test_ueberschneidungen_in_beiden_reihenfolgen_gleich_exportierbar(self):
        faelle = (
            {"typ": "rechteck", "x": 20.5, "y": 13, "b": 4, "t": 4, "z_mm": 0, "h_mm": 4.0, "loch": True},
            {"typ": "kreis", "x": 20, "y": 15, "r": 3.2, "z_mm": 0, "h_mm": 3.5, "loch": True},
            {"typ": "rechteck", "x": 20.4, "y": 13.5, "b": 3, "t": 3, "z_mm": 3.5, "h_mm": 2.0, "loch": True},
        )
        for op in faelle:
            vor, nach = self._beide(op)
            self.assertTrue(vor["ok"] and nach["ok"], "%s / %s" % (_text(vor), _text(nach)))
            self.assertAlmostEqual(vor["_volumen"], nach["_volumen"], delta=1e-6)
            self.assertTrue(vor["_volumen"] < 40 * 30 * 8 - 0.0)

    def test_senkung_ohne_loch_bleibt_exakt(self):
        res = _export(_teil([_platte(), _sack()]))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 40 * 30 * 8 - math.pi * 1.25 ** 2 * 5.0, delta=1e-6)


def _stl_box_b64(w, d, h):
    pts = [(0, 0, 0), (w, 0, 0), (w, d, 0), (0, d, 0), (0, 0, h), (w, 0, h), (w, d, h), (0, d, h)]
    faces = [(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7)]
    tris = b"".join(struct.pack("<3f3f3f3fH", 0.0, 0.0, 1.0, *pts[a], *pts[b], *pts[c], 0) for a, b, c in faces)
    return base64.b64encode(b"test_stl" + b"\x00" * 72 + struct.pack("<I", len(faces)) + tris).decode("ascii")


class ImportierterKoerper(unittest.TestCase):
    """B6-03: Der Körper kommt aus einem STL-Netz; Gegenbohrungen werden unabhängig von ihrer Herkunft erkannt."""

    def _projekt(self, formen):
        t = {
            "id": "E1", "name": "STLTeil", "hoehe_mm": 10, "boden_mm": 0,
            "mesh_stl": {"stl_b64": _stl_box_b64(30.0, 30.0, 10.0), "dateiname": "box.stl", "bbox_mm": [0, 0, 0, 30, 30, 10], "dreiecke": 12},
            # STL-Teile brauchen mindestens eine hinzufügende Form: kleiner Quader auf der Ecke, abseits der Bohrung
            "formen": [{"typ": "rechteck", "x": 0.0, "y": 0.0, "b": 2.0, "t": 2.0, "z_mm": 10.0, "h_mm": 2.0, "loch": False}] + formen,
        }
        return Projekt.from_dict({"format": "cadstudio.projekt", "version": 2, "name": "STL", "nur_eigene": True, "eigene": [t]})

    def test_sackloch_in_importiertem_koerper(self):
        gut = _export(self._projekt([_sack(x=15, y=15, z=4.0, h=7.0)]))
        self.assertTrue(gut["ok"], _text(gut))
        self.assertAlmostEqual(gut["_volumen"], 9000 + 8.0 - math.pi * 1.25 ** 2 * 6.0, delta=0.5)

    def test_durchgang_nach_unten_ist_exportierbar(self):
        for h in (10.5, 12.0):  # Boden genau auf der Unterseite bzw. Werkzeug länger als das Material
            res = _export(self._projekt([_sack(x=15, y=15, z=0.0, h=h)]))
            self.assertTrue(res["ok"], "h=%s: %s" % (h, _text(res)))
            self.assertAlmostEqual(res["_volumen"], 9000 + 8.0 - math.pi * 1.25 ** 2 * 10.0, delta=0.5)

    def test_gegenbohrung_von_unten_im_importierten_koerper(self):
        gegen = {"typ": "kreis", "x": 15, "y": 15, "r": 3.0, "z_mm": 0.0, "h_mm": 5.0, "loch": True}
        res = _export(self._projekt([gegen, _sack(x=15, y=15, z=4.0, h=7.0)]))
        self.assertTrue(res["ok"], _text(res))
        flach = dict(gegen, h_mm=3.5)  # endet unter dem Boden: kein Durchbruch
        ok = _export(self._projekt([flach, _sack(x=15, y=15, z=4.0, h=7.0)]))
        self.assertTrue(ok["ok"], _text(ok))
        # Sollvolumina (STL-Körper 30 × 30 × 10 mm plus Eckquader 8 mm³): Gegenbohrung Ø 6 z 0 bis 5 und Sackloch Ø 2,5 z 4 bis 10;
        # im Überschneidungsbereich (z 4 bis 5, Ø 2,5) wird das Material nur einmal entfernt. Netz: Toleranz 0,6 mm³.
        gegen_v, loch_v = math.pi * 3.0 ** 2 * 5.0, math.pi * 1.25 ** 2 * 6.0
        self.assertAlmostEqual(res["_volumen"], 9008.0 - gegen_v - loch_v + math.pi * 1.25 ** 2 * 1.0, delta=0.6)
        self.assertAlmostEqual(ok["_volumen"], 9008.0 - math.pi * 3.0 ** 2 * 3.5 - loch_v, delta=0.6)


class OptionaleEndpruefung(unittest.TestCase):
    """Der Prüfcode der beta.5 bis beta.7 bleibt erhalten: Mit CADSTUDIO_SACK_ENDPRUEFUNG=1 ist er wieder aktiv (Standard: aus)."""

    def _tasche_unter_loch(self):
        return _teil([_platte(), {"typ": "rechteck", "x": 20.5, "y": 13, "b": 4, "t": 4, "z_mm": 0, "h_mm": 4.0, "loch": True}, _sack()])

    def test_standard_aus_und_optional_wieder_aktivierbar(self):
        os.environ.pop("CADSTUDIO_SACK_ENDPRUEFUNG", None)
        aus = _export(self._tasche_unter_loch())
        self.assertTrue(aus["ok"], _text(aus))
        os.environ["CADSTUDIO_SACK_ENDPRUEFUNG"] = "1"
        try:
            an = _export(self._tasche_unter_loch())
        finally:
            os.environ.pop("CADSTUDIO_SACK_ENDPRUEFUNG", None)
        self.assertFalse(an["ok"])
        self.assertIn(MELDUNG, _text(an))

    def test_unvollstaendiges_sackloch_bleibt_auch_ohne_endpruefung_abgelehnt(self):
        os.environ.pop("CADSTUDIO_SACK_ENDPRUEFUNG", None)
        loch = {k: v for k, v in _sack().items() if k not in ("h_mm", "z_mm")}
        res = _export(_teil([_platte(), loch]))
        self.assertFalse(res["ok"])
        self.assertIn("Sackloch ist unvollständig", _text(res))


if __name__ == "__main__":
    unittest.main()
