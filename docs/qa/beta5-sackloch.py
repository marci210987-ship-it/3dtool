"""Independent FreeCAD acceptance check for a blind hole intersecting a bottom recess."""
import json
import os
from pathlib import Path

import FreeCAD as App
import Part

from sidecar.engine import generiere
from sidecar.layout import Projekt

folder = Path(os.environ["BETA5_PROBE"])
folder.mkdir(parents=True, exist_ok=True)
project = {
    "format": "cadstudio.projekt",
    "version": 2,
    "name": "Beta5-Sackloch",
    "nur_eigene": True,
    "eigene": [{
        "id": "E1", "name": "Prüfplatte", "hoehe_mm": 4,
        "formen": [
            {"typ": "rechteck", "x": 0, "y": 0, "b": 61, "t": 43, "z_mm": 0, "h_mm": 4},
            {"typ": "rechteck", "x": 31, "y": 19, "b": 4, "t": 5, "z_mm": 0, "h_mm": 2.5, "loch": True},
            {"typ": "kreis", "x": 30, "y": 21.5, "r": 1.6585, "z_mm": 2, "h_mm": 3,
             "loch": True, "sackloch": True},
        ],
    }],
}
(folder / "versetzte-tasche.cadstudio.json").write_text(json.dumps(project, indent=2) + "\n")
result = generiere(Projekt.from_dict(project), folder / "export")
evidence = {"export_accepted": result["ok"]}
if result["ok"]:
    step = Part.read(result["teile"][0]["dateien"][0]["step"])
    evidence.update({"valid": step.isValid(), "solids": len(step.Solids), "volume_mm3": step.Volume})
    evidence["center_material"] = [step.isInside(App.Vector(30, 21.5, z), 1e-8, False)
                                   for z in (0.25, 1.99, 2.01, 3.99)]
    evidence["offset_material"] = [step.isInside(App.Vector(31.3, 21.5, z), 1e-8, False)
                                   for z in (0.25, 1.99, 2.01, 3.99)]
(folder / "versetzte-tasche.json").write_text(json.dumps(evidence, indent=2) + "\n")
assert not result["ok"] or any(evidence["offset_material"]), evidence
