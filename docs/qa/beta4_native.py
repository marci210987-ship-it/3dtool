"""Run in FreeCADCmd after the independent beta.4 browser cases."""
import json
import math
import os
from pathlib import Path
import tempfile
import sys

import FreeCAD as App
import Mesh
import Part

from final_geometrie import mesh_from_3mf
from freecad_check import bbox
from sidecar.fc_worker import _mesh_info, _selbstschnitt

root = Path(os.environ["CADSTUDIO_QA_OUTPUT"])


def validate_exports(folder):
    rows = []
    for stl in sorted(folder.glob("*.stl")):
        step = stl.with_suffix(".step")
        if not step.exists():
            continue
        shape = Part.read(str(step))
        stl_mesh = Mesh.Mesh(str(stl))
        three = mesh_from_3mf(stl.with_suffix(".3mf"))
        assert shape.isValid() and len(shape.Solids) == 1, step
        for mesh in (stl_mesh, three):
            assert mesh.isSolid() and not mesh.hasNonManifolds() and not _selbstschnitt(mesh, shape), stl
            assert math.isclose(mesh.Volume, shape.Volume, rel_tol=0.01), (stl, mesh.Volume, shape.Volume)
            assert all(abs(a - b) < 0.1 for a, b in zip(bbox(mesh), bbox(shape)))
        doc = App.openDocument(str(stl.with_suffix(".fcstd")))
        try:
            doc.recompute()
            assert any(o.Shape.isValid() and len(o.Shape.Solids) == 1 and
                       math.isclose(o.Shape.Volume, shape.Volume, rel_tol=1e-8)
                       for o in doc.Objects if hasattr(o, "Shape") and not o.Shape.isNull())
        finally:
            App.closeDocument(doc.Name)
        row = {"name": stl.stem, "box_mm": bbox(shape), "step_mm3": shape.Volume,
               "stl_mm3": stl_mesh.Volume, "3mf_mm3": three.Volume}
        if stl.stem.startswith("R-sackloch-"):
            diameter = float(stl.stem.split("-")[2])
            depth = {0.057: 0.0567, 0.064313: 0.061723}[diameter]
            cylinder, = [f for f in shape.Faces if f.Surface.TypeId == "Part::GeomCylinder"]
            actual = [cylinder.Surface.Radius * 2, cylinder.BoundBox.ZLength]
            assert all(math.isclose(a, b, abs_tol=1e-8) for a,b in zip(actual,(diameter,depth))), actual
            row["hole_diameter_and_depth_mm"] = actual
        if stl.stem == "S-sackloch-durchbruch-1":
            row["lochachse_material_z_0_01_und_3_99"] = [
                shape.isInside(App.Vector(30.5, 21.5, z), 1e-8, False)
                for z in (0.01, 3.99)
            ]
            row["removed_mm3"] = 61 * 43 * 4 - shape.Volume
        rows.append(row)
    return rows


def scale_probe():
    detail = Part.makeBox(60, 40, 10).cut(Part.makeCylinder(
        0.064313 / 2, 0.061723, App.Vector(30, 20, 10 - 0.061723)))
    assert detail.isValid() and len(detail.Solids) == 1
    from sidecar import fc_worker
    sys.path.insert(0, "geometry/hausraster/src")
    from hausraster_fcstd import export_stl
    rows = []
    with tempfile.TemporaryDirectory() as folder:
        stl = Path(folder) / "probe.stl"
        export_stl(detail, stl, deflection=fc_worker._tess_toleranz(detail))
        actual = _mesh_info(Mesh, stl, detail)
        assert actual["ok"], actual
        rows.append({"case": "große Platte mit kleinem Sackloch", "accepted": actual["ok"]})
        a, b = Part.makeBox(60, 40, 10), Part.makeBox(0.062, 0.062, 0.062, App.Vector(30, 20, 9.97))
        triangles = []
        for shape in (a, b):
            points, faces = shape.tessellate(0.08)
            triangles.extend(tuple(points[i] for i in tri) for tri in faces)
        Mesh.Mesh(triangles).write(str(stl))
        actual = _mesh_info(Mesh, stl, detail)
        assert not actual["ok"] and actual["selbstschnitt"], actual
        rows.append({"case": "überlappende geschlossene Schalen", "accepted": actual["ok"]})
    return rows


data = {"exports": validate_exports(root / "exporte"), "scaled_native": scale_probe()}
(root / "beta4-measurements.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
