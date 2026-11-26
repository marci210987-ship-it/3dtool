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
    def test_altes_projekt_ohne_1_4_felder_laedt_kompatibel(self):
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "alt.cadstudio.json"
            daten = {
                **_leeres_projekt_dict(),
                "nur_eigene": True,
                "eigene": [
                    {
                        "id": "E1",
                        "name": "Alte Platte",
                        "hoehe_mm": 8,
                        "formen": [{"typ": "rechteck", "x": 0, "y": 0, "b": 40, "t": 30, "loch": False}],
                    }
                ],
            }
            pfad.write_text(json.dumps(daten), encoding="utf-8")
            p = projekt_laden(pfad)
            self.assertEqual(len(p.eigene), 1)
            self.assertEqual(p.eigene[0].z_mm, 0.0)
            self.assertTrue(p.eigene[0].sichtbar)
            self.assertEqual(p.eigene[0].gruppe_id, "")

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


if __name__ == "__main__":
    unittest.main()
