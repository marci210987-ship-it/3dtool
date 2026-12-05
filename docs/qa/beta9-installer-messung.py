"""Measure geometry exported from the installed Windows application."""
import json
import math
import os
from pathlib import Path

import FreeCAD as App
import Mesh
import Part

step = Path(os.environ["QA9_STEP"])
shape = Part.read(str(step))
assert shape.isValid() and len(shape.Solids) == 1
assert Mesh.Mesh(str(step.with_suffix(".stl"))).isSolid()
assert step.with_suffix(".3mf").is_file()
doc = App.openDocument(str(step.with_suffix(".FCStd")))
doc.recompute()
assert any(obj.Shape.isValid() and len(obj.Shape.Solids) == 1 and
           math.isclose(obj.Shape.Volume, shape.Volume, abs_tol=0.001)
           for obj in doc.Objects if hasattr(obj, "Shape") and not obj.Shape.isNull())
cylinders = [face for face in shape.Faces if isinstance(face.Surface, Part.Cylinder)]
expected = json.loads(os.environ["QA9_EXPECTED"])
assert len(cylinders) == len(expected), len(cylinders)
for x, y, radius, bottom, top, material_z, empty_z in expected:
    cylinder, = [face for face in cylinders if abs(face.Surface.Radius - radius) < 1e-8]
    axis = cylinder.Surface.Axis
    center = cylinder.Surface.Center
    actual = [center.x, center.y, cylinder.Surface.Radius, cylinder.BoundBox.ZMin, cylinder.BoundBox.ZMax]
    assert all(abs(a - b) < 1e-7 for a, b in zip(actual, [x, y, radius, bottom, top])), actual
    assert abs(axis.z) > 1 - 1e-8
    assert shape.isInside(App.Vector(x, y, material_z), 1e-8, False)
    assert not shape.isInside(App.Vector(x, y, empty_z), 1e-8, False)
    print("Cylinder x/y/r/zmin/zmax:", actual, flush=True)
print("BETA9 INSTALLED GEOMETRY OK", flush=True)
