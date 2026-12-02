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


class KleinerAbtragFreeCAD(unittest.TestCase):
    """QA-FINAL-004: Die Abtragsprüfung darf kleine gültige Ausschnitte nicht wegen des großen Körpers ablehnen."""

    MELDUNG = "berührt den Körper nicht"

    def modi(self):
        return ("", "chronologisch")

    def test_original_reproduktion_0_05_wuerfel_in_100x100x10(self):
        for modus in self.modi():
            formen = [platte(b=100, t=100, h=10), loch_quader(20, 20, b=0.05, t=0.05, z_mm=9.95, h_mm=0.05)]
            res = _export(teil(formen, hoehe=10, auswertung_modus=modus))
            self.assertTrue(res["ok"], _text(res))
            self.assertAlmostEqual(res["_volumen"], 100000 - 0.000125, places=5, msg=modus)

    def test_groessenverhaeltnisse(self):
        # (Körper b, t, h) und Würfelkante des Ausschnitts, jeweils an der Oberkante
        for b, t, h, k in ((20, 20, 5, 0.05), (250, 250, 20, 0.05), (250, 250, 20, 0.1), (60, 40, 12, 0.5)):
            formen = [platte(b=b, t=t, h=h), loch_quader(b / 3, t / 3, b=k, t=k, z_mm=h - k, h_mm=k)]
            res = _export(teil(formen, hoehe=h))
            self.assertTrue(res["ok"], "%sx%sx%s k=%s: %s" % (b, t, h, k, _text(res)))
            self.assertAlmostEqual(res["_volumen"], b * t * h - k ** 3, places=4)

    def test_tangential_bleibt_ein_fehler_auch_bei_kleinen_werkzeugen(self):
        # 0,05-mm-Würfel liegt genau auf der Oberkante (z = 10): reine Flächenberührung
        formen = [platte(b=100, t=100, h=10), loch_quader(20, 20, b=0.05, t=0.05, z_mm=10, h_mm=0.05)]
        res = _export(teil(formen, hoehe=10))
        self.assertFalse(res["ok"])
        self.assertIn(self.MELDUNG, res["fehler"][0])
        # seitlich bündig an der Kante x = 100
        formen = [platte(b=100, t=100, h=10), loch_quader(100, 20, b=0.05, t=0.05, z_mm=2, h_mm=0.05)]
        self.assertFalse(_export(teil(formen, hoehe=10))["ok"])

    def test_kontaktlos_und_ganzer_koerper_bleiben_fehler(self):
        formen = [platte(b=100, t=100, h=10), loch_quader(200, 200, b=0.05, t=0.05, z_mm=2, h_mm=0.05)]
        res = _export(teil(formen, hoehe=10))
        self.assertFalse(res["ok"])
        self.assertIn(self.MELDUNG, res["fehler"][0])
        res = _export(teil([platte(b=10, t=10, h=5), loch_quader(-1, -1, b=12, t=12, z_mm=0, h_mm=8)], hoehe=5))
        self.assertFalse(res["ok"])
        self.assertIn("gesamten Körper", res["fehler"][0])

    def test_mehrere_aufeinanderfolgende_kleine_schnitte(self):
        k = 0.05
        formen = [platte(b=200, t=200, h=10)] + [
            loch_quader(20 + 30 * i, 20, b=k, t=k, z_mm=10 - k, h_mm=k) for i in range(3)
        ]
        for modus in self.modi():
            res = _export(teil(formen, hoehe=10, auswertung_modus=modus))
            self.assertTrue(res["ok"], _text(res))
            self.assertAlmostEqual(res["_volumen"], 200 * 200 * 10 - 3 * k ** 3, places=5)
        # der zweite von drei Schnitten liegt daneben: genau diese Form wird genannt
        formen[2] = loch_quader(500, 500, b=k, t=k, z_mm=10 - k, h_mm=k)
        res = _export(teil(formen, hoehe=10, auswertung_modus="chronologisch"))
        self.assertFalse(res["ok"])
        self.assertIn("Form 3", res["fehler"][0])

    def test_gedrehter_koerper(self):
        dreh3d = {"schritte": [{"art": "euler", "x": 20, "y": 0, "z": 30, "drehpunkt": "mitte"}]}
        formen = [platte(b=100, t=100, h=10), loch_quader(40, 40, b=0.05, t=0.05, z_mm=9.95, h_mm=0.05)]
        res = _export(teil(formen, hoehe=10, dreh3d=dreh3d))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 100000 - 0.000125, places=5)
        daneben = [platte(b=100, t=100, h=10), loch_quader(400, 40, b=0.05, t=0.05, z_mm=9.95, h_mm=0.05)]
        self.assertFalse(_export(teil(daneben, hoehe=10, dreh3d=dreh3d))["ok"])

    def test_verschachtelte_gruppe(self):
        gruppe = {"typ": "rechteck", "fid": "g1", "x": 30, "y": 30, "b": 0.05, "t": 0.05, "h_mm": 0.05, "z_mm": 9.95,
                  "loch": False, "bool_gruppe": "grp", "bool_op": "abziehen", "operation": "vereinigen"}
        res = _export(teil([platte(b=100, t=100, h=10), gruppe], hoehe=10, auswertung_modus="chronologisch"))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 100000 - 0.000125, places=5)
        gruppe["x"] = 150
        res = _export(teil([platte(b=100, t=100, h=10), gruppe], hoehe=10, auswertung_modus="chronologisch"))
        self.assertFalse(res["ok"])
        self.assertIn(self.MELDUNG, res["fehler"][0])

    def _feature(self, operation, x, y, kante, tiefe, z_oben=10.0):
        return {
            "id": "f1", "name": "Fläche", "operation": operation, "tiefe_mm": tiefe,
            "ebene": {"ursprung": [x, y, z_oben], "normal": [0, 0, 1], "u": [1, 0, 0], "v": [0, 1, 0]},
            "kontur": {"typ": "rechteck", "x": 0, "y": 0, "b": kante, "t": kante},
        }

    def test_flaechenausschnitt_klein(self):
        f = self._feature("ausschneiden", 40, 40, 0.05, 0.05)
        res = _export(teil([platte(b=100, t=100, h=10)], hoehe=10, flaechen_features=[f]))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 100000 - 0.000125, places=5)
        daneben = self._feature("ausschneiden", 400, 40, 0.05, 0.05)
        res = _export(teil([platte(b=100, t=100, h=10)], hoehe=10, flaechen_features=[daneben]))
        self.assertFalse(res["ok"])
        self.assertIn("trifft den Körper nicht", _text(res))

    def test_flaechenaufbau_klein(self):
        f = self._feature("hinzufuegen", 40, 40, 0.05, 0.05)
        res = _export(teil([platte(b=100, t=100, h=10)], hoehe=10, flaechen_features=[f]))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 100000 + 0.000125, places=5)

    def test_seitenausschnitt_klein(self):
        gut = {"id": "s1", "seite": "vorne", "art": "rechteck", "pos_mm": 50, "z_mm": 5, "b_mm": 0.05, "h_mm": 0.05, "tiefe_mm": 0.05}
        res = _export(teil([platte(b=100, t=100, h=10)], hoehe=10, seitenloecher=[gut]))
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 100000 - 0.000125, places=5)


class DurchmesserRadiusKette(unittest.TestCase):
    """QA-FINAL-001 im Backend: Ein gültiger Durchmesser von 0,05 mm (Radius 0,025 mm) bleibt erhalten."""

    def test_runde_formen_mit_durchmesser_0_05(self):
        formen = [
            {"typ": "kreis", "x": 5, "y": 5, "r": 0.025, "h_mm": 5, "loch": False},
            {"typ": "kugel", "x": 5, "y": 5, "r": 0.025, "loch": False},
            {"typ": "kegel", "x": 5, "y": 5, "r": 0.025, "r2": 0, "h_mm": 5, "loch": False},
            {"typ": "kegel", "x": 5, "y": 5, "r": 0.025, "r2": 0.025, "h_mm": 5, "loch": False},
            {"typ": "ellipse", "x": 5, "y": 5, "rx": 0.025, "ry": 0.025, "h_mm": 5, "loch": False},
        ]
        for form in formen:
            self.assertEqual(eigenteil_pruefen(teil([form], hoehe=5)), [], form)

    def test_grenzwerte_durchmesser(self):
        for d, gueltig in ((0.049, False), (0.05, True), (0.051, True), (0.1, True), (0.4, True), (60, True)):
            form = {"typ": "kreis", "x": 40, "y": 40, "r": d / 2, "h_mm": 5, "loch": False}
            self.assertEqual(eigenteil_pruefen(teil([form], hoehe=5)) == [], gueltig, "Ø %s" % d)

    def test_grenzwerte_rechteck_meldung_ohne_rundungsfehler(self):
        for b, gueltig in ((0.049, False), (0.05, True), (0.051, True), (0.1, True), (0.4, True)):
            fehler = eigenteil_pruefen(teil([platte(b=b, t=2, h=2)], hoehe=2))
            self.assertEqual(fehler == [], gueltig, "b=%s %s" % (b, fehler))
            if not gueltig:
                self.assertIn("0,05 mm", " ".join(fehler))
                self.assertNotIn("0.1", " ".join(fehler))

    def test_flaechenkontur_meldung(self):
        from sidecar.flaeche import features_pruefen

        def f(b):
            return [{"operation": "ausschneiden", "tiefe_mm": 1, "ebene": {"ursprung": [0, 0, 0], "normal": [0, 0, 1], "u": [1, 0, 0], "v": [0, 1, 0]},
                     "kontur": {"typ": "rechteck", "x": 0, "y": 0, "b": b, "t": 2}}]

        schlecht = " ".join(features_pruefen(f(0.049), "Teil"))
        self.assertIn("0,05 mm", schlecht)
        self.assertEqual([x for x in features_pruefen(f(0.05), "Teil") if "mindestens" in x or "kürzer" in x], [])

    def test_kegel_oberer_durchmesser_b2_01(self):
        """B2-01: oben Ø 0 (Spitze) und Ø >= 0,05 gültig, 0 < Ø < 0,05 ungültig, auch bei größerem unterem Ø."""
        for oben, gueltig in ((0.0, True), (0.049, False), (0.05, True), (0.051, True), (1.0, True)):
            for unten in (6.0, 0.4):
                form = {"typ": "kegel", "x": 5, "y": 5, "r": unten / 2, "r2": oben / 2, "h_mm": 5, "loch": False}
                fehler = eigenteil_pruefen(teil([form], hoehe=5))
                self.assertEqual(fehler == [], gueltig, "unten %s oben %s: %s" % (unten, oben, fehler))
                if not gueltig:
                    self.assertIn("0 (Spitze) oder mindestens 0,05 mm", " ".join(fehler))
        # unten Ø 0 (Spitze unten) und oben Ø 0,049: ebenfalls ungültig
        form = {"typ": "kegel", "x": 5, "y": 5, "r": 0, "r2": 0.0245, "h_mm": 5, "loch": False}
        self.assertNotEqual(eigenteil_pruefen(teil([form], hoehe=5)), [])

    def test_kleines_vieleck_ist_gueltig(self):
        dreieck = {"typ": "polygon", "punkte": [[0, 0], [0.1, 0], [0, 0.1]], "h_mm": 2, "loch": False}
        self.assertEqual(eigenteil_pruefen(teil([dreieck], hoehe=2)), [])
        gerade = {"typ": "polygon", "punkte": [[0, 0], [1, 0], [2, 0]], "h_mm": 2, "loch": False}
        self.assertNotEqual(eigenteil_pruefen(teil([gerade], hoehe=2)), [])


class BestandsprojekteB3(unittest.TestCase):
    """B3-03: In früheren Betas gespeicherte, geometrisch gültige Projekte bleiben ladbar, bearbeitbar, speicherbar und exportierbar."""

    FIXTURE = Path(__file__).resolve().parents[1] / "docs" / "qa" / "beta3-fixtures" / "Kegelstumpf-Alt.cadstudio.json"

    def kegel(self, r, r2):
        return {"typ": "kegel", "x": 10, "y": 10, "r": r, "r2": r2, "h_mm": 10, "loch": False}

    def laden(self, formen):
        return Projekt.from_dict(Projekt(nur_eigene=True, eigene=[teil(formen, hoehe=10)]).to_dict()).eigene[0]

    def test_beta2_kegelstumpf_aus_datei_ist_gueltig_und_behaelt_die_geometrie(self):
        from sidecar.layout import projekt_laden

        geladen = projekt_laden(self.FIXTURE).eigene[0]
        self.assertEqual(eigenteil_pruefen(geladen), [])
        self.assertEqual(geladen.formen[0]["r2"], 0.0125)  # keine automatische Vergrößerung
        self.assertEqual(geladen.formen[0]["r"], 3)

    def test_beta2_kegelstumpf_wird_exportiert_mit_unveraenderter_geometrie(self):
        import math

        from sidecar.layout import projekt_laden

        projekt = projekt_laden(self.FIXTURE)
        with tempfile.TemporaryDirectory() as tmp:
            from sidecar.engine import generiere

            res = generiere(projekt, Path(tmp), freecad_pfad=_freecad())
            self.assertTrue(res["ok"], " ".join(res.get("fehler") or []))
            volumen = res["teile"][0]["dateien"][0]["solid"]["volume_mm3"]
        r, r2, h = 3.0, 0.0125, 10.0
        self.assertAlmostEqual(volumen, math.pi * h / 3 * (r * r + r * r2 + r2 * r2), delta=1e-6 * volumen)

    def test_historisch_zulaessige_kegelmasse_bleiben_gueltig(self):
        for r, r2 in ((3.0, 0.0125), (3.0, 0.01), (3.0, 0.0245), (0.0245, 3.0), (0.005, 3.0), (1.0, 0.0249), (0.0125, 0.5)):
            if min(x for x in (r, r2) if x > 0) * 2 < 0.01 - 1e-12:
                continue
            fehler = eigenteil_pruefen(self.laden([self.kegel(r, r2)]))
            self.assertEqual(fehler, [], "r=%s r2=%s: %s" % (r, r2, fehler))

    def test_neue_eingabe_bleibt_streng(self):
        # direkt konstruierte Teile (neue Eingaben) unterliegen der aktuellen Grenze
        for r, r2 in ((3.0, 0.0125), (3.0, 0.0245), (0.0245, 3.0)):
            self.assertNotEqual(eigenteil_pruefen(teil([self.kegel(r, r2)], hoehe=10)), [], "r=%s r2=%s" % (r, r2))

    def test_unter_der_technischen_untergrenze_bleibt_ungueltig(self):
        for r, r2 in ((3.0, 0.004), (3.0, 0.0001), (0.004, 3.0)):
            fehler = eigenteil_pruefen(self.laden([self.kegel(r, r2)]))
            self.assertNotEqual(fehler, [], "r=%s r2=%s" % (r, r2))
            self.assertNotIn("bestand_mass", self.laden([self.kegel(r, r2)]).formen[0])  # nicht als Bestandsmaß anerkannt

    def test_beide_enden_zu_klein_bleibt_ungueltig(self):
        self.assertNotEqual(eigenteil_pruefen(self.laden([self.kegel(0.0125, 0.0125)])), [])

    def test_andere_eigenschaften_aendern_bestandsmasse_nicht(self):
        t = self.laden([self.kegel(3.0, 0.0125)])
        t.formen[0]["h_mm"] = 7.5
        t.name = "Umbenannt"
        t2 = Projekt.from_dict(Projekt(nur_eigene=True, eigene=[t]).to_dict()).eigene[0]
        self.assertEqual(t2.formen[0]["r2"], 0.0125)
        self.assertEqual(eigenteil_pruefen(t2), [])
        for _ in range(5):  # wiederholtes Speichern und Öffnen verändert nichts
            t2 = Projekt.from_dict(Projekt(nur_eigene=True, eigene=[t2]).to_dict()).eigene[0]
        self.assertEqual((t2.formen[0]["r"], t2.formen[0]["r2"], t2.formen[0]["h_mm"]), (3.0, 0.0125, 7.5))

    def test_markierung_nur_bei_betroffenen_kegeln(self):
        t = self.laden([self.kegel(3.0, 0.5), platte()])
        self.assertNotIn("bestand_mass", t.formen[0])
        self.assertNotIn("bestand_mass", t.formen[1])
        self.assertTrue(self.laden([self.kegel(3.0, 0.0125)]).formen[0]["bestand_mass"])

    def test_alte_projekte_anderer_formen_bleiben_gueltig(self):
        # Maße, die in Beta 1 und 2 zulässig waren und es heute noch sind
        formen = [
            platte(b=0.4, t=0.4, h=0.4), {"typ": "kreis", "x": 5, "y": 5, "r": 0.2, "h_mm": 1, "loch": False},
            {"typ": "kugel", "x": 5, "y": 5, "r": 0.2, "loch": False},
        ]
        for f in formen:
            self.assertEqual(eigenteil_pruefen(self.laden([f])), [], f)


class FlaechenAufbauEinrasten(unittest.TestCase):
    """Der Aufbau auf einer Fläche startet ohne Überlappung in der Fläche: Rundungsversätze der Ebene dürfen ihn nicht abtrennen."""

    def feature(self, versatz, normal=(0, 0, 1)):
        return {
            "id": "f1", "name": "Aufbau", "operation": "hinzufuegen", "tiefe_mm": 4,
            "ebene": {"ursprung": [30, 20, 20 + versatz], "normal": list(normal), "u": [1, 0, 0], "v": [0, 1, 0]},
            "kontur": {"typ": "rechteck", "x": -7, "y": -5, "b": 14, "t": 10},
        }

    def test_versaetze_durch_rundung_werden_ausgeglichen(self):
        for versatz in (0.0, 0.0004, -0.0004, 0.0099, -0.0099):
            res = _export(teil([platte(b=60, t=40, h=20)], hoehe=20, flaechen_features=[self.feature(versatz)]))
            self.assertTrue(res["ok"], "Versatz %s: %s" % (versatz, _text(res)))
            # Liegt die gespeicherte Ebene unter der Fläche (negativer Versatz), gelingt der Aufbau mit ihr und die bestehende
            # Geometrie bleibt unverändert (Prisma beginnt im Körper, Oberkante um |Versatz| niedriger). Liegt sie darüber
            # (Spalt, Körper zerfällt), wird die Ebene auf die Körperfläche gelegt: exakte Höhe.
            toleranz = 14 * 10 * abs(versatz) + 1e-3 if versatz < 0 else 1e-3
            self.assertAlmostEqual(res["_volumen"], 60 * 40 * 20 + 14 * 10 * 4, delta=toleranz, msg="Versatz %s" % versatz)

    def test_gerundete_normale_wird_ausgeglichen(self):
        # 3-Stellen-Rundung einer um 20° gekippten Normalen (ältere Projektdateien): Abweichung unter 0,06°
        res = _export(teil([platte(b=60, t=40, h=20)], hoehe=20, flaechen_features=[self.feature(0.0, normal=(0.0, -0.0005, 1.0))]))
        self.assertTrue(res["ok"], _text(res))
        # gelingt mit der gespeicherten (leicht gekippten) Ebene: Bestandsgeometrie bleibt, Abweichung unter 0,1 %
        self.assertAlmostEqual(res["_volumen"], 60 * 40 * 20 + 14 * 10 * 4, delta=0.5)

    def test_ebene_weit_ueber_der_flaeche_bleibt_ein_fehler(self):
        res = _export(teil([platte(b=60, t=40, h=20)], hoehe=20, flaechen_features=[self.feature(0.5)]))
        self.assertFalse(res["ok"])


class SacklochExportB3(unittest.TestCase):
    """B3-01: Ein Sackloch Ø 0,057 mm / Tiefe 0,0567 mm in einer großen Platte wird exportiert (kein falscher Selbstschnitt-Alarm)."""

    def test_sackloch_in_grosser_platte(self):
        import math

        for d, tiefe in ((0.057, 0.0567), (0.0501, 0.05), (0.12345, 0.0999), (0.4, 1.0)):
            loch = {"typ": "kreis", "x": 30, "y": 20, "r": d / 2, "z_mm": 10 - tiefe, "h_mm": tiefe + 1, "loch": True}
            res = _export(teil([platte(b=60, t=40, h=10), loch], hoehe=10))
            self.assertTrue(res["ok"], "Ø %s: %s" % (d, _text(res)))
            self.assertAlmostEqual(res["_volumen"], 60 * 40 * 10 - math.pi * (d / 2) ** 2 * tiefe, delta=1e-6)


class KopplungKonfliktB5(unittest.TestCase):
    """B4-04: Eine Kopplung unter dem Mindestmaß wird gemeldet, nie still auf 0,05 mm begrenzt."""

    def _teil(self, dx):
        a = {"typ": "rechteck", "fid": "a", "x": 0, "y": 0, "b": 8.12731, "t": 12, "loch": False}
        b = {"typ": "rechteck", "fid": "b", "x": 0, "y": 0, "b": 3.27, "t": 8, "loch": False}
        t = teil([a, b], hoehe=4)
        t.bedingungen = [{"art": "breite_gleich", "quelle": "a", "ziel": "b", "dx": dx, "dy": 0}]
        return t

    def test_konflikt_meldung_und_geometrie_unveraendert(self):
        t = self._teil(-8.07831)
        fehler = eigenteil_pruefen(t)
        self.assertTrue(any("0,049" in f and "Versatz" in f for f in fehler), fehler)
        self.assertEqual(t.formen[1]["b"], 3.27)

    def test_gueltige_kopplung(self):
        self.assertEqual(eigenteil_pruefen(self._teil(-8.0)), [])


class SacklochDurchbruchB5(unittest.TestCase):
    """Sacklöcher mit Marker (`sackloch: True`) bei zu großer Tiefe.

    Bis 0.9.4-beta.7 lehnte die Endkörperprüfung einen Durchbruch ab (B4-01 bis B7-01). Anforderungsänderung 0.9.4-beta.8: Der
    Anwender entscheidet selbst, ob eine Bohrung durchgeht. Die Tests prüfen jetzt Maßtreue und gültige Exportgeometrie des
    Ergebnisses (Volumen gleich dem unabhängig gerechneten Sollvolumen), nicht mehr die Ablehnung.
    """

    def _sack(self, tiefe, h=4.0, **kw):
        z = max(0.0, h - tiefe)
        loch = {"typ": "kreis", "x": 30, "y": 20, "r": 1.6585, "z_mm": z, "h_mm": tiefe + 1, "loch": True, "sackloch": True}
        loch.update(kw)
        return _export(teil([platte(b=61, t=43, h=h), loch], hoehe=h))

    def test_zu_tiefes_sackloch_wird_zur_durchgangsbohrung_ohne_sperre(self):
        import math

        for tiefe in (4.0, 4.0 + 1e-3, 4.7317):
            res = self._sack(tiefe)
            self.assertTrue(res["ok"], "Tiefe %s: %s" % (tiefe, _text(res)))
            self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * 1.6585 ** 2 * 4.0, delta=1e-6)

    def test_knapp_darunter_geht(self):
        import math

        for rest in (0.01, 0.05, 1.0):
            tiefe = 4.0 - rest
            res = self._sack(tiefe)
            self.assertTrue(res["ok"], "Boden %s: %s" % (rest, _text(res)))
            self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * 1.6585 ** 2 * tiefe, delta=1e-6)

    def test_ohne_marker_gleiches_ergebnis(self):
        mit = self._sack(4.7317)
        ohne = self._sack(4.7317, sackloch=False)
        self.assertTrue(ohne["ok"], _text(ohne))
        self.assertAlmostEqual(ohne["_volumen"], mit["_volumen"], delta=1e-9)

    def test_seitenloch_durch_die_ganze_wand_mit_und_ohne_marker(self):
        import math

        def seite(tiefe, marker):
            sl = {"seite": "hinten", "art": "rund", "pos_mm": 30, "z_mm": 2, "d_mm": 2, "tiefe_mm": tiefe}
            if marker:
                sl["sackloch"] = True
            return _export(teil([platte(b=61, t=43, h=4)], hoehe=4, seitenloecher=[sl]))

        for marker in (True, False):
            for tiefe in (42.0, 43.0):
                res = seite(tiefe, marker)
                self.assertTrue(res["ok"], "Tiefe %s, Marker %s: %s" % (tiefe, marker, _text(res)))
                self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * 1.0 ** 2 * tiefe, delta=1e-4)

    def test_sackloch_ueber_vorhandener_tasche_ist_zulaessig(self):
        import math

        tasche = {"typ": "rechteck", "x": 28, "y": 18, "b": 5, "t": 5, "z_mm": 0, "h_mm": 3.0, "loch": True}
        loch = {"typ": "kreis", "x": 30, "y": 20, "r": 1.0, "z_mm": 1.5, "h_mm": 3.0, "loch": True, "sackloch": True}
        res = _export(teil([platte(b=61, t=43, h=4), tasche, loch], hoehe=4))
        self.assertTrue(res["ok"], _text(res))
        # Loch (Ø 2, von z = 1,5 bis 4) liegt im Bereich der Tasche (z 0 bis 3): Überschneidung wird einmal entfernt
        tasche_vol = 5 * 5 * 3.0
        loch_vol = math.pi * 1.0 ** 2 * 2.5
        ueberlappung = math.pi * 1.0 ** 2 * 1.5  # z 1,5 bis 3 innerhalb der Tasche
        self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - tasche_vol - loch_vol + ueberlappung, delta=1e-4)


if __name__ == "__main__":
    unittest.main()
