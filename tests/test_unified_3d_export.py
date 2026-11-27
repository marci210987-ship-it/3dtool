# -*- coding: utf-8 -*-
"""Regressionstests für CAD Studio 1.4: Globale Lage, Mehrteil-3MF & Projektkompatibilität."""

from __future__ import annotations

import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from sidecar.eigenteil import Eigenteil
from sidecar.engine import freecad_befehl, generiere, vorschau_bauen
from sidecar.layout import Projekt, Schublade, projekt_laden


def _leeres_projekt_dict(name: str = "Test") -> dict:
    return Projekt(name=name, schublade=Schublade(innenbreite_mm=200, innentiefe_mm=200)).to_dict()


class UnifiedWorkspaceBackendTest(unittest.TestCase):
    def test_veraltetes_v1_projekt_wird_abgelehnt_und_nicht_veraendert(self):
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "alt_v1.cadstudio.json"
            roh = json.dumps(
                {
                    "format": "cadstudio.projekt",
                    "version": 1,
                    "name": "AltV1",
                    "schublade": {"innenbreite_mm": 200, "innentiefe_mm": 200},
                    "boxen": [],
                    "nur_eigene": True,
                    "eigene": [
                        {
                            "id": "E1",
                            "name": "Alte Platte",
                            "hoehe_mm": 8,
                            "formen": [{"typ": "rechteck", "x": 0, "y": 0, "b": 40, "t": 30, "loch": False}],
                        }
                    ],
                },
                ensure_ascii=False,
            )
            pfad.write_text(roh, encoding="utf-8")
            with self.assertRaises(ValueError) as ctx:
                projekt_laden(pfad)
            self.assertIn("älteren CAD-Studio-Version", str(ctx.exception))
            # Datei bleibt beim Ablehnen völlig unverändert
            self.assertEqual(pfad.read_text(encoding="utf-8"), roh)

            # Auch Dateien ohne format/version werden sauber abgelehnt
            ohne_format_pfad = Path(tmp) / "ohne_format.cadstudio.json"
            ohne_format_pfad.write_text(json.dumps({"name": "OhneFormat", "boxen": []}), encoding="utf-8")
            with self.assertRaises(ValueError):
                projekt_laden(ohne_format_pfad)

    def test_mehrere_bauteile_global_positioniert_und_3mf_getrennt(self):
        befehl, _info = freecad_befehl()
        if not befehl:
            self.skipTest("FreeCADCmd nicht installiert")

        e1 = Eigenteil(
            id="E1",
            name="Basis",
            hoehe_mm=10,
            x_mm=0.0,
            y_mm=0.0,
            z_mm=0.0,
            formen=[{"typ": "rechteck", "fid": "q1", "x": 0, "y": 0, "b": 40, "t": 30, "loch": False}],
        )
        e2 = Eigenteil(
            id="E2",
            name="Aufsatz",
            hoehe_mm=12,
            x_mm=60.0,
            y_mm=10.0,
            z_mm=4.0,
            formen=[{"typ": "rechteck", "fid": "q2", "x": 0, "y": 0, "b": 25, "t": 20, "loch": False}],
        )
        projekt_dict = {
            **_leeres_projekt_dict("UnifiedTest"),
            "nur_eigene": True,
            "eigene": [e1.to_dict(), e2.to_dict()],
        }

        vorschau = vorschau_bauen(projekt_dict, teil_ids=["E1", "E2"])
        self.assertTrue(vorschau.get("ok"), vorschau)
        netze = vorschau["netze"]
        self.assertEqual(len(netze), 2)
        # E2 liegt global bei X=60..85, Y=10..30, Z=4..16
        self.assertAlmostEqual(netze[1]["bbox_mm"][0], 60.0, delta=0.5)
        self.assertAlmostEqual(netze[1]["bbox_mm"][1], 10.0, delta=0.5)
        self.assertAlmostEqual(netze[1]["bbox_mm"][2], 4.0, delta=0.5)

        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp) / "export"
            res = generiere(Projekt.from_dict(projekt_dict), out_dir)
            self.assertTrue(res.get("ok"), res)
            self.assertAlmostEqual(res["teile"][1]["dateien"][0]["mesh_freecad"]["zmin"], 4.0, delta=0.01)
            gesamt_3mf = Path(res["gesamt_3mf"])
            self.assertTrue(gesamt_3mf.is_file())
            with zipfile.ZipFile(gesamt_3mf, "r") as zf:
                model_xml = zf.read("3D/3dmodel.model").decode("utf-8")
            root = ET.fromstring(model_xml)
            ns = {"m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"}
            objekte = root.findall(".//m:object", ns)
            self.assertEqual(len(objekte), 2, "3MF muss beide Bauteile als getrennte Objekte enthalten")
            aufsatz_z = [float(v.attrib["z"]) for v in objekte[1].findall(".//m:vertex", ns)]
            self.assertAlmostEqual(min(aufsatz_z), 4.0, delta=0.01)

    def test_boolesche_operationen_vereinen_abziehen_schnittmenge_und_fehler(self):
        # 1. Vereinen (L-Halterung) + Abziehen (Durchgangsloch) + Export (STL/3MF/STEP)
        l_teil = Eigenteil(
            id="E1",
            name="L-Halter",
            hoehe_mm=10,
            formen=[
                {"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 15, "h_mm": 10, "loch": False, "operation": "vereinigen"},
                {"typ": "rechteck", "fid": "f2", "x": 0, "y": 0, "b": 15, "t": 40, "h_mm": 25, "loch": False, "operation": "vereinigen"},
                {"typ": "kreis", "fid": "f3", "x": 28, "y": 7.5, "r": 4, "loch": True, "operation": "abziehen"},
            ],
        )
        p_ok = {**_leeres_projekt_dict("BoolOk"), "nur_eigene": True, "eigene": [l_teil.to_dict()]}
        v_ok = vorschau_bauen(p_ok, teil_ids=["E1"])
        self.assertTrue(v_ok.get("ok"), v_ok)
        self.assertGreater(v_ok["netze"][0]["volumen_mm3"], 5000)

        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(Projekt.from_dict(p_ok), Path(tmp) / "export")
            self.assertTrue(res.get("ok"), res)
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(Path(d["step"]).is_file())

        # 2. Schnittmenge zweier überlappender Quader
        schnitt_ok = Eigenteil(
            id="E2",
            name="Schnitt",
            hoehe_mm=10,
            formen=[
                {"typ": "rechteck", "fid": "s1", "x": 0, "y": 0, "b": 20, "t": 20, "h_mm": 10, "loch": False, "operation": "vereinigen"},
                {"typ": "rechteck", "fid": "s2", "x": 10, "y": 0, "b": 20, "t": 20, "h_mm": 10, "loch": False, "operation": "schnittmenge"},
            ],
        )
        v_schnitt = vorschau_bauen({**_leeres_projekt_dict("BoolSchnitt"), "nur_eigene": True, "eigene": [schnitt_ok.to_dict()]}, teil_ids=["E2"])
        self.assertTrue(v_schnitt.get("ok"), v_schnitt)
        self.assertAlmostEqual(v_schnitt["netze"][0]["volumen_mm3"], 2000.0, delta=20.0)

        # 3. Schnittmenge ohne Überlappung muss sauber abgelehnt werden
        schnitt_leer = Eigenteil(
            id="E3",
            name="Leer",
            hoehe_mm=10,
            formen=[
                {"typ": "rechteck", "fid": "l1", "x": 0, "y": 0, "b": 10, "t": 10, "h_mm": 10, "loch": False, "operation": "vereinigen"},
                {"typ": "rechteck", "fid": "l2", "x": 50, "y": 0, "b": 10, "t": 10, "h_mm": 10, "loch": False, "operation": "schnittmenge"},
            ],
        )
        v_leer = vorschau_bauen({**_leeres_projekt_dict("BoolLeer"), "nur_eigene": True, "eigene": [schnitt_leer.to_dict()]}, teil_ids=["E3"])
        self.assertFalse(v_leer.get("ok"))
        self.assertTrue(any("Volumenkörper" in f for f in v_leer.get("fehler", [])))

    def test_phase7_flaechen_skizze_aufbauen_ausschneiden_und_export(self):
        # Platte 40x30x10 mit Seitenwand-Extrusion (aufbauen) + Tasche (abziehen) + Oberseiten-Aufbau
        teil = Eigenteil(
            id="E1",
            name="FlaechenTeil",
            hoehe_mm=10,
            formen=[
                {"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 30, "h_mm": 10, "loch": False},
                {"typ": "kreis", "fid": "f2", "x": 20, "y": 15, "r": 5, "z_mm": 10, "h_mm": 8, "loch": False, "operation": "vereinigen"},
            ],
            seitenloecher=[
                {"seite": "vorne", "art": "rechteck", "operation": "aufbauen", "pos_mm": 20, "z_mm": 5, "b_mm": 10, "h_mm": 6, "tiefe_mm": 8},
                {"seite": "rechts", "art": "rund", "operation": "abziehen", "pos_mm": 15, "z_mm": 5, "d_mm": 4, "tiefe_mm": 6},
            ],
        )
        p = {**_leeres_projekt_dict("Phase7"), "nur_eigene": True, "eigene": [teil.to_dict()]}
        v = vorschau_bauen(p, teil_ids=["E1"])
        self.assertTrue(v.get("ok"), v)
        # Basis (12000) + Zylinder oben (~628) + Seitenaufbau (480) - Seitentasche (~75) > 12800 mm^3
        self.assertGreater(v["netze"][0]["volumen_mm3"], 12800.0)

        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(Projekt.from_dict(p), Path(tmp) / "export")
            self.assertTrue(res.get("ok"), res)
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(Path(d["step"]).is_file())

        # Ungültige Position außerhalb der Wand muss abgelehnt werden
        ungueltig = Eigenteil(
            id="E2",
            name="Ungueltig",
            hoehe_mm=10,
            formen=[{"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 30, "h_mm": 10, "loch": False}],
            seitenloecher=[{"seite": "vorne", "art": "rechteck", "operation": "aufbauen", "pos_mm": 100, "z_mm": 5, "b_mm": 10, "h_mm": 6, "tiefe_mm": 5}],
        )
        v_bad = vorschau_bauen({**_leeres_projekt_dict("Phase7Bad"), "nur_eigene": True, "eigene": [ungueltig.to_dict()]}, teil_ids=["E2"])
        self.assertFalse(v_bad.get("ok"))

    def test_phase8_skizze_persistenz_und_innenkontur_export(self):
        # Eigenteil mit gespeicherter Phase-8-Skizze, L-Profil-Polygon + Innenkreis-Ausschnitt
        skizze_daten = {
            "id": "sk_1",
            "name": "L-Profil mit Bohrung",
            "flaeche": "oben",
            "operation": "aufbauen",
            "tiefe_mm": 8,
            "elemente": [
                {"id": "e1", "typ": "linie", "x1": 5, "y1": 5, "x2": 35, "y2": 5},
                {"id": "e2", "typ": "linie", "x1": 35, "y1": 5, "x2": 35, "y2": 18},
                {"id": "e3", "typ": "linie", "x1": 35, "y1": 18, "x2": 20, "y2": 18},
                {"id": "e4", "typ": "linie", "x1": 20, "y1": 18, "x2": 20, "y2": 25},
                {"id": "e5", "typ": "linie", "x1": 20, "y1": 25, "x2": 5, "y2": 25},
                {"id": "e6", "typ": "linie", "x1": 5, "y1": 25, "x2": 5, "y2": 5},
                {"id": "e7", "typ": "kreis", "cx": 12, "cy": 12, "r": 3},
            ],
            "bedingungen": [
                {"id": "b1", "typ": "horizontal", "elementIds": ["e1"]},
                {"id": "b2", "typ": "laenge", "elementIds": ["e1"], "wert": 30},
            ],
        }
        teil = Eigenteil(
            id="E1",
            name="Phase8Teil",
            hoehe_mm=10,
            formen=[
                {"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 30, "h_mm": 10, "loch": False},
                {
                    "typ": "polygon",
                    "fid": "sk_1_p0",
                    "punkte": [[5, 5], [35, 5], [35, 18], [20, 18], [20, 25], [5, 25]],
                    "z_mm": 10,
                    "h_mm": 8,
                    "loch": False,
                    "operation": "vereinigen",
                },
                {
                    "typ": "kreis",
                    "fid": "sk_1_i0",
                    "x": 12,
                    "y": 12,
                    "r": 3,
                    "z_mm": 10,
                    "h_mm": 8,
                    "loch": True,
                    "operation": "abziehen",
                },
            ],
            skizzen=[skizze_daten],
        )
        projekt_dict = {**_leeres_projekt_dict("Phase8"), "nur_eigene": True, "eigene": [teil.to_dict()]}
        projekt_geladen = Projekt.from_dict(projekt_dict)
        self.assertEqual(len(projekt_geladen.eigene[0].skizzen), 1)
        self.assertEqual(projekt_geladen.eigene[0].skizzen[0]["name"], "L-Profil mit Bohrung")

        v = vorschau_bauen(projekt_geladen.to_dict(), teil_ids=["E1"])
        self.assertTrue(v.get("ok"), v)
        # Basis (12000) + L-Profil-Aufbau (> 2000) - Innenkreis (~226) > 13500 mm^3
        self.assertGreater(v["netze"][0]["volumen_mm3"], 13500.0)

        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(projekt_geladen, Path(tmp) / "export")
            self.assertTrue(res.get("ok"), res)
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(Path(d["step"]).is_file())

    def test_phase9_selektive_kanten_verrundung_fase_und_export(self):
        # Gedrehter & verschobener Quader 40 x 30 x 15 mm mit selektiver Verrundung (3 mm) und Fase (1.5 mm)
        verrundung_op = {
            "id": "kop_1",
            "name": "Verrundung 1",
            "art": "rund",
            "wert_mm": 3.0,
            "aktiv": True,
            "kanten": [
                {"id": "k_g_20_0_15", "typ": "gerade", "mitte": [20.0, 0.0, 15.0], "richtung": [1.0, 0.0, 0.0], "laenge": 40.0},
                {"id": "k_g_40_15_15", "typ": "gerade", "mitte": [40.0, 15.0, 15.0], "richtung": [0.0, 1.0, 0.0], "laenge": 30.0},
            ],
        }
        fase_op = {
            "id": "kop_2",
            "name": "Fase 1",
            "art": "fase",
            "wert_mm": 1.5,
            "aktiv": True,
            "kanten": [
                {"id": "k_g_0_15_15", "typ": "gerade", "mitte": [0.0, 15.0, 15.0], "richtung": [0.0, 1.0, 0.0], "laenge": 30.0},
            ],
        }
        teil = Eigenteil(
            id="E1",
            name="KantenTeil",
            hoehe_mm=15,
            x_mm=25.0,
            y_mm=10.0,
            drehung=90,
            formen=[{"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 30, "h_mm": 15, "loch": False}],
            kanten_ops=[verrundung_op, fase_op],
        )
        p_dict = {**_leeres_projekt_dict("Phase9"), "nur_eigene": True, "eigene": [teil.to_dict()]}
        p_loaded = Projekt.from_dict(p_dict)
        self.assertEqual(len(p_loaded.eigene[0].kanten_ops), 2)

        v = vorschau_bauen(p_loaded.to_dict(), teil_ids=["E1"])
        self.assertTrue(v.get("ok"), v)
        # Basisvolumen 40*30*15 = 18000 mm^3; Verrundung + Fase reduzieren Volumen leicht
        vol = v["netze"][0]["volumen_mm3"]
        self.assertLess(vol, 18000.0)
        self.assertGreater(vol, 17000.0)
        self.assertTrue(len(v["netze"][0].get("kanten") or []) >= 12)

        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(p_loaded, Path(tmp) / "export")
            self.assertTrue(res.get("ok"), res)
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(Path(d["step"]).is_file())

        # Deaktivierte Kantenbearbeitung stellt ursprüngliches Quadervolumen wieder her
        teil_deakt = Eigenteil(
            id="E1",
            name="KantenTeil",
            hoehe_mm=15,
            formen=[{"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 30, "h_mm": 15, "loch": False}],
            kanten_ops=[{**verrundung_op, "aktiv": False}],
        )
        v_deakt = vorschau_bauen({**_leeres_projekt_dict("Phase9Deakt"), "nur_eigene": True, "eigene": [teil_deakt.to_dict()]}, teil_ids=["E1"])
        self.assertTrue(v_deakt.get("ok"), v_deakt)
        self.assertAlmostEqual(v_deakt["netze"][0]["volumen_mm3"], 18000.0, delta=1.0)

        # Zu großer Radius (20 mm bei 15 mm Höhe) muss sauber abgelehnt werden
        teil_bad = Eigenteil(
            id="E1",
            name="KantenBad",
            hoehe_mm=15,
            formen=[{"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 30, "h_mm": 15, "loch": False}],
            kanten_ops=[{**verrundung_op, "wert_mm": 20.0}],
        )
        v_bad = vorschau_bauen({**_leeres_projekt_dict("Phase9Bad"), "nur_eigene": True, "eigene": [teil_bad.to_dict()]}, teil_ids=["E1"])
        self.assertFalse(v_bad.get("ok"))

    def test_phase10_codex_fixes_und_organizer_180_auf_170_export(self):
        # 1. Seiten-BBox-Update: Aufbau (+8 mm vorne) gefolgt von Tasche auf neuer Vorderseite (5 mm tief)
        teil_seite = Eigenteil(
            id="E_SEITE",
            name="SeitenTest",
            hoehe_mm=20,
            auswertung_modus="chronologisch",
            formen=[{"typ": "rechteck", "fid": "b", "x": 0, "y": 0, "b": 30, "t": 30, "h_mm": 20, "loch": False}],
            seitenloecher=[
                {"seite": "vorne", "art": "rechteck", "operation": "aufbauen", "pos_mm": 15, "z_mm": 10, "b_mm": 16, "h_mm": 12, "tiefe_mm": 8},
                {"seite": "vorne", "art": "rechteck", "operation": "abziehen", "pos_mm": 15, "z_mm": 10, "b_mm": 8, "h_mm": 6, "tiefe_mm": 5},
            ],
        )
        v_s = vorschau_bauen({**_leeres_projekt_dict("P10Seite"), "nur_eigene": True, "eigene": [teil_seite.to_dict()]}, teil_ids=["E_SEITE"])
        self.assertTrue(v_s.get("ok"), v_s)
        # Basis (18000) + Boss (16*12*8 = 1536) - Tasche (8*6*5 = 240) = 19296 mm^3
        self.assertAlmostEqual(v_s["netze"][0]["volumen_mm3"], 19296.0, delta=5.0)

        # 2. Kante darf bei Maßänderung nicht auf gegenüberliegende Kante springen (Flächennormalen-Schutz)
        teil_kante = Eigenteil(
            id="E_KANTE",
            name="KantenSchutz",
            hoehe_mm=15,
            formen=[{"typ": "rechteck", "fid": "b", "x": 0, "y": 0, "b": 40, "t": 30, "h_mm": 15, "loch": False}],
            kanten_ops=[
                {
                    "id": "kop_v",
                    "name": "VorneOben",
                    "art": "rund",
                    "wert_mm": 2.0,
                    "aktiv": True,
                    "kanten": [
                        {
                            "id": "k_vorne",
                            "typ": "gerade",
                            "mitte": [20.0, 0.0, 15.0],
                            "rel_mitte": [0.5, 0.0, 1.0],
                            "flaechen_normalen": [[0.0, 0.0, 1.0], [0.0, -1.0, 0.0]],
                            "richtung": [1.0, 0.0, 0.0],
                            "laenge": 40.0,
                        }
                    ],
                }
            ],
        )
        # Länge von 30 auf 20 mm ändern -> rel_mitte + flaechen_normalen finden exakt dieselbe vordere Kante (y=0), nicht y=20!
        teil_kante.formen[0]["t"] = 20
        v_k = vorschau_bauen({**_leeres_projekt_dict("P10Kante"), "nur_eigene": True, "eigene": [teil_kante.to_dict()]}, teil_ids=["E_KANTE"])
        self.assertTrue(v_k.get("ok"), v_k)

        # 3. Realistischer Gewürztütchen-Organizer (144 x 180 x 50 mm -> 144 x 170 x 50 mm, 6 Fächer, 5 Trennwände, Verrundung, Export)
        bed = []
        formen = [
            {"typ": "rechteck", "fid": "boden", "x": 0, "y": 0, "b": 144, "t": 180, "z_mm": 0, "h_mm": 2, "loch": False, "operation": "vereinigen"},
            {"typ": "rechteck", "fid": "wand_v", "x": 0, "y": 0, "b": 144, "t": 2, "z_mm": 2, "h_mm": 48, "loch": False, "operation": "vereinigen"},
            {"typ": "rechteck", "fid": "wand_h", "x": 0, "y": 178, "b": 144, "t": 2, "z_mm": 2, "h_mm": 48, "loch": False, "operation": "vereinigen"},
            {"typ": "rechteck", "fid": "wand_l", "x": 0, "y": 0, "b": 2, "t": 180, "z_mm": 2, "h_mm": 48, "loch": False, "operation": "vereinigen"},
            {"typ": "rechteck", "fid": "wand_r", "x": 142, "y": 0, "b": 2, "t": 180, "z_mm": 2, "h_mm": 48, "loch": False, "operation": "vereinigen"},
        ]
        bed.extend([
            {"art": "breite_gleich", "quelle": "boden", "ziel": "wand_v"},
            {"art": "breite_gleich", "quelle": "boden", "ziel": "wand_h"},
            {"art": "randabstand", "quelle": "boden", "ziel": "wand_h", "seite_x": "links", "abstand_x": 0, "seite_y": "oben", "abstand_y": 0},
            {"art": "tiefe_gleich", "quelle": "boden", "ziel": "wand_l"},
            {"art": "tiefe_gleich", "quelle": "boden", "ziel": "wand_r"},
            {"art": "randabstand", "quelle": "boden", "ziel": "wand_r", "seite_x": "rechts", "abstand_x": 0, "seite_y": "unten", "abstand_y": 0},
        ])
        for idx in range(1, 6):
            tid = "trenn_%d" % idx
            formen.append({"typ": "rechteck", "fid": tid, "x": 2, "y": 20 * idx, "b": 140, "t": 2, "z_mm": 2, "h_mm": 48, "loch": False, "operation": "vereinigen"})
            bed.append({"art": "breite_gleich", "quelle": "boden", "ziel": tid, "dx": -4})
            bed.append({"art": "verteilt_y", "quelle": "boden", "ziel": tid, "index": idx, "anzahl": 5, "abstand_y": 2})

        # Länge von 180 mm auf 170 mm verkürzen
        formen[0]["t"] = 170
        org = Eigenteil(
            id="ORG1",
            name="GewuerzOrganizer",
            hoehe_mm=50,
            formen=formen,
            bedingungen=bed,
            kanten_ops=[
                {
                    "id": "kop_org",
                    "name": "OberkanteVorne",
                    "art": "rund",
                    "wert_mm": 0.8,
                    "aktiv": True,
                    "kanten": [
                        {
                            "id": "k_v",
                            "typ": "gerade",
                            "mitte": [72.0, 0.0, 50.0],
                            "rel_mitte": [0.5, 0.0, 1.0],
                            "flaechen_normalen": [[0.0, 0.0, 1.0], [0.0, -1.0, 0.0]],
                            "richtung": [1.0, 0.0, 0.0],
                            "laenge": 144.0,
                        }
                    ],
                }
            ],
        )
        p_org = Projekt.from_dict({**_leeres_projekt_dict("Organizer170"), "nur_eigene": True, "eigene": [org.to_dict()]})
        # Prüfen, dass Rückwand auf y=168 und 5 Trennwände exakt auf 28, 56, 84, 112, 140 liegen
        wand_h_gel = next(f for f in p_org.eigene[0].formen if f["fid"] == "wand_h")
        self.assertAlmostEqual(wand_h_gel["y"], 168.0, delta=0.05)
        trenns = [f["y"] for f in p_org.eigene[0].formen if str(f["fid"]).startswith("trenn_")]
        self.assertEqual(trenns, [28.0, 56.0, 84.0, 112.0, 140.0])

        v_org = vorschau_bauen(p_org.to_dict(), teil_ids=["ORG1"])
        self.assertTrue(v_org.get("ok"), v_org)
        self.assertAlmostEqual(v_org["netze"][0]["bbox_mm"][4], 170.0, delta=0.1)

        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(p_org, Path(tmp) / "export")
            self.assertTrue(res.get("ok"), res)
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(Path(d["step"]).is_file())

    def test_phase10_1_altprojekt_boolesche_gruppen_inseln_und_legacy_kante(self):
        # 1. Altprojekt ohne auswertung_modus: Grundkörper -> Durchgangsbohrung -> überlappender Aufbau behält Bohrung (Phase-9-Semantik)
        alt_teil = Eigenteil(
            id="E_ALT",
            name="AltProjekt",
            hoehe_mm=10,
            formen=[
                {"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 40, "t": 25, "h_mm": 10, "loch": False},
                {"typ": "kreis", "fid": "f2", "x": 20, "y": 12.5, "r": 3, "loch": True, "operation": "abziehen"},
                {"typ": "rechteck", "fid": "f3", "x": 15, "y": 5, "b": 10, "t": 15, "h_mm": 10, "loch": False, "operation": "vereinigen"},
            ],
        )
        v_alt = vorschau_bauen({**_leeres_projekt_dict("P10_1_Alt"), "nur_eigene": True, "eigene": [alt_teil.to_dict()]}, teil_ids=["E_ALT"])
        self.assertTrue(v_alt.get("ok"), v_alt)
        # 40*25*10 = 10000 minus Bohrung pi*9*10 (~282.74) = ~9717.26 mm^3
        self.assertAlmostEqual(v_alt["netze"][0]["volumen_mm3"], 9717.26, delta=5.0)

        # 2. Subtraktion mit Schneidkörper, der selbst ein Loch hat (Insel bleibt erhalten)
        sub_teil = Eigenteil(
            id="E_SUB",
            name="BoolSubInsel",
            hoehe_mm=10,
            auswertung_modus="chronologisch",
            formen=[
                {"typ": "rechteck", "fid": "a1", "x": 0, "y": 0, "b": 40, "t": 40, "h_mm": 10, "loch": False},
                {"typ": "rechteck", "fid": "b1", "x": 10, "y": 10, "b": 20, "t": 20, "h_mm": 10, "loch": False, "operation": "vereinigen", "bool_gruppe": "g1", "bool_op": "abziehen"},
                {"typ": "kreis", "fid": "b2", "x": 20, "y": 20, "r": 4, "h_mm": 10, "loch": True, "operation": "abziehen", "bool_gruppe": "g1", "bool_op": "abziehen"},
            ],
        )
        v_sub = vorschau_bauen({**_leeres_projekt_dict("P10_1_Sub"), "nur_eigene": True, "eigene": [sub_teil.to_dict()]}, teil_ids=["E_SUB"])
        self.assertTrue(v_sub.get("ok"), v_sub)
        # 16000 - (4000 - pi*16*10) = 12502.65 mm^3
        self.assertAlmostEqual(v_sub["netze"][0]["volumen_mm3"], 12502.65, delta=5.0)

        # 3. Drei konzentrische Konturen (Außen r=30, Loch r=20, Insel r=10, h=10)
        insel_teil = Eigenteil(
            id="E_INSEL",
            name="DreiKonturen",
            hoehe_mm=10,
            auswertung_modus="chronologisch",
            formen=[
                {"typ": "kreis", "fid": "k1", "x": 35, "y": 35, "r": 30, "h_mm": 10, "loch": False, "operation": "vereinigen"},
                {"typ": "kreis", "fid": "k2", "x": 35, "y": 35, "r": 20, "h_mm": 10, "loch": True, "operation": "abziehen"},
                {"typ": "kreis", "fid": "k3", "x": 35, "y": 35, "r": 10, "h_mm": 10, "loch": False, "operation": "vereinigen"},
            ],
        )
        v_ins = vorschau_bauen({**_leeres_projekt_dict("P10_1_Insel"), "nur_eigene": True, "eigene": [insel_teil.to_dict()]}, teil_ids=["E_INSEL"])
        self.assertTrue(v_ins.get("ok"), v_ins)
        # pi*(30^2 - 20^2 + 10^2)*10 = pi*600*10 = 18849.56 mm^3
        self.assertAlmostEqual(v_ins["netze"][0]["volumen_mm3"], 18849.56, delta=25.0)

        # 4. Alte Kantensignatur ohne rel_mitte/flaechen_normalen darf nach Maßänderung nicht auf falsche Kante springen
        legacy_kante = Eigenteil(
            id="E_LEG_K",
            name="LegacyKante",
            hoehe_mm=15,
            formen=[{"typ": "rechteck", "fid": "b", "x": 0, "y": 0, "b": 40, "t": 20, "h_mm": 15, "loch": False}],
            kanten_ops=[
                {
                    "id": "kop_old",
                    "name": "AltVerrundung",
                    "art": "rund",
                    "wert_mm": 2.0,
                    "aktiv": True,
                    "kanten": [{"id": "k_alt", "typ": "gerade", "mitte": [20.0, 30.0, 15.0], "richtung": [1.0, 0.0, 0.0], "laenge": 40.0}],
                }
            ],
        )
        v_lk = vorschau_bauen({**_leeres_projekt_dict("P10_1_LegK"), "nur_eigene": True, "eigene": [legacy_kante.to_dict()]}, teil_ids=["E_LEG_K"])
        self.assertFalse(v_lk.get("ok"))

    def test_phase_10_2_legacy_side_ops_downstream_pocket_and_boolean_side_features(self):
        # 1. Phase-9-Projekt (kein AuswertungModus="chronologisch") mit Aufbau + Seitentasche behält exaktes Phase-9-Volumen
        # Grundkörper 10x10x10 (1000) + Aufbau 4x4x4 auf Seite vorne (+64) - Durchgangs-Seitentasche 2x2 von links (-36?)
        # Hier konkret: Grundkörper 10x10x10 + Aufbau vorne (4x4, tiefe 4 -> +64) + Seitentasche links (4x4, pos=5, z=5, tiefe=2):
        # In Phase 9 wurde box vor der Seitenloecher-Schleife berechnet -> XMin=0 (nicht verschoben),
        # in Phase 10.1 wurde box neu berechnet -> falls ein Aufbau auf links (+XMin=-2) liegt, verschob sich die Tasche!
        legacy_p9 = Eigenteil(
            id="E_P9_SIDE",
            name="LegacyP9",
            hoehe_mm=10,
            formen=[{"typ": "rechteck", "fid": "g1", "x": 0, "y": 0, "b": 10, "t": 10, "h_mm": 10, "loch": False}],
            seitenloecher=[
                {"seite": "links", "art": "rechteck", "operation": "aufbauen", "pos_mm": 5, "z_mm": 5, "b_mm": 4, "h_mm": 4, "tiefe_mm": 5},
                {"seite": "links", "art": "rechteck", "operation": "abziehen", "pos_mm": 5, "z_mm": 5, "b_mm": 2, "h_mm": 2, "tiefe_mm": 2},
            ],
        )
        v_p9 = vorschau_bauen({**_leeres_projekt_dict("P10_2_LegacyP9"), "nur_eigene": True, "eigene": [legacy_p9.to_dict()]}, teil_ids=["E_P9_SIDE"])
        self.assertTrue(v_p9.get("ok"), v_p9)
        # Phase-9-Semantik (1000 + 80 - 2*2*(2+1) = 1068.0 mm^3 statt 1072.0 mm^3 in chronologisch)
        self.assertAlmostEqual(v_p9["netze"][0]["volumen_mm3"], 1068.0, delta=0.5)

        # 2. Grundkörper (20x20x10) -> Aufsatz (10x10, h=5 statt 3) -> Tasche (4x4, z=13, h=3) -> Verrundung (0.5 mm) + STL/3MF/STEP
        komb = Eigenteil(
            id="E_KETTE",
            name="Kette",
            hoehe_mm=10,
            auswertung_modus="chronologisch",
            formen=[
                {"typ": "rechteck", "fid": "f_base", "x": 0, "y": 0, "b": 20, "t": 20, "z_mm": 0, "h_mm": 10, "loch": False},
                {"typ": "rechteck", "fid": "f_auf", "x": 5, "y": 5, "b": 10, "t": 10, "z_mm": 10, "h_mm": 5, "loch": False, "bezug_fid": "f_base"},
                {"typ": "rechteck", "fid": "f_tasche", "x": 8, "y": 8, "b": 4, "t": 4, "z_mm": 13, "h_mm": 3, "loch": True, "operation": "abziehen", "bezug_fid": "f_auf", "bezug_tiefe_mm": 2},
            ],
            kanten_ops=[
                {
                    "id": "kop_kette",
                    "name": "Verrundung 1",
                    "art": "rund",
                    "wert_mm": 0.5,
                    "aktiv": True,
                    "kanten": [{"id": "k_top", "typ": "gerade", "mitte": [10.0, 5.0, 15.0], "richtung": [1.0, 0.0, 0.0], "laenge": 10.0}],
                }
            ],
        )
        proj_kette = {**_leeres_projekt_dict("P10_2_Kette"), "nur_eigene": True, "eigene": [komb.to_dict()]}
        v_kette = vorschau_bauen(proj_kette, teil_ids=["E_KETTE"])
        self.assertTrue(v_kette.get("ok"), v_kette)
        # 4000 + 500 - 32 = 4468 mm^3 (abzgl. kleine Verrundung ~0.5 mm^3)
        self.assertLess(v_kette["netze"][0]["volumen_mm3"], 4468.5)
        self.assertGreater(v_kette["netze"][0]["volumen_mm3"], 4460.0)
        with tempfile.TemporaryDirectory() as tmp:
            p_kette = Projekt(
                name="P10_2_Kette",
                schublade=Schublade(innenbreite_mm=200, innentiefe_mm=200),
                nur_eigene=True,
                eigene=[komb],
            )
            res = generiere(p_kette, Path(tmp) / "export")
            self.assertTrue(res.get("ok"), res)
            d = res["teile"][0]["dateien"][0]
            self.assertTrue(Path(d["stl"]).is_file())
            self.assertTrue(Path(d["threemf"]).is_file())
            self.assertTrue(Path(d["step"]).is_file())

        # 3. Boolesche Vereinigung zweier Körper (je 20x20x15 = 6000 mm^3), zweiter Körper hat Seitentasche (4x4, tiefe 3 = 48 mm^3) -> 11952 mm^3
        bool_seite = Eigenteil(
            id="E_BOOL_SEITE",
            name="BoolSeite",
            hoehe_mm=15,
            auswertung_modus="chronologisch",
            formen=[
                {"typ": "rechteck", "fid": "b1", "x": 0, "y": 0, "b": 20, "t": 20, "z_mm": 0, "h_mm": 15, "loch": False},
                {"typ": "rechteck", "fid": "b2", "x": 20, "y": 0, "b": 20, "t": 20, "z_mm": 0, "h_mm": 15, "loch": False, "bool_gruppe": "grp_2", "bool_op": "vereinigen"},
            ],
            seitenloecher=[
                {"id": "sl_b2", "seite": "vorne", "art": "rechteck", "operation": "abziehen", "bool_gruppe": "grp_2", "pos_mm": 30, "z_mm": 7.5, "b_mm": 4, "h_mm": 4, "tiefe_mm": 3},
            ],
        )
        v_bs = vorschau_bauen({**_leeres_projekt_dict("P10_2_BoolSeite"), "nur_eigene": True, "eigene": [bool_seite.to_dict()]}, teil_ids=["E_BOOL_SEITE"])
        self.assertTrue(v_bs.get("ok"), v_bs)
        self.assertAlmostEqual(v_bs["netze"][0]["volumen_mm3"], 11952.0, delta=0.5)

    def test_phase_10_4_ringskizze_und_step_reimport_sowie_unabhaengige_koerper(self):
        # Ringskizze nach Außenradius 6->7 mm, Innenradius 3 mm: STEP-Export & Re-Import über FreeCAD prüfen
        ring_teil = Eigenteil(
            id="E_RING_10_4",
            name="RingSkizze",
            hoehe_mm=10,
            auswertung_modus="chronologisch",
            formen=[
                {"typ": "rechteck", "fid": "basis", "x": 0, "y": 0, "b": 60, "t": 60, "z_mm": 0, "h_mm": 10, "loch": False},
                {"typ": "kreis", "fid": "ring_aussen", "x": 25, "y": 25, "r": 7, "z_mm": 10, "h_mm": 4, "loch": False, "operation": "vereinigen"},
                {"typ": "kreis", "fid": "ring_innen", "x": 25, "y": 25, "r": 3, "z_mm": 10, "h_mm": 4, "loch": True, "operation": "abziehen"},
            ],
        )
        p_ring = Projekt(
            name="P10_4_Ring",
            schublade=Schublade(innenbreite_mm=200, innentiefe_mm=200),
            nur_eigene=True,
            eigene=[ring_teil],
        )
        with tempfile.TemporaryDirectory() as tmp:
            # Speichern & neu laden
            json_pfad = Path(tmp) / "ring.cadstudio.json"
            json_pfad.write_text(json.dumps(p_ring.to_dict(), ensure_ascii=False), encoding="utf-8")
            p_geladen = projekt_laden(json_pfad)
            self.assertEqual(p_geladen.eigene[0].formen[1]["fid"], "ring_aussen")
            self.assertEqual(p_geladen.eigene[0].formen[2]["fid"], "ring_innen")

            res = generiere(p_geladen, Path(tmp) / "export")
            self.assertTrue(res.get("ok"), res)
            step_pfad = Path(res["teile"][0]["dateien"][0]["step"])
            self.assertTrue(step_pfad.is_file())
            # STEP über FreeCADCmd wieder einlesen und Volumen prüfen: 60*60*10 + pi*(7^2 - 3^2)*4 = 36000 + 502.65 = 36502.65 mm^3
            import subprocess
            cmd, _ = freecad_befehl()
            self.assertIsNotNone(cmd)
            proc = subprocess.run(
                [*cmd, "-c", f"import Part; s=Part.read({str(step_pfad)!r}); print('STEP_VOL=', round(s.Volume, 2))"],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("STEP_VOL=", proc.stdout)
            vol = float(proc.stdout.split("STEP_VOL=")[-1].strip().splitlines()[0])
            self.assertAlmostEqual(vol, 36502.65, delta=1.0)

        # Zwei getrennte Kreiskörper (10,10, r=10, h=12) und (27,27, r=10, z=10, h=5): BBox überlappt, Geometrie getrennt
        kreise_teil = Eigenteil(
            id="E_KREISE_10_5",
            name="GetrennteKreise",
            hoehe_mm=10,
            formen=[
                {"typ": "kreis", "fid": "kA", "x": 10, "y": 10, "r": 10, "z_mm": 0, "h_mm": 12, "loch": False},
                {"typ": "kreis", "fid": "kB", "x": 27, "y": 27, "r": 10, "z_mm": 10, "h_mm": 5, "loch": False},
            ],
        )
        v_k = vorschau_bauen({**_leeres_projekt_dict("P10_5_Kreise"), "nur_eigene": True, "eigene": [kreise_teil.to_dict()]}, teil_ids=["E_KREISE_10_5"])
        self.assertTrue(v_k.get("ok"), v_k)
        # pi*10^2*(12+5) = 5340.71 mm^3, ZMax = 15 mm (nicht 17 mm!)
        self.assertAlmostEqual(v_k["netze"][0]["volumen_mm3"], 5340.71, delta=5.0)
        self.assertAlmostEqual(v_k["netze"][0]["bbox_mm"][5], 15.0, delta=0.1)

    def test_tauri_window_close_capabilities_vorhanden(self):
        caps_pfad = Path(__file__).resolve().parents[1] / "src-tauri" / "capabilities" / "default.json"
        caps = json.loads(caps_pfad.read_text(encoding="utf-8"))
        perms = set(caps.get("permissions") or [])
        self.assertIn("core:window:allow-destroy", perms)
        self.assertIn("core:window:allow-close", perms)


if __name__ == "__main__":
    unittest.main()
