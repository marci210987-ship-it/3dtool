import json
import math
import os
import runpy
from pathlib import Path

import FreeCAD as App
import Mesh
import Part

common = runpy.run_path("docs/qa/beta8-unabhaengig.py")
root = Path(os.environ["BETA8_UI_OUTPUT"])
rows = {}
for path in sorted((root / "exporte").glob("*.step")):
    files = {"step": str(path), "stl": str(path.with_suffix(".stl")), "fcstd": str(path.with_suffix(".fcstd"))}
    shape, row = common["inspect"](files)
    cylinder, = [f for f in shape.Faces if isinstance(f.Surface, Part.Cylinder)]
    radius = cylinder.Surface.Radius
    row.update(durchmesser_mm=radius * 2, z_im_export_mm=[cylinder.BoundBox.ZMin, cylinder.BoundBox.ZMax],
               bohrtiefe_mm=cylinder.BoundBox.ZLength)
    if path.name.startswith("R-sackloch-"):
        depth = {0.057: 0.0567, 0.064313: 0.061723}[float(path.stem.split("-")[2])]
        assert abs(cylinder.BoundBox.ZLength - depth) < 1e-9
        expected_d = float(path.stem.split("-")[2])
        assert abs(radius * 2 - expected_d) < 1e-9
        for key, mesh in [("stl", Mesh.Mesh(files["stl"])),
                          ("3mf", common["mesh_from_3mf"](path.with_suffix(".3mf")))]:
            center = cylinder.Surface.Center
            ring = [p for p in mesh.Topology[0] if math.hypot(p.x - center.x, p.y - center.y) < radius * 2]
            diameters = [2 * math.hypot(p.x - center.x, p.y - center.y) for p in ring]
            row[key + "_ring_durchmesser_mm"] = [min(diameters), max(diameters)]
            row[key + "_ring_tiefe_mm"] = max(p.z for p in ring) - min(p.z for p in ring)
            assert all(abs(d - expected_d) < 0.00001 for d in diameters)
            assert abs(row[key + "_ring_tiefe_mm"] - depth) < 0.00001
    else:
        z_values = [0.01, 0.79, 0.81, 2.99, 3.01, 3.99]
        row["material_auf_lochachse"] = dict(zip(z_values, common["material"](shape, 30.5, 21.5, z_values)))
        row["soll_volumen_mm3"] = 61 * 43 * 4 - math.pi * 1.6585**2 * 3.2
    rows[path.stem] = row
(root / "ui-exportmessung.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n")
