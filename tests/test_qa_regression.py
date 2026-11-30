# -*- coding: utf-8 -*-
"""Regressionstests zu QA-001 (ungültige Maße) und QA-002 (Ausschnitt ohne Materialkontakt).

Teil A prüft die Validierung im Backend ohne FreeCAD. Teil B prüft die tatsächliche FreeCAD-Geometrie
(`FREECADCMD` nötig, sonst übersprungen).
"""

from __future__ import annotations

import math
import os
import tempfile
import unittest
from pathlib import Path

from sidecar.eigenteil import Eigenteil, eigenteil_pruefen
from sidecar.layout import Projekt


def teil(formen, hoehe=12, **kw):
    return Eigenteil(id="E1", name="Teil", hoehe_mm=hoehe, formen=formen, **kw)


def platte(b=40, t=30, h=12, **kw):
    return {"typ": "rechteck", "x": 0, "y": 0, "b": b, "t": t, "h_mm": h, "z_mm": 0, "loch": False, **kw}


def loch_quader(x, y, b=6, t=6, **kw):
    return {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t, "loch": True, **kw}


class MassValidierungBackend(unittest.TestCase):
    """QA-001: Das Backend lehnt ungültige Maße ab, statt sie zu ersetzen."""

    def fehler(self, t):
        return " | ".join(eigenteil_pruefen(t))

    def test_gueltiges_teil_bleibt_gueltig(self):
        self.assertEqual(eigenteil_pruefen(teil([platte()])), [])

    def test_negative_null_und_unsinnige_rechteckmasse(self):
        for feld in ("b", "t"):
            for schlecht in (-5, 0, 0.01, float("nan"), float("inf"), "abc", None, ""):
                form = platte(**{feld: schlecht})
                self.assertNotEqual(eigenteil_pruefen(teil([form])), [], "%s=%r" % (feld, schlecht))

    def test_runde_formen_mit_ungueltigem_radius(self):
        beispiele = [
            {"typ": "kreis", "x": 10, "y": 10, "r": r, "h_mm": 5, "loch": False} for r in (-3, 0, 0.01, float("nan"))
        ] + [
            {"typ": "kugel", "x": 10, "y": 10, "r": r, "loch": False} for r in (-3, 0, float("inf"))
        ] + [
            {"typ": "kegel", "x": 10, "y": 10, "r": r, "r2": 0, "h_mm": 5, "loch": False} for r in (-3, 0)
        ] + [
            {"typ": "ellipse", "x": 10, "y": 10, "rx": rx, "ry": 5, "h_mm": 5, "loch": False} for rx in (-3, 0)
        ]
        for form in beispiele:
            self.assertNotEqual(eigenteil_pruefen(teil([form])), [], form)

    def test_hoehe_boden_kanten_und_radius(self):
        for h in (-1, 0, 0.04, 99999):
            self.assertNotEqual(eigenteil_pruefen(teil([platte()], hoehe=h)), [], "Höhe %r" % h)
        self.assertIn("Boden", self.fehler(teil([platte()], boden_mm=-1)))
        self.assertIn("negativ", self.fehler(teil([platte()], kante_oben_art="rund", kante_oben_mm=-2)))
        self.assertIn("negativ", self.fehler(teil([platte()], kante_unten_mm=-1)))
        self.assertIn("Eckenradius", self.fehler(teil([platte(radius=-2)])))
        self.assertIn("Eckenradius", self.fehler(teil([platte(radius=50)])))
        self.assertIn("Anzahl", self.fehler(teil([platte()], anzahl=0)))

    def test_extreme_werte(self):
        self.assertNotEqual(eigenteil_pruefen(teil([platte(b=1e9)])), [])
        self.assertNotEqual(eigenteil_pruefen(teil([platte(b=1e-9)])), [])
        self.assertEqual(eigenteil_pruefen(teil([platte(b=0.05, t=0.05, h=0.05)], hoehe=0.05)), [])

    def test_geometrische_grenze_ist_keine_druckgrenze(self):
        from sidecar.eigenteil import DRUCK_MIN_MM, MIN_MASS_MM, kleine_details_hinweise

        self.assertLess(MIN_MASS_MM, DRUCK_MIN_MM)
        # 0,1 mm Detail: konstruierbar (kein Fehler), aber mit Druckhinweis
        detail = teil([platte(), {"typ": "rechteck", "x": 5, "y": 5, "b": 0.1, "t": 5, "h_mm": 0.1, "z_mm": 12, "loch": False}])
        self.assertEqual(eigenteil_pruefen(detail), [])
        hinweise = kleine_details_hinweise(detail.formen)
        self.assertEqual(len(hinweise), 1)
        self.assertIn("Form 2", hinweise[0])
        self.assertEqual(kleine_details_hinweise([platte()]), [])
        # unter der geometrischen Grenze bleibt es ein Fehler
        self.assertNotEqual(eigenteil_pruefen(teil([platte(b=0.04)])), [])

    def test_stl_skalierung(self):
        import base64

        stl = base64.b64encode(b"x" * 100).decode()
        for skala in ([-1, 1, 1], [0, 1, 1], [1, 1, -2]):
            t = teil([], mesh_stl={"stl_b64": stl, "bbox_mm": [0, 0, 0, 10, 10, 10], "skala": skala})
            self.assertNotEqual(eigenteil_pruefen(t), [], skala)

    def test_negative_positionen_und_winkel_bleiben_erlaubt(self):
        form = platte(x=-20, y=-15, winkel=-30)
        self.assertEqual(eigenteil_pruefen(teil([form])), [])
        loch = {"typ": "kreis", "x": -5, "y": -5, "r": 2, "loch": True}
        self.assertEqual(eigenteil_pruefen(teil([platte(x=-20, y=-15), loch])), [])
        self.assertEqual(eigenteil_pruefen(teil([platte()], x_mm=-10, y_mm=-20, drehung=-45)), [])


def _freecad():
    from sidecar.detect_freecad import detect

    info = detect(os.environ.get("FREECADCMD") or None, probe=True)
    if not info.get("gefunden"):
        raise unittest.SkipTest("FreeCAD 1.1.x nicht verfügbar.")
    return info["pfad"]


def _export(t: Eigenteil):
    from sidecar.engine import generiere

    pfad = _freecad()
    with tempfile.TemporaryDirectory() as tmp:
        res = generiere(Projekt(nur_eigene=True, eigene=[t]), Path(tmp), freecad_pfad=pfad)
        if res.get("ok"):
            # Dateien nur innerhalb des Temp-Ordners gültig: Volumen sofort sichern
            res["_volumen"] = float(res["teile"][0]["dateien"][0]["solid"]["volume_mm3"])
    return res


def _text(res) -> str:
    return " ".join(res.get("fehler") or [])


class AusschnittOhneKontaktFreeCAD(unittest.TestCase):
    """QA-002: Ausschnitte ohne tatsächlichen Materialabtrag sind Fehler und werden nie übersprungen."""

    MELDUNG = "berührt den Körper nicht"

    def modi(self):
        return ("", "chronologisch")

    def test_gueltiger_ausschnitt_entfernt_genau_sein_volumen(self):
        for modus in self.modi():
            res = _export(teil([platte(), loch_quader(10, 10)], auswertung_modus=modus))
            self.assertTrue(res["ok"], _text(res))
            self.assertAlmostEqual(res["_volumen"], 40 * 30 * 12 - 6 * 6 * 12, delta=0.05)

    def test_ausschnitt_ausserhalb_wird_gemeldet_und_blockiert_export(self):
        for modus in self.modi():
            res = _export(teil([platte(), loch_quader(58, 48)], auswertung_modus=modus))
            self.assertFalse(res["ok"], modus)
            self.assertIn(self.MELDUNG, _text(res))
            self.assertIn("Form 2", _text(res))
            # Die verständliche Ursache steht an erster Stelle, nicht die allgemeine Sammelmeldung
            self.assertIn(self.MELDUNG, res["fehler"][0])

    def test_nur_tangentialer_kontakt_zaehlt_nicht(self):
        # Quader rechts bündig an der Seitenfläche (x = 40): berührt nur, trägt kein Material ab
        for modus in self.modi():
            res = _export(teil([platte(), loch_quader(40, 10)], auswertung_modus=modus))
            self.assertFalse(res["ok"], modus)
            self.assertIn(self.MELDUNG, _text(res))

    def test_ausschnitt_ueber_dem_koerper(self):
        # Der Ausschnitt beginnt oberhalb der Oberkante (z = 12)
        for modus in self.modi():
            res = _export(teil([platte(), loch_quader(10, 10, z_mm=12, h_mm=5)], auswertung_modus=modus))
            self.assertFalse(res["ok"], modus)
            self.assertIn(self.MELDUNG, _text(res))

    def test_winziger_aber_echter_abtrag_ist_gueltig(self):
        for modus in self.modi():
            res = _export(teil([platte(), loch_quader(10, 10, b=0.5, t=0.5, z_mm=11.8, h_mm=1)], auswertung_modus=modus))
            self.assertTrue(res["ok"], _text(res))
            self.assertAlmostEqual(res["_volumen"], 40 * 30 * 12 - 0.5 * 0.5 * 0.2, delta=0.01)

    def test_entfernt_den_ganzen_koerper(self):
        for modus in self.modi():
            res = _export(teil([platte(), loch_quader(-5, -5, b=60, t=50)], auswertung_modus=modus))
            self.assertFalse(res["ok"], modus)
            self.assertIn("gesamten Körper", _text(res))

    def test_bohrung_und_gravur_ohne_kontakt(self):
        bohrung = {"typ": "kreis", "x": 80, "y": 80, "r": 3, "loch": True}
        for modus in self.modi():
            res = _export(teil([platte(), bohrung], auswertung_modus=modus))
            self.assertFalse(res["ok"], modus)
            self.assertIn(self.MELDUNG, _text(res))
            self.assertIn("Form 2 (Kreis)", _text(res))
        text = {"typ": "text", "x": 200, "y": 200, "text": "AB", "schrift_mm": 5, "z_mm": 11.4, "h_mm": 1.6, "loch": True}
        res = _export(teil([platte(), text]))
        self.assertFalse(res["ok"])
        self.assertIn("Gravur", _text(res))

    def test_tasche_nicht_durchgehend_und_durchgehend(self):
        tasche = loch_quader(10, 10, z_mm=8, h_mm=4)
        res = _export(teil([platte(), tasche]))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 40 * 30 * 12 - 36 * 4, delta=0.05)
        durch = {"typ": "kreis", "x": 20, "y": 15, "r": 4, "loch": True}
        res = _export(teil([platte(), durch]))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 40 * 30 * 12 - math.pi * 16 * 12, delta=0.5)

    def test_mehrere_operationen_nur_die_wirkungslose_wird_benannt(self):
        formen = [platte(), loch_quader(5, 5), loch_quader(90, 90), loch_quader(25, 18)]
        res = _export(teil(formen, auswertung_modus="chronologisch"))
        self.assertFalse(res["ok"])
        self.assertIn("Form 3", _text(res))
        self.assertNotIn("Form 2 (", _text(res))
        self.assertNotIn("Form 4 (", _text(res))

    def test_deaktivierte_wirkungslose_operation_blockiert_nicht(self):
        formen = [platte(), loch_quader(58, 48, aktiv=False)]
        res = _export(teil(formen))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 40 * 30 * 12, delta=0.05)

    def test_geneigter_koerper_und_ausschnitt_ohne_kontakt(self):
        dreh3d = {"schritte": [{"art": "euler", "x": 20, "y": 0, "z": 0, "drehpunkt": "mitte"}]}
        ok = teil([platte(), loch_quader(10, 10, z_mm=6, h_mm=10)], dreh3d=dreh3d)
        res = _export(ok)
        self.assertTrue(res["ok"], _text(res))
        daneben = teil([platte(), loch_quader(70, 10, z_mm=6, h_mm=10)], dreh3d=dreh3d)
        res = _export(daneben)
        self.assertFalse(res["ok"])
        self.assertIn(self.MELDUNG, _text(res))

    def test_seitenausschnitt_ohne_kontakt(self):
        gut = {"id": "s1", "seite": "vorne", "art": "rund", "pos_mm": 20, "z_mm": 6, "d_mm": 4, "tiefe_mm": 5}
        res = _export(teil([platte()], seitenloecher=[gut]))
        self.assertTrue(res["ok"], _text(res))
        self.assertLess(res["_volumen"], 40 * 30 * 12 - 1)
        daneben = dict(gut, pos_mm=20, z_mm=6, tiefe_mm=0.0)
        daneben["id"] = "s2"
        daneben["pos_mm"] = 20
        daneben["z_mm"] = 6
        daneben["d_mm"] = 4
        # Tiefe 0 = durchgehend; ein Loch außerhalb der Wand-Fläche trifft nichts
        weg = dict(gut, id="s3", z_mm=60)
        res = _export(teil([platte()], seitenloecher=[weg]))
        self.assertFalse(res["ok"])

    def test_boolesche_gruppe_abziehen_ohne_kontakt(self):
        basis = platte()
        gruppe = [
            {"typ": "rechteck", "fid": "g1", "x": 80, "y": 80, "b": 10, "t": 10, "h_mm": 10, "z_mm": 0, "loch": False,
             "bool_gruppe": "grp", "bool_op": "abziehen", "operation": "vereinigen"},
        ]
        res = _export(teil([basis] + gruppe, auswertung_modus="chronologisch"))
        self.assertFalse(res["ok"])
        self.assertIn(self.MELDUNG, _text(res))
        gruppe[0]["x"] = 10
        gruppe[0]["y"] = 10
        res = _export(teil([basis] + gruppe, auswertung_modus="chronologisch"))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 40 * 30 * 12 - 100 * 10, delta=0.05)

    def test_vorschau_meldet_denselben_fehler(self):
        from sidecar.engine import vorschau_bauen

        pfad = _freecad()
        t = teil([platte(), loch_quader(58, 48)])
        res = vorschau_bauen(Projekt(nur_eigene=True, eigene=[t]).to_dict(), [t.id], pfad)
        self.assertFalse(res["ok"])
        self.assertIn("Form 2", " ".join(res.get("fehler") or []))


if __name__ == "__main__":
    unittest.main()
