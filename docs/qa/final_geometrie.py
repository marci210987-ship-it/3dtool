"""Run inside FreeCADCmd after the final Playwright QA suite."""
import json
import math
import os
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import Mesh
import Part

from freecad_check import bbox, contains, pruefen

NS = {"m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"}
EXPECTED = {
    "G-montageadapter-1": 64 * 32 * 5 - 2 * math.pi * 2.5**2 * 5,
    "H-sensoraufnahme-1": 58 * 37 * 15 - 17 * 9 * 2,
    "H-sensoraufnahme-2": 22 * 18 * 5,
    "I-kalibrierplaettchen-1": 28 * 18 * 3 + 0.05 * 8 * 5,
}


def mesh_from_3mf(path):
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        model = ElementTree.fromstring(archive.read("3D/3dmodel.model"))
    assert model.attrib["unit"] == "millimeter"
    build = model.findall("m:build/m:item", NS)
    objects = model.findall("m:resources/m:object", NS)
    assert len(build) == len(objects) == 1
    assert build[0].attrib["objectid"] == objects[0].attrib["id"]
    assert "transform" not in build[0].attrib
    points = [tuple(float(p.attrib[axis]) for axis in "xyz")
              for p in model.findall(".//m:vertex", NS)]
    triangles = [tuple(int(f.attrib["v" + str(i)]) for i in range(1, 4))
                 for f in model.findall(".//m:triangle", NS)]
    assert all(len(set(face)) == 3 and all(0 <= i < len(points) for i in face)
               for face in triangles)
    edges = Counter(tuple(sorted((a, b))) for i, j, k in triangles
                    for a, b in ((i, j), (j, k), (k, i)))
    assert set(edges.values()) == {2}
    return Mesh.Mesh([tuple(points[i] for i in face) for face in triangles])


def verify(folder):
    reports = pruefen(folder / "exporte")
    names = {report["modell"] for report in reports}
    assert len(names) == 11 and set(EXPECTED) <= names, names
    for report in reports:
        name = report["modell"]
        mesh = mesh_from_3mf(folder / "exporte" / (name + ".3mf"))
        assert mesh.isSolid()
        assert all(abs(a - b) < 0.002 for a, b in zip(bbox(mesh), report["stl_mm"]))
        assert math.isclose(mesh.Volume, report["stl_mm3"], rel_tol=0.001)
        report["3mf_gegen_stl_geprueft"] = True
        if name in EXPECTED:
            assert math.isclose(report["step_mm3"], EXPECTED[name], abs_tol=0.06), report
            report["soll_mm3"] = EXPECTED[name]
        if name == "I-kalibrierplaettchen-1":
            shape = Part.read(str(folder / "exporte" / (name + ".step")))
            for x, is_inside in [(5.999, False), (6.001, True), (6.049, True), (6.051, False)]:
                assert contains(shape, (x, 8, 5)) == is_inside
            report["rippenbreite_mm"] = 0.05
        if name == "H-sensoraufnahme-1":
            shape = Part.read(str(folder / "exporte" / (name + ".step")))
            angles = [math.degrees(math.acos(min(1, abs(f.normalAt(0, 0).z))))
                      for f in shape.Faces if isinstance(f.Surface, Part.Plane)]
            angle = min(angles, key=lambda a: abs(a - 20))
            assert abs(angle - 20) < 0.03
            report["neigung_grad"] = angle
        project, index = name.rsplit("-", 1)
        preview_file = folder / "projekte" / (project + ".vorschau.json")
        if preview_file.is_file():
            preview = json.loads(preview_file.read_text())[int(index) - 1]
            expected_box = report.get("step_mm", report["stl_mm"])
            assert all(abs(expected_box[i + 3] - (preview["bbox_mm"][i + 3] - preview["bbox_mm"][i])) < 0.03
                       for i in range(3)), (name, preview, expected_box)
            assert math.isclose(preview["volumen_mm3"], report.get("step_mm3", report["stl_mm3"]),
                                rel_tol=0.002, abs_tol=0.11), (name, preview, report)
            report["vorschau"] = preview
    return reports


if __name__ == "__main__":
    target = Path(os.environ["CADSTUDIO_QA_OUTPUT"])
    (target / "final-geometrie.json").write_text(
        json.dumps(verify(target), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
