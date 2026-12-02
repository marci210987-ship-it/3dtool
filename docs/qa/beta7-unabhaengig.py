"""Independent blind-hole probes and timing, executed inside FreeCADCmd."""
import json
import math
import os
from pathlib import Path
import statistics
import tempfile
import time

import FreeCAD as App
import Mesh
import MeshPart
import Part

from sidecar import fc_worker as worker
from sidecar.engine import generiere
from sidecar.layout import Projekt

V = App.Vector
output = Path(os.environ["B7_OUTPUT"])
output.mkdir(parents=True, exist_ok=True)
plate = Part.makeBox(30, 20, 6)
tool = Part.makeCylinder(6, 5, V(15, 10, 2))
axis = ((15, 10, 2), (15, 10, 7))


def evaluate(label, shape, reference, mesh=False, cutter=tool, line=axis):
    times, results = [], []
    for _ in range(3):
        start = time.perf_counter()
        try:
            result = worker._sack_pruefen(shape, cutter, line, mesh)
        except worker._SackNichtPruefbar as exc:
            result = "nicht prüfbar: " + str(exc)
        times.append(time.perf_counter() - start)
        results.append(result)
    return {
        "case": label, "expected": reference, "observed": results,
        "duration_seconds": times, "median_seconds": statistics.median(times),
        "faces": len(shape.Faces),
    }


def mesh_roundtrip(shape):
    mesh = MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.025, AngularDeflection=0.18)
    polyhedron = Part.Shape()
    polyhedron.makeShapeFromMesh(mesh.Topology, 0.1)
    return Part.makeSolid(polyhedron)


rows = []
hole = plate.cut(tool)
for diameter in (0.25, 0.5, 0.54, 0.6):
    vent = Part.makeCylinder(diameter / 2, 2.5, V(18, 10, 0))
    model = hole.cut(vent)
    assert model.isValid() and len(model.Solids) == 1
    assert all(not model.isInside(V(18, 10, z), 1e-8, False) for z in (.1, 1.99, 2.01, 5.9))
    row = evaluate(f"Bodenöffnung Ø {diameter}", model, "durchbruch")
    row["missing_floor_fraction"] = (diameter / 12) ** 2
    rows.append(row)
    if diameter == 0.5:
        model.exportStep(str(output / "berechnung.step"))
        rows.append(evaluate("STEP-Roundtrip Ø 0,50", Part.read(str(output / "berechnung.step")), "durchbruch"))
        rows.append(evaluate("STL-Roundtrip Ø 0,50", mesh_roundtrip(model), "durchbruch", True))

for label, cut, expected in (
    ("Oberseitige flache Tasche", Part.makeBox(7, 4, 2, V(18, 8, 4)), None),
    ("Oberseitige Tasche bis zum Lochboden", Part.makeBox(7, 4, 4.1, V(18, 8, 1.9)), "durchbruch"),
    ("Separater Querkanal unter intakter Decke", Part.makeBox(10, .25, .25, V(0, 9.875, 3.985)), "durchbruch"),
    ("Boden 0,5 µm dünn", Part.makeBox(30, 20, 2 - .0005), None),
    ("Boden 3 µm dünn", Part.makeBox(30, 20, 2 - .003), None),
):
    # The side cut extends to X=10 so that it reaches the Ø12 bore centered at X=15.
    model = hole.cut(cut)
    rows.append(evaluate(label, model, expected))
    if "Boden" in label:
        rows.append(evaluate("STL: " + label, mesh_roundtrip(model), expected, True))

hole.exportStep(str(output / "intakt.step"))
rows.extend([
    evaluate("Intakt CAD", hole, None),
    evaluate("Intakt STEP", Part.read(str(output / "intakt.step")), None),
    evaluate("Intakt STL", mesh_roundtrip(hole), None, True),
])
rotation = App.Placement(V(-12, 4, -10), App.Rotation(V(1, 0, 0), 27))
rotated_part, rotated_drill = hole.copy(), tool.copy()
rotated_part.Placement = rotation.multiply(rotated_part.Placement)
rotated_drill.Placement = rotation.multiply(rotated_drill.Placement)
rows.append(evaluate("Intakt, gedreht, global Z negativ", rotated_part, None, cutter=rotated_drill,
                     line=tuple(tuple(rotation.multVec(V(*a))) for a in axis)))
sphere = Part.makeSphere(12)
sphere_tool = Part.makeCylinder(2, 8, V(0, 0, 6))
rows.append(evaluate("Gekrümmter Eintritt an Kugel", sphere.cut(sphere_tool), None,
                     cutter=sphere_tool, line=((0, 0, 6), (0, 0, 14))))
rows.append(evaluate("Unklassifizierbares Werkzeug ohne ebene Kappe", plate, "nicht prüfbar",
                     cutter=Part.makeSphere(2, V(15, 10, 3))))

fixture = Path("docs/qa/beta7-unabhaengig/sackloch-boden-durchbruch.cadstudio.json")
project = Projekt.from_dict(json.loads(fixture.read_text()))
with tempfile.TemporaryDirectory() as folder:
    result = generiere(project, Path(folder))
    exported = {"ok": result["ok"]}
    if result["ok"]:
        shape = Part.read(result["teile"][0]["dateien"][0]["step"])
        exported.update(valid=shape.isValid(), solids=len(shape.Solids), volume_mm3=shape.Volume)
        exported["material_on_vent_axis"] = [
            [z, shape.isInside(V(18, 10, z), 1e-8, False)] for z in (.01, .5, 1., 1.99, 2.01, 2.4, 3., 5.9)
        ]
        bore = next(face.Surface for face in shape.Faces
                    if face.Surface.TypeId == "Part::GeomCylinder" and abs(face.Surface.Radius - 0.25) < 1e-8)
        exported["vent_diameter_mm"] = bore.Radius * 2

(output / "geometrie-und-laufzeit.json").write_text(
    json.dumps({"checks": rows, "product_export": exported}, ensure_ascii=False, indent=2) + "\n"
)
