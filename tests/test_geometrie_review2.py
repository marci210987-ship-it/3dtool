"""Regressionstests für die Codex-Befunde 1 und 2 (Ausschnitt auf Stufenkörper, Gravuren).

Jeder Test prüft die tatsächlich erzeugte Geometrie (STEP-/STL-Reimport), nicht nur den Exportstatus.
"""
import tempfile
import unittest
from pathlib import Path

from sidecar.engine import vorschau_bauen
from sidecar.fc_worker import baue_alles, baue_teil
from sidecar.layout import FORMAT, FORMAT_VERSION, Projekt, auftrag_bauen
from sidecar.pixelschrift import text_rechtecke


def _projekt(formen: list[dict], hoehe: float = 10.0) -> dict:
    return {
        "format": FORMAT,
        "version": FORMAT_VERSION,
        "name": "Review2",
        "nur_eigene": True,
        "schublade": {
            "breite_mm": 300,
            "tiefe_mm": 300,
            "nutzhoehe_mm": 60,
            "boden_platte_mm": 3,
            "wandstaerke_mm": 2,
            "verbinder_spiel_mm": 0.2,
            "bauraum_mm": [250, 250, 250],
        },
        "eigene": [
            {
                "id": "E1",
                "name": "Review2",
                "hoehe_mm": hoehe,
                "boden_mm": 0,
                "auswertung_modus": "chronologisch",
                "formen": formen,
            }
        ],
    }


PLATTE = {"typ": "rechteck", "fid": "p", "x": 0, "y": 0, "b": 100, "t": 60, "z_mm": 0, "h_mm": 10, "loch": False}
AUFSATZ = {"typ": "rechteck", "fid": "a", "x": 0, "y": 0, "b": 10, "t": 10, "z_mm": 10, "h_mm": 10, "loch": False}


def _text(z: float, h: float, x: float = 10.0, y: float = 25.0) -> dict:
    return {
        "typ": "text", "fid": "t", "x": x, "y": y, "text": "FrohnLabs", "schrift_mm": 7,
        "loch": True, "operation": "abziehen", "z_mm": z, "h_mm": h,
    }


class GeometrieReview2Test(unittest.TestCase):
    def _export(self, formen: list[dict]):
        projekt = _projekt(formen)
        auftrag = auftrag_bauen(Projekt.from_dict(projekt))
        self.assertTrue(auftrag["ok"], auftrag.get("fehler"))
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        alles = baue_alles({"out_dir": tmp.name, "teile": auftrag["teile"]})
        return alles["teile"][0], projekt

    def _fehlertext(self, exp: dict) -> str:
        return " ".join(str(x) for x in (exp.get("fehler") or []))

    # --- Fehler 1: Ausschnitt auf Stufenkörper -------------------------------------------------
    def test_f1_ausschnitt_in_der_luft_auf_stufenkoerper_wird_abgelehnt(self):
        """Bisheriger Fehlerfall: Z=18 statt lokaler Oberfläche Z=10 -> Export meldete Erfolg ohne Ausschnitt."""
        cut = {"typ": "rechteck", "fid": "c", "x": 40, "y": 20, "b": 20, "t": 20, "z_mm": 18, "h_mm": 3,
               "loch": True, "operation": "abziehen"}
        exp, projekt = self._export([PLATTE, AUFSATZ, cut])
        self.assertFalse(exp["ok"], "Export darf nicht erfolgreich sein, wenn der Ausschnitt kein Material entfernt.")
        self.assertIn("Material", self._fehlertext(exp))
        vorschau = vorschau_bauen(projekt, ["E1"])
        self.assertFalse(vorschau["ok"])

    def test_f1_korrekter_ausschnitt_entfernt_800_mm3_im_step_und_stl(self):
        import Mesh
        import Part

        cut = {"typ": "rechteck", "fid": "c", "x": 40, "y": 20, "b": 20, "t": 20, "z_mm": 8, "h_mm": 3,
               "loch": True, "operation": "abziehen"}
        exp, _ = self._export([PLATTE, AUFSATZ, cut])
        self.assertTrue(exp["ok"], exp.get("fehler"))
        datei = exp["dateien"][0]
        step = Part.read(datei["step"])
        self.assertAlmostEqual(step.Volume, 60200.0, delta=5.0)
        self.assertEqual(len(step.Solids), 1)
        mesh = Mesh.Mesh(datei["stl"])
        self.assertAlmostEqual(mesh.Volume, 60200.0, delta=40.0)
        self.assertAlmostEqual(mesh.BoundBox.ZLength, 20.0, delta=0.1)

    # --- Fehler 2: Gravuren --------------------------------------------------------------------
    def test_f2_gravur_vollstaendig_im_stl_mit_erwartetem_volumen(self):
        import Mesh

        exp, _ = self._export([PLATTE, _text(9.4, 1.6)])
        self.assertTrue(exp["ok"], exp.get("fehler"))
        flaeche = sum(b * t for _x, _y, b, t in text_rechtecke("FrohnLabs", 10, 25, 7))
        erwartet = 60000.0 - flaeche * 0.6
        mesh = Mesh.Mesh(exp["dateien"][0]["stl"])
        self.assertTrue(mesh.isSolid())
        self.assertAlmostEqual(mesh.Volume, erwartet, delta=erwartet * 0.0015)

    def test_f2_gravur_vollstaendig_innerhalb_der_platte_wird_abgelehnt(self):
        """Start-Z = 6 mm, Höhe 1,6 mm in 10-mm-Platte: eingeschlossener Hohlraum statt Gravur."""
        exp, _ = self._export([PLATTE, _text(6.0, 1.6)])
        self.assertFalse(exp["ok"])
        self.assertIn("Gravur", self._fehlertext(exp))

    def test_f2_aussparung_vor_der_gravur_schneidet_buchstaben_weg(self):
        pocket = {"typ": "rechteck", "fid": "c", "x": 30, "y": 20, "b": 12, "t": 15, "z_mm": 5, "h_mm": 6,
                  "loch": True, "operation": "abziehen"}
        exp, _ = self._export([PLATTE, pocket, _text(9.4, 1.6)])
        self.assertFalse(exp["ok"])
        self.assertIn("Gravur", self._fehlertext(exp))

    def test_f2_aussparung_nach_der_gravur_entfernt_teile_der_gravur(self):
        pocket = {"typ": "rechteck", "fid": "c", "x": 30, "y": 20, "b": 12, "t": 15, "z_mm": 5, "h_mm": 6,
                  "loch": True, "operation": "abziehen"}
        exp, _ = self._export([PLATTE, _text(9.4, 1.6), pocket])
        self.assertFalse(exp["ok"])
        self.assertIn("Gravur", self._fehlertext(exp))

    def test_f2_flache_aussparung_nach_der_gravur_beschaedigt_schriftzug(self):
        """Flache 0,5-mm-Aussparung (Z=9,5..11,0) über einer 0,6-mm-Gravur (Z=9,4..10,0) entfernt Buchstabenwände."""
        flach = {"typ": "rechteck", "fid": "c_flach", "x": 27, "y": 22, "b": 12, "t": 15, "z_mm": 9.5, "h_mm": 1.5,
                 "loch": True, "operation": "abziehen"}
        exp, projekt = self._export([PLATTE, _text(9.4, 1.6), flach])
        self.assertFalse(exp["ok"], "Flache Aussparung in der Gravur darf beim Export nicht als gültig durchgehen.")
        self.assertIn("Gravur", self._fehlertext(exp))
        vorschau = vorschau_bauen(projekt, ["E1"])
        self.assertFalse(vorschau["ok"], "Auch die 3D-Vorschau muss die beschädigte Gravur als Fehler melden.")

    def test_f2_gravur_mit_danebenliegender_flacher_aussparung_bleibt_gueltig(self):
        """Gültige Gravur + separate flache Aussparung außerhalb des Schriftzugs funktionieren in Vorschau, STEP und STL."""
        import Mesh
        import Part

        flach_daneben = {"typ": "rechteck", "fid": "c_ok", "x": 10, "y": 5, "b": 12, "t": 15, "z_mm": 9.5, "h_mm": 1.5,
                         "loch": True, "operation": "abziehen"}
        exp, projekt = self._export([PLATTE, _text(9.4, 1.6), flach_daneben])
        self.assertTrue(exp["ok"], exp.get("fehler"))
        vorschau = vorschau_bauen(projekt, ["E1"])
        self.assertTrue(vorschau["ok"], vorschau.get("fehler"))
        flaeche = sum(b * t for _x, _y, b, t in text_rechtecke("FrohnLabs", 10, 25, 7))
        erwartet = 60000.0 - flaeche * 0.6 - (12.0 * 15.0 * 0.5)
        step = Part.read(exp["dateien"][0]["step"])
        self.assertAlmostEqual(step.Volume, erwartet, delta=5.0)
        mesh = Mesh.Mesh(exp["dateien"][0]["stl"])
        self.assertTrue(mesh.isSolid())
        self.assertAlmostEqual(mesh.Volume, erwartet, delta=erwartet * 0.0015)

    def test_f2_gravur_ueber_stufe_wird_abgelehnt(self):
        """Der Schriftzug läuft teilweise auf einen 5 mm höheren Aufsatz: keine ebene Trägerfläche."""
        stufe = {"typ": "rechteck", "fid": "s", "x": 40, "y": 0, "b": 60, "t": 60, "z_mm": 10, "h_mm": 5, "loch": False}
        exp, _ = self._export([PLATTE, stufe, _text(9.4, 1.6)])
        self.assertFalse(exp["ok"])
        self.assertIn("Gravur", self._fehlertext(exp))


if __name__ == "__main__":
    unittest.main()
