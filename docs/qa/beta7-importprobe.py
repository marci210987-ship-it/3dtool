"""Compare the worker's export behavior on native and STL-backed base bodies."""
import base64
import copy
import json
import os
from pathlib import Path
import tempfile
import time

import FreeCAD as App
import MeshPart
import Part

from sidecar.engine import generiere
from sidecar.layout import Projekt

V = App.Vector
fixture = Path("docs/qa/beta7-unabhaengig/sackloch-boden-durchbruch.cadstudio.json")
source = json.loads(fixture.read_text())
output = Path(os.environ["B7_OUTPUT"])
output.mkdir(parents=True, exist_ok=True)
rows = []
for marker in (True, False):
    for imported in (False, True):
        for bore_diameter in (0.50, 0.60):
            data = copy.deepcopy(source)
            part = data["eigene"][0]
            hole = part["formen"][-1]
            hole["sackloch"] = marker
            part["formen"][1]["r"] = bore_diameter / 2
            with tempfile.TemporaryDirectory() as work:
                temp = Path(work)
                if imported:
                    plain = Part.makeBox(30, 20, 6)
                    vent = Part.makeCylinder(bore_diameter / 2, 2.5, V(18, 10, 0))
                    raw = MeshPart.meshFromShape(Shape=plain.cut(vent), LinearDeflection=0.005, AngularDeflection=0.1)
                    stl = temp / "input.stl"
                    raw.write(str(stl))
                    part["mesh_stl"] = {
                        "stl_b64": base64.b64encode(stl.read_bytes()).decode(),
                        "dateiname": "input.stl", "bbox_mm": [0, 0, 0, 30, 20, 6],
                        "dreiecke": raw.CountFacets,
                    }
                    part["formen"] = [
                        {"typ": "rechteck", "x": 0, "y": 0, "b": 2, "t": 2,
                         "z_mm": 6, "h_mm": 1, "loch": False},
                        hole,
                    ]
                start = time.perf_counter()
                result = generiere(Projekt.from_dict(data), temp / "export")
                row = {"imported_stl": imported, "marker": marker, "diameter_mm": bore_diameter,
                       "accepted": result["ok"], "export_seconds": time.perf_counter() - start}
                if result["ok"]:
                    step = Part.read(result["teile"][0]["dateien"][0]["step"])
                    row["valid_single_solid"] = bool(step.isValid() and len(step.Solids) == 1)
                    row["vent_has_material"] = [step.isInside(V(18, 10, z), 1e-8, False)
                                                for z in (.1, 1.99, 2.01, 5.9)]
                else:
                    row["diagnostic"] = result["fehler"][0]
                rows.append(row)
                print(row, flush=True)
(output / "import-und-altprojekt.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n")
