import tempfile
import unittest
from pathlib import Path

from sidecar.engine import vorschau_bauen
from sidecar.fc_worker import baue_teil
from sidecar.layout import (
    FORMAT,
    FORMAT_VERSION,
    Projekt,
    auftrag_bauen,
    projekt_laden,
    projekt_speichern,
)


class UsbOrganizerRegressionsTest(unittest.TestCase):
    def _base(self, eigene: list[dict]) -> dict:
        return {
            "format": FORMAT,
            "version": FORMAT_VERSION,
            "name": "USB_Organizer_Test",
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
            "eigene": eigene,
        }

    def test_verrundung_fehler_meldet_klar_und_andere_schritte_bleiben_nach_deaktivierung_intakt(self):
        """Fehlgeschlagene Verrundung liefert klare Meldung; Deaktivieren erhält übrige Verrundungen."""
        p = self._base([
            {
                "id": "E1",
                "name": "Organizer",
                "hoehe_mm": 12,
                "boden_mm": 0,
                "auswertung_modus": "chronologisch",
                "formen": [
                    {"typ": "rechteck", "fid": "g1", "x": 0, "y": 0, "b": 40, "t": 30, "z_mm": 0, "h_mm": 12, "loch": False},
                ],
                "kanten_ops": [
                    {
                        "id": "k1",
                        "name": "Verrundung 1",
                        "art": "rund",
                        "wert_mm": 2.0,
                        "aktiv": True,
                        "kanten": [{"id": "e1", "p1": [0, 0, 12], "p2": [40, 0, 12], "mitte": [20, 0, 12], "laenge": 40, "richtung": [1, 0, 0]}],
                    },
                    {
                        "id": "k5",
                        "name": "Verrundung 5",
                        "art": "rund",
                        "wert_mm": 25.0,  # Unmöglich großer Radius auf 12mm Höhe
                        "aktiv": True,
                        "kanten": [{"id": "e2", "p1": [0, 30, 12], "p2": [40, 30, 12], "mitte": [20, 30, 12], "laenge": 40, "richtung": [1, 0, 0]}],
                    },
                ],
            }
        ])
        r_err = vorschau_bauen(p, ["E1"])
        self.assertFalse(r_err["ok"])
        self.assertTrue(any("Verrundung 5" in f for f in r_err["fehler"]), r_err["fehler"])

        # Verrundung 5 deaktivieren: Verrundung 1 bleibt aktiv und exportierbar
        p["eigene"][0]["kanten_ops"][1]["aktiv"] = False
        r_ok = vorschau_bauen(p, ["E1"])
        self.assertTrue(r_ok["ok"], r_ok.get("fehler"))
        self.assertLess(r_ok["netze"][0]["volumen_mm3"], 40 * 30 * 12)

    def test_text_frohnlabs_gravur_und_erhaben_persistenz_und_stl_export(self):
        """Text 'FrohnLabs' (7 mm, 0.6 mm Gravur & erhaben) bleibt beim Speichern/Laden und im STL-Export erhalten."""
        p = self._base([
            {
                "id": "E1",
                "name": "USB_Text",
                "hoehe_mm": 10,
                "boden_mm": 0,
                "auswertung_modus": "chronologisch",
                "formen": [
                    {"typ": "rechteck", "fid": "g1", "x": 0, "y": 0, "b": 100, "t": 60, "z_mm": 0, "h_mm": 10, "loch": False},
                    {"typ": "text", "fid": "t1", "x": 10, "y": 25, "text": "FrohnLabs", "schrift_mm": 7, "loch": True, "operation": "abziehen", "z_mm": 9.4, "h_mm": 1.6},
                ],
            }
        ])
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "text_gravur.cadstudio.json"
            projekt_speichern(Projekt.from_dict(p), pfad)
            geladen = projekt_laden(pfad)
            self.assertEqual(geladen.eigene[0].formen[1]["text"], "FrohnLabs")

            auftrag = auftrag_bauen(geladen)
            exp = baue_teil(auftrag["teile"][0], Path(tmp))
            self.assertTrue(exp["ok"], exp.get("fehler"))
            import Mesh

            m = Mesh.Mesh(exp["dateien"][0]["stl"])
            self.assertTrue(m.isSolid())
            # Gravur entfernt ~88.6 mm3 gegenüber 60000 mm3
            self.assertLess(m.Volume, 59950.0)
            self.assertGreater(m.Volume, 59800.0)

            # Erhabener Text: fügt ~88.6 mm3 hinzu
            p_erhaben = self._base([
                {
                    "id": "E2",
                    "name": "USB_Text_Erhaben",
                    "hoehe_mm": 10,
                    "boden_mm": 0,
                    "auswertung_modus": "chronologisch",
                    "formen": [
                        {"typ": "rechteck", "fid": "g1", "x": 0, "y": 0, "b": 100, "t": 60, "z_mm": 0, "h_mm": 10, "loch": False},
                        {"typ": "text", "fid": "t2", "x": 10, "y": 25, "text": "FrohnLabs", "schrift_mm": 7, "loch": False, "operation": "vereinigen", "z_mm": 10.0, "h_mm": 0.6},
                    ],
                }
            ])
            auftrag2 = auftrag_bauen(Projekt.from_dict(p_erhaben))
            exp2 = baue_teil(auftrag2["teile"][0], Path(tmp))
            self.assertTrue(exp2["ok"], exp2.get("fehler"))
            m2 = Mesh.Mesh(exp2["dateien"][0]["stl"])
            self.assertTrue(m2.isSolid())
            self.assertGreater(m2.Volume, 60050.0)

    def test_text_gravur_in_luft_meldet_verstaendlichen_fehler(self):
        """Eine Text-Gravur ohne Kontakt zur Oberfläche darf nicht stillschweigend verschwinden."""
        p = self._base([
            {
                "id": "E1",
                "name": "USB_Text_Luft",
                "hoehe_mm": 10,
                "boden_mm": 0,
                "auswertung_modus": "chronologisch",
                "formen": [
                    {"typ": "rechteck", "fid": "g1", "x": 0, "y": 0, "b": 100, "t": 60, "z_mm": 0, "h_mm": 10, "loch": False},
                    {"typ": "text", "fid": "t1", "x": 10, "y": 25, "text": "FrohnLabs", "schrift_mm": 7, "loch": True, "operation": "abziehen", "z_mm": 15.0, "h_mm": 1.6},
                ],
            }
        ])
        r = vorschau_bauen(p, ["E1"])
        self.assertFalse(r["ok"])
        self.assertTrue(any("FrohnLabs" in f or "Gravur" in f for f in r["fehler"]), r["fehler"])

    def test_text_teilweise_ausserhalb_flaeche_meldet_fehler(self):
        """Eine Text-Gravur, die teilweise über den Rand hinausragt, wird als unvollständig gemeldet."""
        p = self._base([
            {
                "id": "E1",
                "name": "USB_Text_Rand",
                "hoehe_mm": 10,
                "boden_mm": 0,
                "auswertung_modus": "chronologisch",
                "formen": [
                    {"typ": "rechteck", "fid": "g1", "x": 0, "y": 0, "b": 100, "t": 60, "z_mm": 0, "h_mm": 10, "loch": False},
                    {"typ": "text", "fid": "t1", "x": 95, "y": 25, "text": "FrohnLabs", "schrift_mm": 7, "loch": True, "operation": "abziehen", "z_mm": 9.4, "h_mm": 1.6},
                ],
            }
        ])
        r = vorschau_bauen(p, ["E1"])
        self.assertFalse(r["ok"])
        self.assertTrue(any("FrohnLabs" in f or "hinaus" in f for f in r["fehler"]), r["fehler"])

    def test_quader_ausschnitt_behalt_position_und_abmessungen_beim_export(self):
        """Mittiger Quader-Ausschnitt (Tasche) behält Position, Tiefe und Abmessungen im Export."""
        p = self._base([
            {
                "id": "E1",
                "name": "USB_Tasche",
                "hoehe_mm": 12,
                "boden_mm": 0,
                "auswertung_modus": "chronologisch",
                "formen": [
                    {"typ": "rechteck", "fid": "g1", "x": 0, "y": 0, "b": 80, "t": 50, "z_mm": 0, "h_mm": 12, "loch": False},
                    {"typ": "rechteck", "fid": "q_cut", "x": 30, "y": 15, "b": 20, "t": 20, "z_mm": 7, "h_mm": 6, "loch": True, "operation": "abziehen"},
                ],
            }
        ])
        with tempfile.TemporaryDirectory() as tmp:
            auftrag = auftrag_bauen(Projekt.from_dict(p))
            exp = baue_teil(auftrag["teile"][0], Path(tmp))
            self.assertTrue(exp["ok"], exp.get("fehler"))
            import Part

            shape = Part.read(exp["dateien"][0]["step"])
            # 80*50*12 - 20*20*5 = 48000 - 2000 = 46000 mm3
            self.assertAlmostEqual(shape.Volume, 46000.0, delta=5.0)


if __name__ == "__main__":
    unittest.main()
