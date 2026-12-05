import copy
import json
import os
import runpy
from pathlib import Path

probe = runpy.run_path("docs/qa/beta8-unabhaengig.py")
source = Path("docs/qa/beta8-unabhaengig/B8-versetzte-Platte.cadstudio.json")
data = json.loads(source.read_text())
correct = copy.deepcopy(data)
correct["eigene"][0]["formen"][1]["z_mm"] = 2.8
out = {}
for key, project, toggle in [("UI-Projekt", data, None), ("UI-Projekt-optionale-Pruefung", data, "1"),
                              ("Werkzeug-an-tatsaechlicher-Oberkante", correct, None)]:
    if toggle:
        os.environ["CADSTUDIO_SACK_ENDPRUEFUNG"] = toggle
    else:
        os.environ.pop("CADSTUDIO_SACK_ENDPRUEFUNG", None)
    export = probe["export"](project, key)
    row = out[key] = {"ok": export["ok"]}
    if export["ok"]:
        shape, report = probe["inspect"](export["teile"][0]["dateien"][0])
        point = probe["material"]
        heights = [0.01, 0.79, 0.81, 2.99, 3.01, 3.99]
        row.update(report, achse=dict(zip(heights, point(shape, 30.5, 21.5, heights))))
    else:
        row["fehler"] = export["fehler"][0]
    print(key, row, flush=True)
(probe["ROOT"] / "hoehenbezug.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
