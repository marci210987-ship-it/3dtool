"""FreeCAD geometry probes for beta.6. Run with FreeCADCmd from the repository root."""
import json
import math
import os
from pathlib import Path

import FreeCAD as App
import Part

from sidecar import fc_worker as worker

V = App.Vector
output = Path(os.environ["BETA6_QA_OUTPUT"])
output.mkdir(parents=True, exist_ok=True)
rows = []


def cylinder(x, y, z, radius, length, direction=(0, 0, 1)):
    return Part.makeCylinder(radius, length, V(x, y, z), V(*direction))


def hole(x, y, z, radius=2, length=5):
    return cylinder(x, y, z, radius, length), ((x, y, z), (x, y, z + length))


def first(name, body, tool, axis, expected):
    assert body.isValid() and len(body.Solids) == 1
    final = body.cut(tool)
    assert final.isValid() and len(final.Solids) == 1
    axial_floor = worker._boden_dicke(body, axis)
    refused = axial_floor <= worker.KONTAKT_TOL_MM or worker._sack_oeffnungen(body, tool, axis)
    row = {"case": name, "expected_export": expected, "accepted": not refused,
           "body_mm3": body.Volume, "result_mm3": final.Volume, "axial_floor_mm": axial_floor}
    rows.append(row)
    return final, row


def later(name, body, tool, axis, operation, expected):
    initial, _ = first(name + " / Bohrung", body, tool, axis, True)
    final = initial.cut(operation)
    assert final.isValid() and len(final.Solids) == 1
    worker._SACK_REGISTER.clear()
    worker._sack_registrieren("Form 2", 2, tool)
    try:
        worker._sack_schritt(initial, final)
    except worker.FormFehler as error:
        accepted, diagnostic = False, str(error)
    else:
        accepted, diagnostic = True, None
    finally:
        worker._SACK_REGISTER.clear()
    rows.append({"case": name, "expected_export": expected, "accepted": accepted,
                 "result_mm3": final.Volume, "diagnostic": diagnostic,
                 "distance_mm": initial.cut(final).distToShape(tool)[0]})
    return final


base = Part.makeBox(30, 20, 6)
tool, axis = hole(15, 10, 2)
for name, op, valid in (
    ("Konzentrische Senkung", cylinder(15, 10, 5, 3.2, 2), True),
    ("Planschnitt der Oberseite", Part.makeBox(32, 22, 3, V(-1, -1, 5)), True),
    ("Lokale flache Bearbeitung am Eintritt", Part.makeBox(6, 3, 2, V(12, 9.5, 5)), True),
    ("Spätere Tasche durch den Lochboden", Part.makeBox(3, 3, 3, V(15.5, 8.5, 0)), False),
    ("Kantentangente später", cylinder(19, 10, 2, 2, 5), True),
    ("Spätere Bohrung, Wand 0,000008 mm", cylinder(19.000008, 10, 2, 2, 5), True),
    ("Spätere Bohrung, Wand 0,000012 mm", cylinder(19.000012, 10, 2, 2, 5), True),
):
    subsequent = later(name + " nach Sackloch", base, tool, axis, op, valid)
    reversed_shape, row = first(name + " vor Sackloch", base.cut(op), tool, axis, valid)
    row["coincident_result"] = abs(subsequent.Volume - reversed_shape.Volume) < 1e-8
    if name in {"Konzentrische Senkung", "Planschnitt der Oberseite"}:
        row["symmetric_difference_mm3"] = (
            subsequent.cut(reversed_shape).Volume + reversed_shape.cut(subsequent).Volume
        )
        assert row["symmetric_difference_mm3"] < 1e-8
    row["floor_material"] = reversed_shape.isInside(V(15, 10, 1.99), 1e-8, False)
    row["side_floor_material"] = reversed_shape.isInside(V(16.6, 10, 1.99), 1e-8, False)

for name, body, cut, line, expected in (
    ("Ursprüngliche versetzte Tasche", base.cut(Part.makeBox(4, 5, 3, V(16, 8, 0))), tool, axis, False),
    ("Seitendurchbruch, Achsenboden vorhanden", base, *hole(1.5, 10, 2), False),
    ("Dünner Boden 0,002 mm", base, *hole(15, 10, .002, length=6.9), True),
    ("Dünne Seitenwand 0,001 mm", base, *hole(2.001, 10, 2), True),
    ("Seitentangente", base, *hole(2, 10, 2), True),
    ("Kleinstsackloch Ø 0,057", base, *hole(15, 10, 5.9433, radius=.0285, length=1.0567), True),
    ("Kleinstkörper 0,2 × 0,2 × 0,08 mm", Part.makeBox(.2, .2, .08),
     *hole(.1, .1, .0233, radius=.0285, length=.1), True),
    ("Großer Körper, Kleinstsackloch", Part.makeBox(245, 220, 100), *hole(120, 110, 99.9433, radius=.0285, length=1.0567), True),
    ("Kugelfläche", Part.makeSphere(12), *hole(0, 0, 8), True),
    ("Seitwärts gebohrt", base, cylinder(26, 10, 3, 1.2, 5, (1, 0, 0)), ((26, 10, 3), (31, 10, 3)), True),
):
    first(name, body, cut, line, expected)

# Joint rotation and translation preserve the CAD geometry and its blind floor.
angle = App.Rotation(V(1, 2, 0), 33)
offset = V(-8, 2, -11)
transform = App.Placement(offset, angle)
rotated_body = base.copy()
rotated_tool = tool.copy()
rotated_body.Placement = transform.multiply(rotated_body.Placement)
rotated_tool.Placement = transform.multiply(rotated_tool.Placement)
first("Gedreht und ins negative Z verschoben", rotated_body, rotated_tool,
      tuple(tuple(transform.multVec(V(*a))) for a in axis), True)

# A single steep planar face opens the hole. Its normal makes ~79° with the drilling direction.
cross_section = [V(0, 0, 0), V(10, 0, 0), V(10, 0, 53), V(0, 0, 3)]
steep = Part.Face(Part.makePolygon(cross_section + cross_section[:1])).extrude(V(0, 10, 0))
shape, row = first("Einzige Eintrittsfläche auf steiler Rampe", steep,
                   *hole(5, 5, 20, radius=1, length=20), True)
row["entry_normal_dot"] = 1 / math.sqrt(26)
row["floor_probe"] = shape.isInside(V(5, 5, 19.99), 1e-8, False)
row["closed_side_probe"] = shape.isInside(V(6.01, 5, 22), 1e-8, False)
# Maintain the same registered blind hole across three independent modifications.
chain = base.cut(tool)
worker._SACK_REGISTER.clear()
worker._sack_registrieren("Form 2", 2, tool)
try:
    for label, cut, expected in (
        ("Kantenferne Tasche", Part.makeBox(4, 4, 2, V(2, 2, 5)), True),
        ("Benachbartes Loch ohne Kontakt", cylinder(21, 10, 3, 1, 4), True),
        ("Versetzte Tasche öffnet den Boden", Part.makeBox(3, 3, 3, V(15.5, 8.5, 0)), False),
    ):
        updated = chain.cut(cut)
        assert updated.isValid() and len(updated.Solids) == 1
        try:
            worker._sack_schritt(chain, updated)
        except worker.FormFehler:
            accepted = False
        else:
            accepted = True
        rows.append({"case": "Schnittfolge: " + label, "expected_export": expected,
                     "accepted": accepted, "result_mm3": updated.Volume})
        chain = updated
finally:
    worker._SACK_REGISTER.clear()

output.joinpath("geometrie-matrix.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
