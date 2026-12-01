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
    def assertAbgelehnt(self, res, teil=MELDUNG):
        self.assertFalse(res["ok"], res)
        self.assertIn(teil, _text(res))

    def test_gueltiges_sackloch_volumen(self):
        res = _bauen([platte(), sack()])
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * R * R * 2.0, delta=1e-6)

    def test_tiefe_gleich_oder_groesser_als_material(self):
        for tiefe in (4.0, 4.0001, 5.5):
            self.assertAbgelehnt(_bauen([platte(), sack(z=max(0.0, 4.0 - tiefe), h=tiefe + 1)]))

    def test_versetzte_tasche_unter_dem_loch_nicht_auf_der_achse(self):
        # Codex-Fall B5-01: Achse trifft Material, der Lochrand liegt über einer Tasche der Unterseite.
        res = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), sack()])
        self.assertAbgelehnt(res)
        self.assertIn("Form 3", _text(res))

    def test_durchbruch_ausserhalb_der_achse_andere_richtungen(self):
        for x, y in ((30.0, 21.5), (30.0, 21.5)):
            for pos in ((x - 2.0, y), (x, y + 2.0), (x, y - 2.0)):
                res = _bauen([platte(), tasche(pos[0] - 0.5, pos[1] - 0.5, 1.0, 1.0, h=2.5), sack(x=x, y=y)])
                self.assertAbgelehnt(res)

    def test_durchbruch_in_vorhandene_bohrung(self):
        bohrung = {"typ": "kreis", "x": 32.4, "y": 21.5, "r": 1.0, "loch": True}
        self.assertAbgelehnt(_bauen([platte(), bohrung, sack()]))

    def test_tasche_knapp_ausserhalb_ohne_durchbruch(self):
        # Lochrand bei x = 31,6585; Tasche beginnt 0,0115 mm weiter außen.
        res = _bauen([platte(), tasche(31.67, 19.0, 4.0, 5.0), sack()])
        self.assertTrue(res["ok"], _text(res))
        soll = 61 * 43 * 4 - 4 * 5 * 2.5 - math.pi * R * R * 2.0
        self.assertAlmostEqual(res["_volumen"], soll, delta=1e-6)

    def test_sehr_duenner_boden_und_duenne_wand(self):
        for rest in (0.05, 0.01, 0.002):
            res = _bauen([platte(), sack(z=rest, h=4.0 - rest + 1)])
            self.assertTrue(res["ok"], "Boden %s: %s" % (rest, _text(res)))
            self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * R * R * (4.0 - rest), delta=1e-6)
        # dünne Seitenwand: 0,01 mm zwischen Loch und Tasche
        res = _bauen([platte(), tasche(31.6685, 19.0, 4.0, 5.0), sack()])
        self.assertTrue(res["ok"], _text(res))

    def test_gedrehtes_sackloch_und_gedrehtes_bauteil(self):
        dreh = {"schritte": [{"art": "euler", "x": 10, "y": 0, "z": 0, "drehpunkt": "punkt", "p": [30, 21.5, 16.5]}]}
        g = sack(z=12.0, h=9.0)
        g["dreh3d"] = dreh
        self.assertTrue(_bauen([platte(h=20), g], h=20)["ok"])
        g2 = sack(z=0.0, h=21.0)
        g2["dreh3d"] = dreh
        self.assertAbgelehnt(_bauen([platte(h=20), g2], h=20))
        # Bauteil insgesamt gedreht: gleiche Entscheidung, gleiches Volumen
        gerade = _bauen([platte(), sack()])
        gedreht = _bauen([platte(), sack()], dreh3d={"schritte": [{"art": "euler", "x": 0, "y": 30, "z": 20, "drehpunkt": "mitte"}]})
        self.assertTrue(gedreht["ok"], _text(gedreht))
        self.assertAlmostEqual(gedreht["_volumen"], gerade["_volumen"], delta=1e-4)
        self.assertAbgelehnt(_bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), sack()],
                                    dreh3d={"schritte": [{"art": "euler", "x": 0, "y": 30, "z": 20, "drehpunkt": "mitte"}]}))

    def test_seitliches_sackloch(self):
        def seite(tiefe, tiefen_tasche=None):
            formen = [platte()]
            if tiefen_tasche:
                formen.append(tasche(40.0, 18.0, 6.0, 6.0, z=0.0, h=4.0))
            sl = {"seite": "links", "art": "rund", "pos_mm": 21.5, "z_mm": 2.0, "d_mm": 2.0, "tiefe_mm": tiefe, "sackloch": True}
            return _bauen(formen, seitenloecher=[sl])

        self.assertTrue(seite(30.0)["ok"])
        self.assertAbgelehnt(seite(61.0), "Das Sackloch")
        # Bohrung von links endet in einer Tasche (X 40 bis 46): bei Tiefe 41 durchbricht sie
        self.assertAbgelehnt(seite(41.0, True))
        self.assertTrue(seite(39.9, True)["ok"])

    def test_nachtraegliche_massaenderung_des_grundkoerpers(self):
        self.assertTrue(_bauen([platte(b=61), sack()])["ok"])
        # Platte wird schmaler: das Loch (X 28,3 bis 31,7) ragt über die Kante hinaus
        self.assertAbgelehnt(_bauen([platte(b=30.5), sack()]))
        # niedrigere Platte: Lochboden (z = 2) liegt über der Oberkante, das Loch trifft kein Material mehr
        res = _bauen([platte(h=1.5), sack()], h=1.5)
        self.assertFalse(res["ok"], res)

    def test_spaeter_angelegter_ausschnitt_oeffnet_das_sackloch(self):
        # Reihenfolge: Platte, Sackloch, dann Tasche der Unterseite unter dem Lochrand
        res = _bauen([platte(), sack(), tasche(31.0, 19.0, 4.0, 5.0)])
        self.assertAbgelehnt(res)
        self.assertIn("Form 2", _text(res))
        # Tasche weit weg vom Loch bleibt erlaubt
        ok = _bauen([platte(), sack(), tasche(5.0, 5.0, 4.0, 5.0)])
        self.assertTrue(ok["ok"], _text(ok))

    def test_spaeteres_seitenloch_oeffnet_das_sackloch(self):
        sl = {"seite": "vorne", "art": "rund", "pos_mm": 30.0, "z_mm": 2.5, "d_mm": 1.5, "tiefe_mm": 25.0}
        self.assertAbgelehnt(_bauen([platte(), sack(y=21.5)], seitenloecher=[sl]))

    def test_bewusste_durchgangsbohrung_funktioniert(self):
        res = _bauen([platte(), {"typ": "kreis", "x": 30, "y": 21.5, "r": R, "loch": True}])
        self.assertTrue(res["ok"], _text(res))
        self.assertAlmostEqual(res["_volumen"], 61 * 43 * 4 - math.pi * R * R * 4, delta=1e-6)
        # Durchgang mit Tiefe weit über der Platte, ohne Marker
        ohne = sack()
        ohne.pop("sackloch")
        ohne.update(z=0.0, h=9.0)
        self.assertTrue(_bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), ohne])["ok"])

    def test_altprojekt_ohne_marker_bleibt_unveraendert(self):
        ohne = sack()
        ohne.pop("sackloch")
        res = _bauen([platte(), tasche(31.0, 19.0, 4.0, 5.0), ohne])
        self.assertTrue(res["ok"], _text(res))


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
