"""Independent tessellation and mesh diagnostics. Run via FreeCADCmd."""
import json
import math
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

import FreeCAD as App
import Mesh
import MeshPart
import Part

from sidecar.cad_kernel.threemf import schreibe_3mf
from sidecar.fc_worker import _mesh_info, _tess_toleranz
from sidecar.stlcheck import pruefe_stl


def bench(path):
    out = []
    for d in (0.05, 0.057, 0.073, 0.177, 0.357, 8.0):
        for adaptive in (False, True):
            shape = Part.makeSphere(d / 2)
            tol = _tess_toleranz(shape) if adaptive else 0.08
            start = perf_counter()
            mesh = MeshPart.meshFromShape(Shape=shape, LinearDeflection=tol, AngularDeflection=0.174, Relative=False)
            meshing = perf_counter() - start
            mesh.write(str(path))
            assert mesh.isSolid()
            independent = Part.makeSphere(d / 2)
            start = perf_counter()
            vertices, triangles = independent.tessellate(tol)
            three_mf_seconds = perf_counter() - start
            three_mf = path.with_suffix(".3mf")
            schreibe_3mf(three_mf, [("Kugel", [tuple(v) for v in vertices], triangles)])
            bbox = mesh.BoundBox
            out.append({"diameter_mm": d, "adaptive": adaptive, "deflection_mm": tol,
                        "triangles": mesh.CountFacets, "bytes": path.stat().st_size,
                        "meshing_s": round(meshing, 6),
                        "3mf_triangles": len(triangles), "3mf_bytes": three_mf.stat().st_size,
                        "3mf_tessellation_s": round(three_mf_seconds, 6),
                        "volume_error_percent": abs(mesh.Volume - shape.Volume) * 100 / shape.Volume,
                        "maximum_extent_error_mm": max(abs(d - v) for v in (bbox.XLength, bbox.YLength, bbox.ZLength))})
    return out


def reject_cases(path):
    out = []
    for d in (0.057, 6):
        points, faces = Part.makeBox(d, d, d).tessellate(0.08)
        triangles = [tuple(points[i] for i in tri) for tri in faces]
        assert triangles
        for name, facets in (
            ("offen", triangles[:-1]),
            ("inkonsistente Orientierung", [tuple(reversed(triangles[0]))] + triangles[1:]),
            ("Selbstschnitt", triangles + [
                tuple(v + App.Vector(d*0.41, d*0.31, d*0.23) for v in tri) for tri in triangles
            ]),
        ):
            Mesh.Mesh(facets).write(str(path))
            if name == "Selbstschnitt":
                checked = _mesh_info(Mesh, path)
                assert checked["selbstschnitt"] and not checked["ok"], checked
            else:
                checked = pruefe_stl(path)
                assert not checked["ok"], checked
            out.append({"diameter_mm": d, "case": name, "rejected": not checked["ok"], "reason": checked.get("fehler")})
    return out


def measured_export(folder):
    stem = folder / "exporte" / "M-Messquader"
    if not stem.with_suffix(".step").exists():
        return None
    shape = Part.read(str(stem.with_suffix(".step")))
    mesh = Mesh.Mesh(str(stem.with_suffix(".stl")))
    result = []
    for item in (shape, mesh):
        b = item.BoundBox
        measured = [b.XLength, b.YLength, b.ZLength]
        assert all(math.isclose(a, s, abs_tol=1e-7) for a, s in zip(measured, (0.057, 0.063, 0.079)))
        result.append({"box_mm": measured, "volume_mm3": item.Volume})
    assert shape.isValid() and mesh.isSolid()
    return result


if __name__ == "__main__":
    folder = Path(os.environ["CADSTUDIO_QA_OUTPUT"])
    with TemporaryDirectory() as tmp:
        p = Path(tmp) / "mesh.stl"
        result = {"tessellation": bench(p), "invalid_meshes": reject_cases(p), "measured_export": measured_export(folder)}
    (folder / "beta3-native.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
