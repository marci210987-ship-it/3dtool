# -*- coding: utf-8 -*-
"""Flächenkonstruktion: Prüfung ohne FreeCAD und echte Körper mit FreeCAD 1.1.

Die Referenzfälle prüfen Volumen, Lage der Bohrungsachse und gültige Exportkörper.
"""

from __future__ import annotations

import math
import os
import tempfile
import unittest
from pathlib import Path

from sidecar.eigenteil import Eigenteil, eigenteil_pruefen
from sidecar.flaeche import basis_aus_normal, features_pruefen, invers_punkt, punkt_von_uv
from sidecar.layout import Projekt
from sidecar import drehung as dreh

ROOT = Path(__file__).resolve().parents[1]


def quader(**kw):
    return Eigenteil(
        id="E1",
        name="Körper",
        hoehe_mm=20,
        formen=[{"typ": "rechteck", "x": 0, "y": 0, "b": 60, "t": 40, "h_mm": 20, "z_mm": 0, "loch": False}],
        **kw,
    )


def ebene(ursprung, normal, u=None, v=None):
    if u is None or v is None:
        uu, vv, nn = basis_aus_normal(normal)
        u, v, normal = uu, vv, nn
    return {"ursprung": list(ursprung), "normal": list(normal), "u": list(u), "v": list(v)}


def feature(operation, kontur, flaeche, tiefe, umkehren=False, name="Fläche"):
    ursprung, normal, u, v = flaeche
    eintrag = {
        "id": name,
        "name": name,
        "operation": operation,
        "tiefe_mm": tiefe,
        "ebene": ebene(ursprung, normal, u, v),
        "kontur": kontur,
    }
    if umkehren:
        eintrag["umkehren"] = True
    return eintrag


def kreis(x, y, r):
    return {"typ": "kreis", "x": x, "y": y, "r": r}


def rechteck(x, y, b, t):
    return {"typ": "rechteck", "x": x, "y": y, "b": b, "t": t}


OBEN = ([30, 20, 20], [0, 0, 1], [1, 0, 0], [0, 1, 0])
VORN = ([30, 0, 10], [0, -1, 0], [1, 0, 0], [0, 0, 1])
RECHTS = ([60, 20, 10], [1, 0, 0], [0, 1, 0], [0, 0, 1])


class FlaecheRechnung(unittest.TestCase):
    def test_basis_und_inverse_drehung(self):
        u, v, n = basis_aus_normal((0, -math.sin(math.radians(20)), math.cos(math.radians(20))))
        self.assertAlmostEqual(u[0] * v[0] + u[1] * v[1] + u[2] * v[2], 0, places=6)
        kreuz = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        for i in range(3):
            self.assertAlmostEqual(kreuz[i], n[i], places=6)
        self.assertAlmostEqual(u[2], 0, places=6)
        d = {"schritte": [{"art": "euler", "x": 20, "y": 0, "z": 0, "drehpunkt": "mitte"}]}
        mitte = (30, 20, 10)
        punkt = (30, 20, 20)
        gedreht = dreh.punkt_drehen(d, punkt, mitte)
        zurueck = invers_punkt(d, gedreht, mitte)
        for i in range(3):
            self.assertAlmostEqual(zurueck[i], punkt[i], places=6)
        self.assertGreater(math.dist(gedreht, punkt), 1)

    def test_pruefung_auf_deutsch_und_alte_datei(self):
        self.assertEqual(features_pruefen(None, "Teil"), [])
        fehler = features_pruefen(
            [{"operation": "hinzufuegen", "tiefe_mm": 0.01, "ebene": ebene((0, 0, 0), (0, 0, 1)), "kontur": kreis(0, 0, 0.01)}],
            "Teil",
        )
        self.assertTrue(any("mindestens" in text for text in fehler))
        selbst = feature(
            "ausschneiden",
            {"typ": "polygon", "punkte": [[0, 0], [10, 0], [0, 10], [10, 10]]},
            OBEN,
            4,
        )
        self.assertTrue(any("schneidet sich selbst" in text for text in features_pruefen([selbst], "Teil")))
        teil = quader()
        self.assertEqual(eigenteil_pruefen(teil), [])
        teil.flaechen_features = [feature("ausschneiden", kreis(0, 0, 3), OBEN, 5)]
        self.assertEqual(eigenteil_pruefen(teil), [])
        roh = Projekt(nur_eigene=True, eigene=[teil]).to_dict()
        geladen = Projekt.from_dict(roh)
        self.assertEqual(geladen.eigene[0].flaechen_features[0]["kontur"]["r"], 3)
        ohne = Projekt.from_dict({"format": "cadstudio.projekt", "version": 2, "nur_eigene": True, "eigene": [{"id": "E9", "formen": []}]})
        self.assertEqual(ohne.eigene[0].flaechen_features, [])

    def test_uv_liegt_auf_der_ebene(self):
        flaeche = ebene((60, 20, 10), (1, 0, 0), (0, 1, 0), (0, 0, 1))
        punkt = punkt_von_uv(flaeche, 4, -3)
        self.assertAlmostEqual(punkt[0], 60, places=6)
        self.assertAlmostEqual(punkt[1], 24, places=6)
        self.assertAlmostEqual(punkt[2], 7, places=6)


def _freecad():
    from sidecar.detect_freecad import detect

    info = detect(os.environ.get("FREECADCMD") or None, probe=True)
    if not info.get("gefunden"):
        raise unittest.SkipTest("FreeCAD 1.1.x nicht verfügbar.")
    return info["pfad"]


def _export(teil: Eigenteil):
    from sidecar.engine import generiere

    pfad = _freecad()
    with tempfile.TemporaryDirectory() as tmp:
        res = generiere(Projekt(nur_eigene=True, eigene=[teil]), Path(tmp), freecad_pfad=pfad)
    return res


def _volumen(teil: Eigenteil) -> float:
    from sidecar.engine import generiere

    pfad = _freecad()
    with tempfile.TemporaryDirectory() as tmp:
        res = generiere(Projekt(nur_eigene=True, eigene=[teil]), Path(tmp), freecad_pfad=pfad)
        assert res["ok"], res.get("fehler")
        dateien = res["teile"][0]["dateien"][0]
        for schluessel in ("stl", "threemf", "step", "fcstd"):
            assert Path(dateien[schluessel]).is_file(), schluessel
        return float(dateien["solid"]["volume_mm3"])


def _netz(teil: Eigenteil) -> dict:
    from sidecar.engine import vorschau_bauen

    pfad = _freecad()
    res = vorschau_bauen(Projekt(nur_eigene=True, eigene=[teil]).to_dict(), [teil.id], pfad)
    assert res["ok"], res.get("fehler")
    return res["netze"][0]


def _punkte(netz: dict):
    roh = netz["punkte"]
    return [(roh[i], roh[i + 1], roh[i + 2]) for i in range(0, len(roh), 3)]


def _nahe_kreis(netz, ursprung, richtung, radius, entlang, tol=0.8) -> int:
    laenge = math.sqrt(sum(c * c for c in richtung)) or 1
    richtung = tuple(c / laenge for c in richtung)
    dz = float((netz.get("lage") or {}).get("dz") or 0)
    treffer = 0
    for punkt in _punkte(netz):
        relativ = (punkt[0] - ursprung[0], punkt[1] - ursprung[1], punkt[2] - dz - ursprung[2])
        achse = sum(relativ[i] * richtung[i] for i in range(3))
        radial_v = tuple(relativ[i] - achse * richtung[i] for i in range(3))
        radial = math.sqrt(sum(c * c for c in radial_v))
        if abs(achse - entlang) <= tol and abs(radial - radius) <= tol:
            treffer += 1
    return treffer


class FlaecheGeometrie(unittest.TestCase):
    def test_bohrung_auf_seitenflaeche(self):
        teil = quader(flaechen_features=[feature("ausschneiden", kreis(0, 0, 5), VORN, 15, name="Bohrung auf Fläche 1")])
        self.assertAlmostEqual(_volumen(teil), 60 * 40 * 20 - math.pi * 25 * 15, delta=0.5)

    def test_rechteckige_tasche_oben(self):
        teil = quader(flaechen_features=[feature("ausschneiden", rechteck(-10, -5, 20, 10), OBEN, 5, name="Tasche auf Fläche 1")])
        self.assertAlmostEqual(_volumen(teil), 60 * 40 * 20 - 20 * 10 * 5, delta=0.5)

    def test_aufbau_auf_seitenflaeche(self):
        teil = quader(flaechen_features=[feature("hinzufuegen", rechteck(-6, -4, 12, 8), RECHTS, 6, name="Aufbau auf Fläche 1")])
        self.assertAlmostEqual(_volumen(teil), 60 * 40 * 20 + 12 * 8 * 6, delta=0.5)

    def test_bohrung_senkrecht_auf_20_grad_flaeche(self):
        dreh3d = {"schritte": [{"art": "euler", "x": 20, "y": 0, "z": 0, "drehpunkt": "mitte"}]}
        bohrung = feature("ausschneiden", kreis(0, 0, 5), OBEN, 8, name="Bohrung auf Fläche 1")
        teil = quader(dreh3d=dreh3d, flaechen_features=[bohrung])
        self.assertAlmostEqual(_volumen(teil), 60 * 40 * 20 - math.pi * 25 * 8, delta=0.5)
        netz = _netz(teil)
        mitte = (30.0, 20.0, 10.0)
        ursprung = dreh.punkt_drehen(dreh3d, (30.0, 20.0, 20.0), mitte)
        richtung = dreh.punkt_drehen(dreh3d, (30.0, 20.0, 19.0), mitte)
        achse = tuple(richtung[i] - ursprung[i] for i in range(3))
        self.assertGreater(_nahe_kreis(netz, ursprung, achse, 5, 0), 4)
        self.assertGreater(_nahe_kreis(netz, ursprung, achse, 5, 8), 4)

    def test_mehrere_ausschnitte_auf_verschiedenen_flaechen(self):
        features = [
            feature("ausschneiden", rechteck(-10, -5, 20, 10), OBEN, 5, name="Tasche"),
            feature("ausschneiden", kreis(0, 0, 4), VORN, 12, name="Bohrung"),
        ]
        teil = quader(flaechen_features=features)
        self.assertAlmostEqual(_volumen(teil), 60 * 40 * 20 - 20 * 10 * 5 - math.pi * 16 * 12, delta=0.5)

    def test_koerper_frei_im_raum_speichern_und_export(self):
        dreh3d = {"schritte": [{"art": "euler", "x": 0, "y": 15, "z": -8, "drehpunkt": "mitte"}]}
        teil = quader(
            x_mm=30,
            y_mm=-12,
            z_mm=5,
            drehung=25,
            dreh3d=dreh3d,
            flaechen_features=[feature("ausschneiden", kreis(0, 0, 4), VORN, 10, name="Bohrung auf Fläche 1")],
        )
        roh = Projekt(nur_eigene=True, eigene=[teil]).to_dict()
        geladen = Projekt.from_dict(roh).eigene[0]
        self.assertEqual(geladen.x_mm, 30)
        self.assertEqual(geladen.drehung, 25)
        self.assertEqual(geladen.flaechen_features[0]["tiefe_mm"], 10)
        self.assertAlmostEqual(_volumen(geladen), 60 * 40 * 20 - math.pi * 16 * 10, delta=0.5)
        netz = _netz(geladen)
        self.assertIn("dreh_mitte", netz["lage"])
        self.assertGreater(abs(netz["bbox_mm"][0] - 0), 5)

    def test_richtung_umkehren_und_ungueltige_geometrie(self):
        daneben = feature("ausschneiden", kreis(80, 0, 3), OBEN, 5, name="Daneben")
        res = _export(quader(flaechen_features=[daneben]))
        self.assertFalse(res["ok"])
        text = " ".join(res.get("fehler") or [])
        self.assertIn("trifft den Körper nicht", text)
        umgekehrt = feature("ausschneiden", kreis(0, 0, 3), OBEN, 5, umkehren=True, name="Nach außen")
        res2 = _export(quader(flaechen_features=[umgekehrt]))
        self.assertFalse(res2["ok"])
        self.assertIn("trifft den Körper nicht", " ".join(res2.get("fehler") or []))

    def test_teil_drehen_nach_dem_feature_behaelt_das_volumen(self):
        bohrung = feature("ausschneiden", kreis(0, 0, 5), VORN, 15, name="Bohrung")
        ohne = _volumen(quader(flaechen_features=[bohrung]))
        mit = _volumen(quader(flaechen_features=[bohrung], dreh3d={"schritte": [{"art": "euler", "x": 0, "y": 30, "z": 0, "drehpunkt": "mitte"}]}))
        self.assertAlmostEqual(ohne, mit, delta=0.5)


if __name__ == "__main__":
    unittest.main()
