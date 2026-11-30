"""Independently reopen UI exports in FreeCADCmd and emit a JSON measurement report."""
import json
import math
import os
import sys
from pathlib import Path

import FreeCAD as App
import Mesh
import Part

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root))
from sidecar.cad_kernel.threemf import pruefe_3mf


def bbox(shape):
    b = shape.BoundBox
    return [b.XMin, b.YMin, b.ZMin, b.XLength, b.YLength, b.ZLength]


def contains(shape, point):
    return shape.isInside(App.Vector(*point), 1e-7, False)


def pruefen(folder):
    reports = []
    for stl in sorted(folder.glob("*.stl")):
        mesh = Mesh.Mesh(str(stl))
        report = {
            "modell": stl.stem,
            "stl_geschlossen": mesh.isSolid(),
            "stl_mm": bbox(mesh),
            "stl_mm3": mesh.Volume,
            "stl_facetten": mesh.CountFacets,
        }
        assert mesh.isSolid() and mesh.Volume > 0, report
        if stl.stem == "E-stl-ersatzteil-1":
            original = Mesh.Mesh(str(root / "docs" / "qa" / "fixtures" / "handyhalter-093.stl"))
            assert math.isclose(mesh.BoundBox.XLength, original.BoundBox.XLength * 0.8, abs_tol=0.02)
            assert math.isclose(mesh.Volume, original.Volume * 0.8, rel_tol=0.001)
            report["stl_skala_x_geprueft"] = 0.8
        archive = stl.with_suffix(".3mf")
        result = pruefe_3mf(archive)
        report["3mf"] = result
        assert result["ok"], result
        doc_path = stl.with_suffix(".fcstd")
        doc = App.openDocument(str(doc_path))
        try:
            doc.recompute()
            solids = [obj.Shape for obj in doc.Objects
                      if hasattr(obj, "Shape") and not obj.Shape.isNull()]
            saved_meshes = [obj.Mesh for obj in doc.Objects if obj.isDerivedFrom("Mesh::Feature")]
            if stl.with_suffix(".step").is_file():
                shape = Part.read(str(stl.with_suffix(".step")))
                assert shape.isValid() and len(shape.Solids) == 1
                assert any(s.isValid() and len(s.Solids) == 1 and
                           math.isclose(s.Volume, shape.Volume, abs_tol=0.02) for s in solids)
                assert all(abs(a-b) < 0.2 for a, b in zip(bbox(shape), bbox(mesh)))
                assert math.isclose(mesh.Volume, shape.Volume, rel_tol=0.015)
                report["step_mm"] = bbox(shape)
                report["step_mm3"] = shape.Volume
                report["step_solids"] = len(shape.Solids)
                report["fcstd_neu_berechnet"] = True
                if stl.stem == "C-elektronikgehaeuse-1":
                    x, y, z, b, t, h = bbox(shape)
                    assert contains(shape, (x+2.3, y+t/2, z+25))
                    assert not contains(shape, (x+2.5, y+t/2, z+25))
                    assert contains(shape, (x+b/2, y+2.3, z+25))
                    assert not contains(shape, (x+b/2, y+2.5, z+25))
                    assert contains(shape, (x+b/2, y+t/2, z+3.1))
                    assert not contains(shape, (x+b/2, y+t/2, z+3.3))
                    report["wandprobe_mm"] = [2.3, 2.5]
                    report["bodenprobe_mm"] = [3.1, 3.3]
                    assert not contains(shape, (35, 1, 14))
                    assert contains(shape, (35, 1, 19))
                    for u in (1, b-1):
                        for v in (-9, -3, 3, 9):
                            assert not contains(shape, (u, t/2+v, 16))
                        assert contains(shape, (u, t/2, 16))
                    for u in (6.7, b-6.7):
                        for v in (6.7, t-6.7):
                            assert not contains(shape, (u, v, 20))
                            assert contains(shape, (u+1.5, v, 20))
                    report["kabeloeffnungen"] = 1
                    report["lueftungsschlitze"] = 8
                    report["schraubenkerne"] = 4
                if stl.stem == "B-usb-organizer-1":
                    project = json.loads((folder.parent / "projekte/B-usb-organizer.cadstudio.json").read_text())
                    holes = [f for f in project["eigene"][0]["formen"] if f["loch"] and f["typ"] != "text"]
                    assert len(holes) == 30
                    for f in holes:
                        x, y = f["x"], f["y"]
                        if f["typ"] == "rechteck":
                            x, y = x + f["b"]/2, y + f["t"]/2
                        assert not any(contains(shape, (x, y, z)) for z in (0.5, 10, 19.5)), f
                    report["durchgaengige_ausschnitte_geprueft"] = len(holes)
                if stl.stem == "D-montagewinkel-1":
                    w = math.radians(30)
                    for u in (18, 42):
                        x = 21 + (u-30)*math.cos(w) + 11*math.sin(w)
                        y = 33 + (u-30)*math.sin(w) - 11*math.cos(w)
                        assert not contains(shape, (x, y, 8))
                        assert contains(shape, (x+3, y, 8))
                    report["durchgaengige_ausschnitte_geprueft"] = 2
                if stl.stem == "A-handyhalter-1":
                    assert not any(contains(shape, (x, y, z))
                                   for x, y in [(15, 65), (135, 65), (75, 39)]
                                   for z in [0.5, 4, 7.5])
                    assert contains(shape, (20, 65, 4))
                    assert contains(shape, (130, 65, 4))
                    assert contains(shape, (65, 39, 4))
                    report["durchgaengige_ausschnitte_geprueft"] = 3
                if stl.stem.startswith(("A-", "F-")):
                    normales = [f.normalAt(0, 0) for f in shape.Faces if isinstance(f.Surface, Part.Plane)]
                    kalk = [math.degrees(math.acos(min(1, abs(n.z)))) for n in normales]
                    assert any(abs(k - 20) < 0.03 for k in kalk)
                    report["neigung_grad"] = min(kalk, key=lambda k: abs(k-20))
            else:
                assert any(m.isSolid() and math.isclose(m.Volume, mesh.Volume, rel_tol=0.001)
                           for m in saved_meshes)
                report["fcstd_mesh_geschlossen"] = True
        finally:
            App.closeDocument(doc.Name)
        reports.append(report)
    if not reports:
        raise RuntimeError("Keine STL-Exporte gefunden.")
    return reports


if __name__ == "__main__":
    from contextlib import redirect_stdout

    firma = Path(os.environ.get("CADSTUDIO_QA_OUTPUT", str(root / "docs" / "qa")))
    with redirect_stdout(sys.stderr):
        result = pruefen(firma / "exporte")
    (firma / "geometrie.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
