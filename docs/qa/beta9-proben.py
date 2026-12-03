"""Measure browser-created STEP exports and compare the other three formats in FreeCADCmd."""
import json
import math
import os
import runpy
from pathlib import Path

import FreeCAD as App
import Part

common = runpy.run_path("docs/qa/beta8-unabhaengig.py")
probe = common["inspect"]
folders = [Path(folder) for folder in json.loads(os.environ["QA9_UI_DIRS"])]
out = Path(os.environ["BETA8_QA_OUTPUT"])


def cylinder_details(shape, face):
    axis = face.Surface.Axis
    if axis.z < 0:
        axis = -axis
    center = face.Surface.Center
    axials = [(vertex.Point - center).dot(axis) for vertex in face.Vertexes]
    start = center + min(axials) * axis
    end = center + max(axials) * axis
    lower = start - 40 * axis
    upper = end + 40 * axis
    edge = Part.makeLine(lower, upper)
    intervals = []
    for segment in shape.common(edge).Edges:
        intervals.append(sorted((vertex.Point - start).dot(axis) for vertex in segment.Vertexes))
    return {
        "durchmesser_mm": 2 * face.Surface.Radius,
        "achsenrichtung": list(axis),
        "bodenpunkt": list(start),
        "ende": list(end),
        "tiefe_mm": max(axials) - min(axials),
        "material_axial_relativ_zum_zylinderboden_mm": sorted(intervals),
        "material_knapp_unter_zylinder": shape.isInside(start - 0.0001 * axis, 1e-8, False),
        "material_knapp_ueber_zylinder": shape.isInside(end + 0.0001 * axis, 1e-8, False),
    }


rows = {}
for folder in folders:
    for step in sorted((folder / "exporte").glob("*.step")):
        files = {
            "step": str(step), "stl": str(step.with_suffix(".stl")), "fcstd": str(step.with_suffix(".fcstd")),
        }
        shape, row = probe(files)
        cylinders = [cylinder_details(shape, face) for face in shape.Faces if isinstance(face.Surface, Part.Cylinder)]
        rows[step.stem] = {**row, "bohrungen": cylinders}
        if step.stem == "B9-angehoben-1":
            bore, = cylinders
            assert math.isclose(bore["durchmesser_mm"], 3.317, abs_tol=1e-8)
            assert all(math.isclose(a, b, abs_tol=1e-8) for a, b in zip(bore["bodenpunkt"], [30.5, 21.5, 0.8]))
            assert all(math.isclose(a, b, abs_tol=1e-8) for a, b in zip(bore["ende"], [30.5, 21.5, 4]))
            assert abs(bore["tiefe_mm"] - 3.2) < 1e-8
            material, = bore["material_axial_relativ_zum_zylinderboden_mm"]
            assert abs(material[0] + 0.8) < 1e-8 and abs(material[1]) < 1e-8
            assert bore["material_knapp_unter_zylinder"] and not bore["material_knapp_ueber_zylinder"]
            assert shape.isInside(App.Vector(30.5, 21.5, 0.0001), 1e-8, False)
assert "B9-angehoben-1" in rows
(out / "ui-geometrie.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("BETA9 UI QA:", len(rows), "Exports", flush=True)
