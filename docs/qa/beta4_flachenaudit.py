"""Measure the two clicked variants and split the historical F differences."""
from copy import deepcopy
import json
import os
from pathlib import Path

from sidecar.layout import Projekt, auftrag_bauen
from sidecar.fc_worker import _shapes_fuer

folder = Path(os.environ["CADSTUDIO_QA_OUTPUT"])
original = json.loads(Path("docs/qa/projekte/F-geneigte-flaeche.cadstudio.json").read_text())
q44, q53 = (json.loads((folder / "projekte" / f"Q-flaeche-{x}.cadstudio.json").read_text())
            for x in ("0.44", "0.53"))


def features(project):
    return project["eigene"][0]["flaechen_features"]


def volume(project):
    shapes, _ = _shapes_fuer(auftrag_bauen(Projekt.from_dict(deepcopy(project)))["teile"][0])
    body = next(iter(shapes.values()))
    assert body.isValid() and len(body.Solids) == 1
    return body.Volume


def record(project):
    second = features(project)[1]
    frame = second["ebene"]
    c = second["kontur"]
    center = [o + u*(c["x"]+c["b"]/2) + v*(c["y"]+c["t"]/2)
              for o,u,v in zip(frame["ursprung"],frame["u"],frame["v"])]
    return {"normal": frame["normal"], "origin": frame["ursprung"], "center": center,
            "volume_mm3": volume(project)}


def move_in_plane(target_project, source_project):
    """Match the historical contour center inside the current physical plane."""
    clone = deepcopy(target_project)
    second = features(clone)[1]
    center = record(source_project)["center"]
    frame, c = second["ebene"], second["kontur"]
    delta = [p-o for p,o in zip(center,frame["ursprung"])]
    c["x"] = sum(d*u for d,u in zip(delta,frame["u"])) - c["b"]/2
    c["y"] = sum(d*v for d,v in zip(delta,frame["v"])) - c["t"]/2
    return clone


def stages(project):
    clone = deepcopy(project)
    fs = features(clone)
    clone["eigene"][0]["flaechen_features"] = fs[:1]
    add = volume(clone)
    clone["eigene"][0]["flaechen_features"] = []
    base = volume(clone)
    return {"base_mm3": base, "after_add_mm3": add, "add_mm3": add-base, "cut_mm3": add-volume(project)}


results = {label: record(project) for label,project in
           [("bestand",original),("klick_044",q44),("klick_053",q53),
            ("klick_044_mit_alter_konturmitte_in_der_ebene",move_in_plane(q44,original))]}
for label, project in (("bestand", original), ("klick_044", q44), ("klick_053", q53)):
    results[label].update(stages(project))
(folder / "F-Planvergleich.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
