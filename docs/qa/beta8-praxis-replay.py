"""Re-export all 14 stored QA projects and compare 17 results in FreeCADCmd."""
import json
import math
import os
import runpy
import sys
from pathlib import Path

import FreeCAD as App
import Mesh

sys.path[:0] = [".", "docs/qa"]
from final_geometrie import mesh_from_3mf

common = runpy.run_path("docs/qa/beta8-unabhaengig.py")
bbox, export, inspect = (common[name] for name in ("bbox", "export", "inspect"))

QA = Path("docs/qa")
OUT = Path(os.environ["BETA8_QA_OUTPUT"])


def inspect_mesh_only(files):
    assert not files.get("step")
    stl = Mesh.Mesh(files["stl"])
    other = mesh_from_3mf(Path(files["stl"]).with_suffix(".3mf"))
    assert stl.isSolid() and other.isSolid() and stl.CountFacets == other.CountFacets
    assert math.isclose(stl.Volume, other.Volume, rel_tol=1e-6)
    doc = App.openDocument(files["fcstd"])
    try:
        doc.recompute()
        assert any(o.Mesh.isSolid() and math.isclose(o.Mesh.Volume, stl.Volume, rel_tol=1e-6)
                   for o in doc.Objects if o.isDerivedFrom("Mesh::Feature"))
    finally:
        App.closeDocument(doc.Name)
    return {"stl_mm3": stl.Volume, "3mf_mm3": other.Volume, "bounds_mm": bbox(stl),
            "triangles": stl.CountFacets}


references = {}
for group in ("A-I", "J-N"):
    for ref in json.loads((QA / "beta6-nachweise" / f"praxisprojekte-{group}.json").read_text()):
        references[ref.get("modell") or ref["name"]] = ref
# H exists as a saved historical project and as a separate UI reconstruction.
# Compare the historical project against its archived geometry, including the bounds.
historic = json.loads((QA / "final-geometrie.json").read_text())
h_model = "H-sensoraufnahme-1"
references[h_model] = next(record for record in historic if record["modell"] == h_model)
rows = {}
folders = ("projekte", "beta2-fixtures", "beta4-nachweise/projekte")
for folder in folders:
    for source in sorted((QA / folder).glob("*.cadstudio.json")):
        name = source.name.split(".")[0]
        if name + "-1" not in references:
            continue
        result = export(json.loads(source.read_text(encoding="utf-8")), name)
        assert result["ok"], (name, result.get("fehler"))
        exports = [file for part in result["teile"] for file in part["dateien"]]
        for index, files in enumerate(exports, 1):
            model = f"{name}-{index}"
            reference = references[model]
            if reference.get("step_mm3") is None:
                row = inspect_mesh_only(files)
            else:
                _, row = inspect(files)
                expected_volume = reference["step_mm3"]
                assert math.isclose(row["step_mm3"], expected_volume, abs_tol=0.001), (model, row, expected_volume)
                row["step_referenz_mm3"] = expected_volume
            assert math.isclose(row["stl_mm3"], reference["stl_mm3"], rel_tol=1e-6, abs_tol=0.01), (model, row)
            expected_bounds = reference.get("box_mm") or reference.get("step_mm") or reference["stl_mm"]
            error = max(abs(a - b) for a, b in zip(row["bounds_mm"], expected_bounds))
            assert error < 0.002, (model, row["bounds_mm"], expected_bounds)
            row["referenz_max_huelle_diff_mm"] = error
            rows[model] = row
            print(model, row, flush=True)
assert rows.keys() == references.keys(), (rows.keys(), references.keys())
(OUT / "praxis-replay.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
