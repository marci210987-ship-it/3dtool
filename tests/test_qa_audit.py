import base64
import json
import math
import struct
import tempfile
import unittest
import zipfile
from pathlib import Path
import xml.etree.ElementTree as ET

from sidecar.engine import FreeCADSession, vorschau_bauen, _vorschau_schliessen
from sidecar.fc_worker import baue_alles, baue_teil
from sidecar.layout import (
    FORMAT,
    FORMAT_VERSION,
    Projekt,
    auftrag_bauen,
    projekt_laden,
    projekt_speichern,
)


def _make_box_stl_b64(x0=0.0, y0=0.0, z0=0.0, x1=20.0, y1=20.0, z1=10.0) -> str:
    pts = [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    ]
    faces = [
        (0, 2, 1), (0, 3, 2),
        (4, 5, 6), (4, 6, 7),
        (0, 1, 5), (0, 5, 4),
        (1, 2, 6), (1, 6, 5),
        (2, 3, 7), (2, 7, 6),
        (3, 0, 4), (3, 4, 7),
    ]
    tris = b"".join(
        struct.pack("<3f3f3f3fH", 0.0, 0.0, 1.0, *pts[a], *pts[b], *pts[c], 0)
        for a, b, c in faces
    )
    raw = b"qa_stl" + b"\x00" * 74 + struct.pack("<I", len(faces)) + tris
    return base64.b64encode(raw).decode("ascii")


def _threemf_mesh_bounds(pfad: Path) -> list[tuple[str, list[float]]]:
    """Extrahiert Objekt-IDs und Vertex-Bounding-Boxes aus einer 3MF-Datei."""
    ns = {"m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"}
    out = []
    with zipfile.ZipFile(pfad, "r") as zf:
        root = ET.fromstring(zf.read("3D/3dmodel.model"))
        for obj in root.findall(".//m:object", ns):
            xs, ys, zs = [], [], []
            for v in obj.findall(".//m:vertex", ns):
                xs.append(float(v.attrib["x"]))
                ys.append(float(v.attrib["y"]))
                zs.append(float(v.attrib["z"]))
            if xs:
                out.append((
                    obj.attrib.get("name", obj.attrib.get("id", "")),
                    [min(xs), min(ys), min(zs), max(xs), max(ys), max(zs)],
                ))
    return out


class QAGeometryAndStressAuditTest(unittest.TestCase):
    def _base_projekt(self, eigene: list[dict], **extra) -> dict:
        d = {
            "format": FORMAT,
            "version": FORMAT_VERSION,
            "name": "QA_Audit",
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
        d.update(extra)
        return d

    def test_stl_step_3mf_reimport_geometrie_komplett(self):
        """Re-importiert exportierte STL, STEP und 3MF mit FreeCAD und prüft Volumen, BBox und Solids."""
        import Mesh
        import Part

        # 60x40x12 Platte mit 10mm Durchgangsbohrung + 20x20x8 Aufsatz (z=12..20)
        # Erwartetes Volumen: 60*40*12 - pi*5^2*12 + 20*20*8 = 28800 - 942.478 + 3200 = 31057.52 mm3
        daten = self._base_projekt([
            {
                "id": "QA1",
                "name": "Pruefkoerper",
                "hoehe_mm": 12,
                "boden_mm": 0,
                "auswertung_modus": "chronologisch",
                "formen": [
                    {"typ": "rechteck", "fid": "b1", "x": 0, "y": 0, "b": 60, "t": 40, "z_mm": 0, "h_mm": 12, "loch": False},
                    {"typ": "kreis", "fid": "h1", "x": 15, "y": 20, "r": 5, "z_mm": 0, "h_mm": 12, "loch": True, "operation": "abziehen"},
                    {"typ": "rechteck", "fid": "a1", "x": 35, "y": 10, "b": 20, "t": 20, "z_mm": 12, "h_mm": 8, "loch": False, "operation": "vereinigen"},
                ],
            }
        ])
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            p_pfad = out_dir / "qa.cadstudio.json"
            projekt_speichern(Projekt.from_dict(daten), p_pfad)
            geladen = projekt_laden(p_pfad)
            auftrag = auftrag_bauen(geladen)
            self.assertTrue(auftrag["ok"], auftrag.get("fehler"))

            exp = baue_teil(auftrag["teile"][0], out_dir)
            self.assertTrue(exp["ok"], exp.get("fehler"))
            d = exp["dateien"][0]

            # 1. STEP re-import
            step_shape = Part.read(d["step"])
            self.assertTrue(step_shape.isValid())
            self.assertEqual(len(step_shape.Solids), 1)
            self.assertAlmostEqual(step_shape.Volume, 31057.52, delta=5.0)
            sbb = step_shape.BoundBox
            self.assertAlmostEqual(sbb.XLength, 60.0, delta=0.05)
            self.assertAlmostEqual(sbb.YLength, 40.0, delta=0.05)
            self.assertAlmostEqual(sbb.ZLength, 20.0, delta=0.05)

            # 2. STL re-import
            mesh = Mesh.Mesh(d["stl"])
            self.assertTrue(mesh.isSolid())
            self.assertAlmostEqual(mesh.Volume, 31057.52, delta=30.0)
            mbb = mesh.BoundBox
            self.assertAlmostEqual(mbb.XLength, 60.0, delta=0.1)
            self.assertAlmostEqual(mbb.YLength, 40.0, delta=0.1)
            self.assertAlmostEqual(mbb.ZLength, 20.0, delta=0.1)

            # 3. 3MF re-import
            bounds = _threemf_mesh_bounds(Path(d["threemf"]))
            self.assertEqual(len(bounds), 1)
            _, b = bounds[0]
            self.assertAlmostEqual(b[3] - b[0], 60.0, delta=0.1)
            self.assertAlmostEqual(b[4] - b[1], 40.0, delta=0.1)
            self.assertAlmostEqual(b[5] - b[2], 20.0, delta=0.1)

    def test_belastung_viele_formen_und_wiederholte_roundtrips(self):
        """Belastungstest: 32 Formen (Basis + 30 Bohrungen/Aufsätze + Aussparung), 5x Save/Load + 3x Vorschau/Export."""
        formen = [
            {"typ": "rechteck", "fid": "basis", "x": 0, "y": 0, "b": 180, "t": 120, "z_mm": 0, "h_mm": 8, "loch": False}
        ]
        # 5x4 = 20 Bohrungen + 10 Aufsätze
        for ix in range(5):
            for iy in range(4):
                formen.append({
                    "typ": "kreis",
                    "fid": f"loch_{ix}_{iy}",
                    "x": 20 + ix * 35,
                    "y": 15 + iy * 28,
                    "r": 3.0,
                    "z_mm": 0,
                    "h_mm": 8,
                    "loch": True,
                    "operation": "abziehen",
                })
        for j in range(10):
            formen.append({
                "typ": "rechteck",
                "fid": f"steg_{j}",
                "x": 5 + j * 17,
                "y": 2,
                "b": 8,
                "t": 6,
                "z_mm": 8,
                "h_mm": 4,
                "loch": False,
                "operation": "vereinigen",
            })

        daten = self._base_projekt([
            {"id": "STRESS1", "name": "Lochplatte", "hoehe_mm": 8, "boden_mm": 0, "auswertung_modus": "chronologisch", "formen": formen}
        ])

        with tempfile.TemporaryDirectory() as tmp:
            p_pfad = Path(tmp) / "stress.cadstudio.json"
            aktuell = daten
            for _ in range(5):
                projekt_speichern(Projekt.from_dict(aktuell), p_pfad)
                aktuell = projekt_laden(p_pfad).to_dict()
            self.assertEqual(len(aktuell["eigene"][0]["formen"]), 31)

            for _ in range(3):
                v = vorschau_bauen(aktuell, ["STRESS1"])
                self.assertTrue(v["ok"], v.get("fehler"))
                self.assertEqual(len(v["netze"]), 1)

            auftrag = auftrag_bauen(Projekt.from_dict(aktuell))
            exp = baue_teil(auftrag["teile"][0], Path(tmp))
            self.assertTrue(exp["ok"], exp.get("fehler"))

    def test_vorschau_erholt_sich_nach_freecad_fehler(self):
        """Nach einer fehlgeschlagenen FreeCAD-Berechnung muss die nächste gültige Vorschau sauber funktionieren."""
        kaputt = self._base_projekt([
            {
                "id": "ERR1",
                "name": "Kaputt",
                "hoehe_mm": 10,
                "boden_mm": 0,
                "formen": [
                    {"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 20, "t": 20, "z_mm": 0, "h_mm": 10, "loch": False},
                    {"typ": "rechteck", "fid": "f2", "x": 0, "y": 0, "b": 30, "t": 30, "z_mm": 0, "h_mm": 15, "loch": True, "operation": "abziehen"},
                ],
            }
        ])
        r_err = vorschau_bauen(kaputt, ["ERR1"])
        self.assertFalse(r_err["ok"])

        gueltig = self._base_projekt([
            {
                "id": "OK1",
                "name": "Gueltig",
                "hoehe_mm": 10,
                "boden_mm": 0,
                "formen": [
                    {"typ": "rechteck", "fid": "f1", "x": 0, "y": 0, "b": 20, "t": 20, "z_mm": 0, "h_mm": 10, "loch": False},
                ],
            }
        ])
        r_ok = vorschau_bauen(gueltig, ["OK1"])
        self.assertTrue(r_ok["ok"], r_ok.get("fehler"))
        self.assertAlmostEqual(r_ok["netze"][0]["volumen_mm3"], 4000.0, delta=5.0)
        _vorschau_schliessen()

    def test_stl_plus_quader_mit_lage_und_drehung(self):
        """STL + zusätzlicher Quader mit globaler Positionierung und Drehung."""
        import Part

        daten = self._base_projekt([
            {
                "id": "STL_ROT",
                "name": "GedrehtSTL",
                "hoehe_mm": 10,
                "boden_mm": 0,
                "x_mm": 15.0,
                "y_mm": 25.0,
                "drehung": 90.0,
                "mesh_stl": {
                    "stl_b64": _make_box_stl_b64(0.0, 0.0, 0.0, 30.0, 20.0, 10.0),
                    "dateiname": "rot.stl",
                    "bbox_mm": [0.0, 0.0, 0.0, 30.0, 20.0, 10.0],
                    "dreiecke": 12,
                },
                "formen": [
                    {"typ": "rechteck", "fid": "q1", "x": 0.0, "y": 0.0, "b": 10.0, "t": 10.0, "z_mm": 10.0, "h_mm": 5.0, "loch": False},
                ],
            }
        ])
        v = vorschau_bauen(daten, ["STL_ROT"])
        self.assertTrue(v["ok"], v.get("fehler"))
        # 30*20*10 + 10*10*5 = 6500 mm3
        self.assertAlmostEqual(v["netze"][0]["volumen_mm3"], 6500.0, delta=5.0)
        bb = v["netze"][0]["bbox_mm"]
        self.assertAlmostEqual(bb[3] - bb[0], 20.0, delta=0.1)  # 90° gedreht: X=20, Y=30
        self.assertAlmostEqual(bb[4] - bb[1], 30.0, delta=0.1)
        self.assertAlmostEqual(bb[5] - bb[2], 15.0, delta=0.1)

        with tempfile.TemporaryDirectory() as tmp:
            auftrag = auftrag_bauen(Projekt.from_dict(daten))
            exp = baue_teil(auftrag["teile"][0], Path(tmp))
            self.assertTrue(exp["ok"], exp.get("fehler"))
            shape = Part.read(exp["dateien"][0]["step"])
            self.assertAlmostEqual(shape.Volume, 6500.0, delta=5.0)

    def test_beschaedigte_und_veraltete_projektdatei_abgelehnt(self):
        """Beschädigte JSON-Dateien und veraltete v1-Dateien werden sauber abgelehnt."""
        with tempfile.TemporaryDirectory() as tmp:
            kaputt = Path(tmp) / "kaputt.cadstudio.json"
            kaputt.write_text("{ungueltig", encoding="utf-8")
            with self.assertRaises(Exception):
                projekt_laden(kaputt)

            v1 = Path(tmp) / "alt.cadstudio.json"
            v1.write_text(json.dumps({"format": FORMAT, "version": 1, "name": "Alt"}), encoding="utf-8")
            with self.assertRaises(ValueError):
                projekt_laden(v1)

    def test_projekt_ziel_ueberschreibt_kein_anderes_projekt_und_blockiert_traversal(self):
        """Leerer Pfad beim ersten Speichern überschreibt keine bestehende Datei; .. wird blockiert."""
        import os
        from sidecar.engine import projekt_ziel

        with tempfile.TemporaryDirectory() as tmp:
            alt_home = os.environ.get("CADSTUDIO_HOME")
            os.environ["CADSTUDIO_HOME"] = tmp
            try:
                p1 = projekt_ziel("", "MeinProjekt")
                p1.write_text("{}", encoding="utf-8")
                p2 = projekt_ziel("", "MeinProjekt")
                self.assertNotEqual(p1.resolve(), p2.resolve())
                self.assertTrue(p2.name.startswith("MeinProjekt_2"))
                with self.assertRaises(ValueError):
                    projekt_ziel("../../ausbruch.json", "X")
            finally:
                if alt_home is None:
                    os.environ.pop("CADSTUDIO_HOME", None)
                else:
                    os.environ["CADSTUDIO_HOME"] = alt_home

    def test_settings_korrupt_und_concurrent_sicher(self):
        """Korruptes settings.json crasht nicht und parallele Schreibzugriffe bleiben konsistent."""
        import os
        import threading
        from sidecar.engine import settings_laden, settings_speichern

        with tempfile.TemporaryDirectory() as tmp:
            alt_home = os.environ.get("CADSTUDIO_HOME")
            os.environ["CADSTUDIO_HOME"] = tmp
            try:
                (Path(tmp) / "settings.json").write_text("{kaputt", encoding="utf-8")
                geladen = settings_laden()
                self.assertEqual(geladen["material"], "PLA")

                fehler = []

                def worker(i: int):
                    try:
                        settings_speichern({"nutzhoehe_mm": 80 + i})
                        _ = settings_laden()
                    except Exception as exc:
                        fehler.append(exc)

                threads = [threading.Thread(target=worker, args=(i,)) for i in range(10)]
                for t in threads:
                    t.start()
                for t in threads:
                    t.join()
                self.assertEqual(fehler, [])
            finally:
                if alt_home is None:
                    os.environ.pop("CADSTUDIO_HOME", None)
                else:
                    os.environ["CADSTUDIO_HOME"] = alt_home

    def test_gesamt_3mf_positioniert_schubladen_teile_ohne_ueberlappung(self):
        """Grundplatte und Boxen werden in projekt.3mf gemäß teil['lage'] positioniert."""
        daten = {
            "format": FORMAT,
            "version": FORMAT_VERSION,
            "name": "Schublade_3MF",
            "nur_eigene": False,
            "schublade": {
                "innenbreite_mm": 126,
                "innentiefe_mm": 126,
                "nutzhoehe_mm": 60,
                "spiel_mm": 0,
                "rand_links_mm": 0,
                "rand_rechts_mm": 0,
                "rand_vorne_mm": 0,
                "rand_hinten_mm": 0,
                "verbinder_spiel_mm": 0.2,
                "wandstaerke_mm": 1.2,
                "boden_platte_mm": 0.8,
                "material": "PLA",
                "bauraum_mm": [250, 250, 250],
            },
            "boxen": [
                {"id": "B1", "name": "Box1", "x": 0, "y": 0, "ex": 1, "ey": 1, "ez": 4},
                {"id": "B2", "name": "Box2", "x": 2, "y": 2, "ex": 1, "ey": 1, "ez": 4},
            ],
            "eigene": [{
                "id": "E9", "name": "Gedrehter Einsatz", "platziert": True,
                "x_mm": 65, "y_mm": 10, "drehung": 90, "hoehe_mm": 10,
                "formen": [{"typ": "rechteck", "x": 5, "y": 3, "b": 20, "t": 10, "h_mm": 10, "loch": False}],
            }],
        }
        auftrag = auftrag_bauen(Projekt.from_dict(daten))
        self.assertTrue(auftrag["ok"], auftrag.get("fehler"))
        with tempfile.TemporaryDirectory() as tmp:
            res = baue_alles({"teile": auftrag["teile"], "out_dir": str(tmp)})
            self.assertTrue(res["ok"], res)
            bounds = _threemf_mesh_bounds(Path(res["gesamt_3mf"]))
            import FreeCAD as App
            import Part

            nach_datei = {t["id"]: t["dateien"][0]["step"] for t in res["teile"]}
            mesh_bounds = dict(bounds)

            def platziertes_step(teil):
                datei = Part.read(nach_datei[teil["id"]])
                xmin, ymin, zmin, xmax, ymax, _ = mesh_bounds[teil["name"]]
                lage = teil["lage"]
                xy = ((xmin + xmax) / 2, (ymin + ymax) / 2)
                self.assertAlmostEqual(xy[0], lage["mitte_x_mm"], delta=0.01)
                self.assertAlmostEqual(xy[1], lage["mitte_y_mm"], delta=0.01)
                self.assertAlmostEqual(zmin, lage.get("z_mm", 0.0), delta=0.01)
                bb = datei.BoundBox
                datei.translate(App.Vector(xy[0] - (bb.XMin + bb.XMax) / 2,
                                           xy[1] - (bb.YMin + bb.YMax) / 2,
                                           zmin - bb.ZMin))
                return datei

            platte = platziertes_step(next(t for t in auftrag["teile"] if t["rolle"] == "grundplatte"))
            boxen = [platziertes_step(t) for t in auftrag["teile"] if t["rolle"] == "box"]
            self.assertEqual(len(boxen), 2)
            for box in boxen:
                self.assertAlmostEqual(platte.common(box).Volume, 0.0, delta=0.01)
            self.assertAlmostEqual(boxen[0].common(boxen[1]).Volume, 0.0, delta=0.01)
            eigen = next(t for t in auftrag["teile"] if t["id"] == "E9")
            xmin, ymin, zmin, xmax, ymax, _ = mesh_bounds[eigen["name"]]
            self.assertAlmostEqual(xmin, 65, delta=0.01)
            self.assertAlmostEqual(ymin, 10, delta=0.01)
            self.assertAlmostEqual(zmin, 0.8, delta=0.01)
            self.assertAlmostEqual(xmax - xmin, 10, delta=0.01)
            self.assertAlmostEqual(ymax - ymin, 20, delta=0.01)

    def test_bereinigte_datei_ids_behalten_unterschiedliche_step_geometrien(self):
        import Part

        d = self._base_projekt([
            {
                "id": teil_id, "name": teil_id, "hoehe_mm": 10,
                "formen": [
                    {"typ": "rechteck", "x": 0, "y": 0, "b": 30, "t": 30, "h_mm": 10, "loch": False},
                    *([{"typ": "kreis", "x": 12, "y": 12, "r": 3, "loch": True}] if bohrung else []),
                ],
            }
            for teil_id, bohrung in (("E A", True), ("E+A", False))
        ])
        with tempfile.TemporaryDirectory() as tmp:
            auftrag = auftrag_bauen(Projekt.from_dict(d))
            res = baue_alles({"teile": auftrag["teile"], "out_dir": tmp})
            self.assertTrue(res["ok"], res)
            pfade = [t["dateien"][0]["step"] for t in res["teile"]]
            self.assertNotEqual(Path(pfade[0]).name.casefold(), Path(pfade[1]).name.casefold())
            gelocht, voll = map(Part.read, pfade)
            self.assertAlmostEqual(gelocht.Volume, 9000 - 90 * math.pi, delta=0.01)
            self.assertAlmostEqual(voll.Volume, 9000, delta=0.01)


if __name__ == "__main__":
    unittest.main()
