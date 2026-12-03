"""Reopen beta.8 exports in FreeCAD and independently measure blind-hole geometry.

Run via FreeCADCmd in the repository root with BETA8_QA_OUTPUT set.
"""
import json
import math
import os
import sys
from pathlib import Path

import FreeCAD as App
import Mesh
import MeshPart
import Part

sys.path[:0] = [".", "docs/qa"]
from final_geometrie import mesh_from_3mf
from freecad_check import bbox
from sidecar.engine import generiere
from sidecar.layout import Projekt

V = App.Vector
ROOT = Path(os.environ["BETA8_QA_OUTPUT"])
ROOT.mkdir(parents=True, exist_ok=True)
FIXTURES = Path("docs/qa/beta6-nachweise")
BOTTOM = Path("docs/qa/beta7-unabhaengig/sackloch-boden-durchbruch.cadstudio.json")


def inspect(files):
    shape = Part.read(files["step"])
    assert shape.isValid() and len(shape.Solids) == 1
    stl = Mesh.Mesh(files["stl"])
    three = mesh_from_3mf(Path(files["stl"]).with_suffix(".3mf"))
    assert stl.isSolid() and three.isSolid()
    assert stl.CountFacets == three.CountFacets
    assert all(abs(a - b) < 0.0001 for a, b in zip(bbox(stl), bbox(three)))
    assert math.isclose(stl.Volume, three.Volume, rel_tol=1e-6)
    assert math.isclose(stl.Volume, shape.Volume, rel_tol=0.005)
    doc = App.openDocument(files["fcstd"])
    try:
        doc.recompute()
        solids = [obj.Shape for obj in doc.Objects if hasattr(obj, "Shape") and not obj.Shape.isNull()]
        saved, = [solid for solid in solids if solid.isValid() and len(solid.Solids) == 1]
        delta = saved.Volume - shape.Volume
        assert abs(delta) < 0.001, (files["step"], delta)
        assert all(abs(a - b) < 0.002 for a, b in zip(bbox(saved), bbox(shape)))
    finally:
        App.closeDocument(doc.Name)
    return shape, {"step_mm3": shape.Volume, "stl_mm3": stl.Volume, "3mf_mm3": three.Volume,
                   "triangles": stl.CountFacets, "bounds_mm": bbox(shape), "fcstd_minus_step_mm3": delta}


def export(data, name):
    return generiere(Projekt.from_dict(data), ROOT / name)


def material(shape, x, y, zs):
    return [shape.isInside(V(x, y, z), 1e-8, False) for z in zs]


def self_intersections_by_scale(mesh):
    values = {}
    for factor in (1, 10, 100, 1000, 10000):
        matrix = App.Matrix()
        matrix.scale(factor, factor, factor)
        scaled = mesh.copy()
        scaled.transform(matrix)
        values[factor] = bool(scaled.hasSelfIntersections())
    return values


def main():
    rows = {}
    fixtures = {
        "senkung-vorher": 3530.130979384163, "senkung-nachher": 3530.130979384163,
        "planschnitt-vorher": 2962.300888156922, "planschnitt-nachher": 2962.300888156922,
        "untere-gegenbohrung-durchbruch": 3600 - math.pi * (2**2 * 3.5 + 3.2**2 * 2.5),
        "steiler-keil-sackloch": None, "sackloch-negatives-teil-z": None,
        "sackloch-boden-durchbruch": 3600 - math.pi * (6**2 * 4 + 0.25**2 * 2),
    }
    for name, expected in fixtures.items():
        path = BOTTOM if name == BOTTOM.name.split(".")[0] else FIXTURES / (name + ".cadstudio.json")
        result = export(json.loads(path.read_text(encoding="utf-8")), name)
        assert result["ok"], (name, result.get("fehler"))
        shape, rows[name] = inspect(result["teile"][0]["dateien"][0])
        if expected is not None:
            assert math.isclose(shape.Volume, expected, abs_tol=1e-7), (name, shape.Volume, expected)
            rows[name]["soll_mm3"] = expected
        if name in {"untere-gegenbohrung-durchbruch", "sackloch-boden-durchbruch"}:
            zs = [0.01, 1.99, 2.01, 5.99]
            along_axis = material(shape, 18 if path == BOTTOM else 15, 10, zs)
            assert along_axis == [False] * len(zs)
            rows[name]["material_auf_achse"] = dict(zip(zs, along_axis))

    name = "fase-oeffnet-sackloch"
    result = export(json.loads((FIXTURES / (name + ".cadstudio.json")).read_text(encoding="utf-8")), name)
    assert not result["ok"] and "Selbstüberschneidungen" in str(result.get("fehler"))
    target = ROOT / name
    shape = Part.read(str(target / "E1.step"))
    mesh = Mesh.Mesh(str(target / "E1.stl"))
    assert shape.isValid() and len(shape.Solids) == 1
    alternative = MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.005, AngularDeflection=0.1)
    rows[name] = {
        "export_abgelehnt": True, "grund": result["fehler"][0], "step_gueltig": True,
        "stl_geschlossen": mesh.isSolid(), "stl_selbstschnitt_nach_skalierung": self_intersections_by_scale(mesh),
        "alternatives_netz_geschlossen": alternative.isSolid(),
        "alternatives_netz_selbstschnitt_nach_skalierung": self_intersections_by_scale(alternative),
    }

    name = "sackloch-negatives-form-z"
    result = export(json.loads((FIXTURES / (name + ".cadstudio.json")).read_text(encoding="utf-8")), name)
    assert not result["ok"], result
    rows[name] = {"erwartet_abgelehnt": True, "grund": result["fehler"][0]}

    for name in ("sackloch-ohne-tiefe", "sackloch-ohne-z"):
        data = json.loads((FIXTURES / (name + ".cadstudio.json")).read_text(encoding="utf-8"))
        result = export(data, name)
        assert not result["ok"] and "unvollständig" in str(result.get("fehler"))
        rows[name] = {"erwartet_abgelehnt": True, "grund": "unvollständig"}

    for diameter, depth in ((0.057, 0.0567), (0.06237, 0.05391)):
        name = f"klein-{diameter}"
        data = json.loads(BOTTOM.read_text(encoding="utf-8"))
        part = data["eigene"][0]
        part["hoehe_mm"] = 10
        part["formen"] = [
            {"typ": "rechteck", "x": 0, "y": 0, "b": 60, "t": 40, "z_mm": 0, "h_mm": 10, "loch": False},
            {"typ": "kreis", "x": 30, "y": 20, "r": diameter / 2, "z_mm": 10 - depth,
             "h_mm": depth + 1, "loch": True, "sackloch": True},
        ]
        result = export(data, name)
        assert result["ok"], result.get("fehler")
        shape, row = inspect(result["teile"][0]["dateien"][0])
        cylinder, = [f for f in shape.Faces if isinstance(f.Surface, Part.Cylinder)]
        dims = [cylinder.Surface.Radius * 2, cylinder.BoundBox.ZLength]
        assert all(math.isclose(a, b, abs_tol=1e-9) for a, b in zip(dims, (diameter, depth)))
        expected = 24000 - math.pi * (diameter / 2)**2 * depth
        assert math.isclose(shape.Volume, expected, abs_tol=1e-7)
        assert material(shape, 30, 20, [10 - depth - 0.0001, 10 - depth + 0.0001]) == [True, False]
        rows[name] = {**row, "durchmesser_und_tiefe_mm": dims, "soll_mm3": expected}
        if diameter == 0.057:
            stl = Mesh.Mesh(result["teile"][0]["dateien"][0]["stl"])
            rows[name]["stl_selbstschnitt_nach_skalierung"] = self_intersections_by_scale(stl)
    (ROOT / "sackloch-geometrie.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n",
                                                 encoding="utf-8")
    print(f"BETA8 PROBES: {len(rows)} passed")


if __name__ == "__main__":
    main()
