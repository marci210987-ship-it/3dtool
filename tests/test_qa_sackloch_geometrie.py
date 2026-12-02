# -*- coding: utf-8 -*-
"""B5-01/B5-02: Sackloch-Prüfung an der echten dreidimensionalen FreeCAD-Geometrie (Beta 6).

Verfahren: `fc_worker._sack_oeffnungen` (Öffnungen des entfernten Volumens außerhalb der Eintrittsseite) und
`fc_worker._sack_schritt` (spätere Operationen am Lochwerkzeug). Läuft nur mit FreeCAD 1.1.x (`FREECADCMD`).
"""

import math
import os
import tempfile
import unittest
from pathlib import Path

from sidecar.eigenteil import Eigenteil, eigenteil_pruefen
from sidecar.layout import Projekt

MELDUNG = "Das Sackloch würde das Bauteil durchbrechen."
R = 1.6585  # Ø 3,317 mm


def _freecad():
    from sidecar.detect_freecad import detect

    info = detect(os.environ.get("FREECADCMD") or None, probe=True)
    if not info.get("gefunden"):
        raise unittest.SkipTest("FreeCAD 1.1.x nicht verfügbar.")
    return info["pfad"]


def _bauen(formen, h=4.0, **kw):
    from sidecar.engine import generiere

    t = Eigenteil.from_dict({"id": "t1", "name": "T", "hoehe_mm": h, "boden_mm": 0, "anzahl": 1, "formen": formen, **kw})
    with tempfile.TemporaryDirectory() as tmp:
        res = generiere(Projekt(nur_eigene=True, eigene=[t]), Path(tmp), freecad_pfad=_freecad())
        if res.get("ok"):
            res["_volumen"] = float(res["teile"][0]["dateien"][0]["solid"]["volume_mm3"])
            res["_solid"] = res["teile"][0]["dateien"][0]["solid"]
    return res


def _text(res) -> str:
    return " ".join(res.get("fehler") or [])


def platte(b=61.0, t=43.0, h=4.0):
    return {"typ": "rechteck", "x": 0, "y": 0, "b": b, "t": t, "loch": False, "h_mm": h}


def tasche(x, y, b, t, z=0.0, h=2.5):
    return {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t, "z_mm": z, "h_mm": h, "loch": True}


def sack(x=30.0, y=21.5, r=R, z=2.0, h=3.0):
    return {"typ": "kreis", "x": x, "y": y, "r": r, "z_mm": z, "h_mm": h, "loch": True, "sackloch": True}


class SacklochGeometrie(unittest.TestCase):
    """Anforderungsänderung 0.9.4-beta.8: Die Endkörperprüfung des Sacklochs ist abgeschaltet.

    Der Anwender entscheidet selbst, ob sich Bohrungen und Ausschnitte überschneiden. Fälle, die bis beta.7 als Durchbruch
    abgelehnt wurden (Tiefe über der Materialdicke, Tasche unter dem Loch, Überhang, Gegenbohrung, Querbohrung), müssen jetzt
    exportierbar sein und dabei maßtreu sein: ein gültiger einzelner Volumenkörper, dessen Volumen zwischen dem Plattenvolumen
    minus der Summe aller Werkzeugvolumina (alle überschneidungsfrei) und minus dem größten Werkzeugvolumen (alle ineinander)
    liegt. Exakte Sollvolumina mit unabhängiger FreeCAD-Rechnung: `tests/test_sackloch_native.py`. Der Prüfcode selbst bleibt
    erhalten und wird in `tests/test_sackloch_matrix_native.py` weiter direkt getestet.
    """

    PLATTE = 61 * 43 * 4.0
    HOLE2 = math.pi * R * R * 2.0

    def assertExportiert(self, res, werkzeuge, platte=PLATTE, strikt_ueberlappt=False):
        """Export gelungen, ein gültiger Solid, Volumen zwischen den Schranken aus den Werkzeugvolumina."""
        self.assertTrue(res["ok"], _text(res))
        self.assertTrue(res["_solid"]["valid"])
        self.assertEqual(res["_solid"]["solids"], 1)
        unten = platte - sum(werkzeuge)
        oben = platte - max(werkzeuge)
        self.assertGreaterEqual(res["_volumen"], unten - 1e-6)
        self.assertLessEqual(res["_volumen"], oben + 1e-6)
        if strikt_ueberlappt:
            self.assertGreater(res["_volumen"], unten + 1e-6, "Werkzeuge überschneiden sich: es wird weniger als die Summe entfernt")

    def test_gueltiges_sackloch_volumen(self):
        res = _bauen([platte(), sack()])
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * R * R * 2.0, delta=1e-6)

    def test_tiefe_gleich_oder_groesser_als_material_ist_durchgangsbohrung(self):
        for tiefe in (4.0, 4.0001, 5.5):
            res = _bauen([platte(), sack(z=max(0.0, 4.0 - tiefe), h=tiefe + 1)])
            self.assertTrue(res["ok"], _text(res))
            self.assertAlmostEqual(res["_volumen"], self.PLATTE - math.pi * R * R * 4.0, delta=1e-6)

    def test_versetzte_tasche_unter_dem_loch(self):
        res = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), sack()])
        self.assertExportiert(res, [4 * 5 * 2.5, self.HOLE2], strikt_ueberlappt=True)

    def test_tasche_ueberschneidet_loch_in_anderen_richtungen(self):
        x, y = 30.0, 21.5
        for pos in ((x - 2.0, y), (x, y + 2.0), (x, y - 2.0)):
            res = _bauen([platte(), tasche(pos[0] - 0.5, pos[1] - 0.5, 1.0, 1.0, h=2.5), sack(x=x, y=y)])
            self.assertExportiert(res, [1.0 * 1.0 * 2.5, self.HOLE2], strikt_ueberlappt=True)

    def test_loch_schneidet_vorhandene_bohrung(self):
        bohrung = {"typ": "kreis", "x": 32.4, "y": 21.5, "r": 1.0, "loch": True}
        res = _bauen([platte(), bohrung, sack()])
        self.assertExportiert(res, [math.pi * 1.0 ** 2 * 4.0, self.HOLE2], strikt_ueberlappt=True)

    def test_tasche_knapp_ausserhalb_exakt(self):
        # Lochrand bei x = 31,6585; Tasche beginnt 0,0115 mm weiter außen: keine Überschneidung, Volumen exakt
        res = _bauen([platte(), tasche(31.67, 19.0, 4.0, 5.0), sack()])
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - 4 * 5 * 2.5 - self.HOLE2, delta=1e-6)

    def test_sehr_duenner_boden_und_duenne_wand(self):
        for rest in (0.05, 0.01, 0.002):
            res = _bauen([platte(), sack(z=rest, h=4.0 - rest + 1)])
            self.assertTrue(res["ok"], "Boden %s: %s" % (rest, _text(res)))
            self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * R * R * (4.0 - rest), delta=1e-6)
        res = _bauen([platte(), tasche(31.6685, 19.0, 4.0, 5.0), sack()])
        self.assertTrue(res["ok"], _text(res))

    def test_gedrehtes_sackloch_und_gedrehtes_bauteil(self):
        dreh = {"schritte": [{"art": "euler", "x": 10, "y": 0, "z": 0, "drehpunkt": "punkt", "p": [30, 21.5, 16.5]}]}
        g = sack(z=12.0, h=9.0)
        g["dreh3d"] = dreh
        gut = _bauen([platte(h=20), g], h=20)
        self.assertTrue(gut["ok"], _text(gut))
        g2 = sack(z=0.0, h=21.0)  # gekipptes Loch über die ganze Höhe: zulässig (Anwender entscheidet), Solid gültig
        g2["dreh3d"] = dreh
        tief = _bauen([platte(h=20), g2], h=20)
        self.assertTrue(tief["ok"], _text(tief))
        self.assertTrue(tief["_solid"]["valid"] and tief["_solid"]["solids"] == 1)
        self.assertLess(tief["_volumen"], 61 * 43 * 20.0)
        # Bauteil insgesamt gedreht: gleiche Entscheidung, gleiches Volumen (auch mit Tasche unter dem Loch)
        dreh_teil = {"schritte": [{"art": "euler", "x": 0, "y": 30, "z": 20, "drehpunkt": "mitte"}]}
        gerade = _bauen([platte(), sack()])
        gedreht = _bauen([platte(), sack()], dreh3d=dreh_teil)
        self.assertTrue(gedreht["ok"], _text(gedreht))
        self.assertAlmostEqual(gedreht["_volumen"], gerade["_volumen"], delta=1e-4)
        mit = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), sack()])
        mit_gedreht = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), sack()], dreh3d=dreh_teil)
        self.assertTrue(mit["ok"] and mit_gedreht["ok"])
        self.assertAlmostEqual(mit_gedreht["_volumen"], mit["_volumen"], delta=1e-4)

    def test_seitliches_sackloch(self):
        def seite(tiefe, tiefen_tasche=None):
            formen = [platte()]
            if tiefen_tasche:
                formen.append(tasche(40.0, 18.0, 6.0, 6.0, z=0.0, h=4.0))
            sl = {"seite": "links", "art": "rund", "pos_mm": 21.5, "z_mm": 2.0, "d_mm": 2.0, "tiefe_mm": tiefe, "sackloch": True}
            return _bauen(formen, seitenloecher=[sl])

        flaeche = math.pi * 1.0 ** 2
        res = seite(30.0)
        self.assertAlmostEqual(res["_volumen"], self.PLATTE - flaeche * 30.0, delta=1e-4)
        durch = seite(61.0)  # Tiefe gleich der Plattenbreite: Querbohrung durch das ganze Teil
        self.assertTrue(durch["ok"], _text(durch))
        self.assertAlmostEqual(durch["_volumen"], self.PLATTE - flaeche * 61.0, delta=1e-4)
        # Bohrung von links trifft die Tasche (X 40 bis 46): zulässige Überschneidung
        mit = seite(41.0, True)
        self.assertTrue(mit["ok"], _text(mit))
        self.assertTrue(mit["_solid"]["valid"] and mit["_solid"]["solids"] == 1)
        self.assertTrue(seite(39.9, True)["ok"])

    def test_massaenderung_des_grundkoerpers(self):
        self.assertTrue(_bauen([platte(b=61), sack()])["ok"])
        # Platte schmaler: das Loch (X 28,3 bis 31,7) ragt über die Kante hinaus (halbe Bohrung bleibt als Kerbe)
        schmal = _bauen([platte(b=30.5), sack()])
        self.assertTrue(schmal["ok"], _text(schmal))
        self.assertTrue(schmal["_solid"]["valid"] and schmal["_solid"]["solids"] == 1)
        self.assertLess(schmal["_volumen"], 30.5 * 43 * 4.0)
        # niedrigere Platte: Lochboden (z = 2) liegt über der Oberkante, das Loch trifft kein Material mehr:
        # weiterhin Fehler der allgemeinen Abtragsprüfung („berührt den Körper nicht“), nicht der Sacklochprüfung
        res = _bauen([platte(h=1.5), sack()], h=1.5)
        self.assertFalse(res["ok"], res)
        self.assertNotIn(MELDUNG, _text(res))

    def test_spaeter_angelegter_ausschnitt_unter_dem_loch(self):
        # Reihenfolge: Platte, Sackloch, dann Tasche der Unterseite unter dem Lochrand: zulässig, gleiches Ergebnis wie vorher
        nachher = _bauen([platte(), sack(), tasche(31.0, 19.0, 4.0, 5.0)])
        vorher = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), sack()])
        self.assertTrue(nachher["ok"] and vorher["ok"], _text(nachher) + _text(vorher))
        self.assertAlmostEqual(nachher["_volumen"], vorher["_volumen"], delta=1e-6)
        ok = _bauen([platte(), sack(), tasche(5.0, 5.0, 4.0, 5.0)])
        self.assertTrue(ok["ok"], _text(ok))

    def test_spaeteres_seitenloch_schneidet_das_sackloch(self):
        sl = {"seite": "vorne", "art": "rund", "pos_mm": 30.0, "z_mm": 2.5, "d_mm": 1.5, "tiefe_mm": 25.0}
        res = _bauen([platte(), sack(y=21.5)], seitenloecher=[sl])
        self.assertExportiert(res, [math.pi * 0.75 ** 2 * 25.0, self.HOLE2], strikt_ueberlappt=True)

    def test_bewusste_durchgangsbohrung_funktioniert(self):
        res = _bauen([platte(), {"typ": "kreis", "x": 30, "y": 21.5, "r": R, "loch": True}])
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * R * R * 4, delta=1e-6)
        ohne = sack()
        ohne.pop("sackloch")
        ohne.update(z=0.0, h=9.0)
        self.assertTrue(_bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), ohne])["ok"])

    def test_altprojekt_ohne_marker_bleibt_unveraendert(self):
        ohne = sack()
        ohne.pop("sackloch")
        mit = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), sack()])
        alt = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), ohne])
        self.assertTrue(alt["ok"], _text(alt))
        self.assertAlmostEqual(alt["_volumen"], mit["_volumen"], delta=1e-9)


class SacklochUnvollstaendig(unittest.TestCase):
    """B5-02: Fehlende Lochtiefe/Z-Position darf nie zur Durchgangsbohrung werden."""

    def _form(self, **felder):
        f = sack()
        for k, v in felder.items():
            if v is None:
                f.pop(k, None)
            else:
                f[k] = v
        return f

    def test_leere_felder_export_gesperrt(self):
        for felder in ({"h_mm": None}, {"z_mm": None}, {"h_mm": None, "z_mm": None}, {"h_mm": ""}, {"z_mm": ""}, {"h_mm": 0}, {"h_mm": "abc"}):
            res = _bauen([platte(), self._form(**felder)])
            self.assertFalse(res["ok"], felder)
            if felder.get("h_mm") not in (0, "abc"):  # Tiefe 0 und Text meldet schon die allgemeine Prüfung
                self.assertIn("Sackloch ist unvollständig", _text(res), felder)
                self.assertIn("Lochtiefe", _text(res))

    def test_speichern_und_wiederoeffnen_ohne_fallbacks(self):
        f = self._form(h_mm=None, z_mm=None)
        t = Eigenteil.from_dict({"id": "t", "name": "T", "hoehe_mm": 4, "boden_mm": 0, "anzahl": 1, "formen": [platte(), f]})
        d = t.to_dict()
        zweite = d["formen"][1]
        self.assertTrue(zweite.get("sackloch"))
        self.assertNotIn("h_mm", zweite)
        self.assertNotIn("z_mm", zweite)
        # Der Zustand bleibt beim Wiederöffnen unverändert und der Export meldet ihn (Worker), kein Fallback auf Durchgang
        t2 = Eigenteil.from_dict(d)
        self.assertEqual(t2.to_dict()["formen"][1], zweite)
        res = _bauen(d["formen"])
        self.assertFalse(res["ok"])
        self.assertIn("Sackloch ist unvollständig", _text(res))

    def test_vollstaendiges_sackloch_ist_gueltig(self):
        t = Eigenteil.from_dict({"id": "t", "name": "T", "hoehe_mm": 4, "boden_mm": 0, "anzahl": 1, "formen": [platte(), sack()]})
        self.assertEqual(eigenteil_pruefen(t), [])


if __name__ == "__main__":
    unittest.main()
