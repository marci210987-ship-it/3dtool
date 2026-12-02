"""Generate and independently inspect representative beta.6 release-audit exports."""
import json
import os
from pathlib import Path

import FreeCAD as App
import Part

from sidecar.engine import generiere
from sidecar.layout import Projekt

folder = Path("docs/qa/beta6-nachweise")
out = Path(os.environ["BETA6_QA_OUTPUT"])
cases = [
    "senkung-nachher", "senkung-vorher", "planschnitt-nachher", "planschnitt-vorher",
    "sackloch-negatives-form-z", "sackloch-negatives-teil-z", "steiler-keil-sackloch",
    "fase-oeffnet-sackloch", "untere-gegenbohrung-durchbruch",
]
rows = {}
for name in cases:
    project = json.loads((folder / f"{name}.cadstudio.json").read_text())
    target = out / name
    target.mkdir(parents=True, exist_ok=True)
    result = generiere(Projekt.from_dict(project), target)
    errors = [line for line in result.get("fehler", []) if not line.lstrip().startswith(("File ", "Traceback"))]
    row = rows[name] = {"ok": result["ok"], "errors": errors}
    if result["ok"]:
        step = Path(result["teile"][0]["dateien"][0]["step"])
        shape = Part.read(str(step))
        row.update({"valid": shape.isValid(), "solids": len(shape.Solids), "step_volume_mm3": shape.Volume})
        if name.startswith(("senkung", "planschnitt")):
            row["axial_floor_material"] = shape.isInside(App.Vector(15, 10, 1.99), 1e-8, False)
        if name == "untere-gegenbohrung-durchbruch":
            row["axial_material"] = [
                [z, shape.isInside(App.Vector(15, 10, z), 1e-8, False)]
                for z in (.1, 1.99, 2.01, 2.49, 2.51, 5.9)
            ]
        if name == "fase-oeffnet-sackloch":
            row["center_floor_material"] = shape.isInside(App.Vector(2.2, 10, .49), 1e-8, False)
            row["cross_section_at_z_0_6"] = [
                [x, shape.isInside(App.Vector(x, 10, .6), 1e-8, False)]
                for x in (.1, .2, .3, .39, .41, 1.0, 2.2)
            ]
    print(name, row["ok"], flush=True)
(out / "export-proben.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
