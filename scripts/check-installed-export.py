"""Reopen the four files produced by the installed B8-01 UI scenario."""

import json
import math
import os
from pathlib import Path
import runpy
import subprocess
import sys


def verify_pocket(shape, report, material):
    # bbox liefert die minimale Ecke und die drei Kantenlängen.
    expected = (10, 0, 0, 60, 40, 24)
    assert all(math.isclose(a, b, abs_tol=0.001) for a, b in zip(report["bounds_mm"], expected)), report
    assert len(shape.Shells) == 1, shape.Shells
    assert math.isclose(shape.Volume, 60 * 40 * 24 - 8 * 6 * 4, abs_tol=1e-6), report
    probes = material(shape, 38, 21, [19.999, 20.001, 23.999])
    assert probes == [True, False, False], probes
    assert material(shape, 28, 21, [23.999]) == [True]
    print(json.dumps({**report, "pocket_xy_mm": [38, 21], "bottom_mm": 20,
                      "axis_material": probes}), flush=True)


def verify():
    import Part

    home = Path(os.environ["CADSTUDIO_HOME"])
    pocket = os.environ.get("CADSTUDIO_CHECK_INSTALLED_POCKET") == "1"
    if os.environ.get("CADSTUDIO_CHECK_INSTALLED_RECORDED") == "1":
        step = home / "qa-exports" / ("pocket" if pocket else "b8") / "E1.step"
    else:
        step = max(home.joinpath("export").rglob("*.step"), key=lambda file: file.stat().st_mtime_ns)
    os.environ["BETA8_QA_OUTPUT"] = str(home)
    probe = runpy.run_path("docs/qa/beta8-unabhaengig.py")
    files = {kind: str(step.with_suffix("." + kind)) for kind in ("step", "stl", "fcstd")}
    shape, report = probe["inspect"](files)
    if pocket:
        verify_pocket(shape, report, probe["material"])
        print("CADSTUDIO_INSTALLED_EXPORT_VERIFIED", flush=True)
        return
    assert all(math.isclose(a, b, abs_tol=0.001) for a, b in
               zip(report["bounds_mm"], (0, 0, 0, 61, 43, 4))), report
    cylinder, = [face for face in shape.Faces if isinstance(face.Surface, Part.Cylinder)]
    axis = cylinder.Surface.Axis
    center = cylinder.Surface.Center
    diameter = cylinder.Surface.Radius * 2
    assert math.isclose(abs(axis.z), 1, abs_tol=1e-8), axis
    assert math.isclose(center.x, 30.5, abs_tol=1e-6), center
    assert math.isclose(center.y, 21.5, abs_tol=1e-6), center
    assert math.isclose(diameter, 3.317, abs_tol=1e-6), diameter
    z_values = [vertex.Point.z for vertex in cylinder.Vertexes]
    bottom, top = min(z_values), max(z_values)
    assert math.isclose(bottom, 0.8, abs_tol=1e-6), bottom
    assert math.isclose(top, 4, abs_tol=1e-6), top
    probes = probe["material"](shape, center.x, center.y, [0.79, 0.81, 3.99])
    assert probes == [True, False, False], probes
    print(json.dumps({**report, "diameter_mm": diameter, "depth_mm": top - bottom,
                      "bottom_mm": bottom, "axis_material": probes}), flush=True)
    print("CADSTUDIO_INSTALLED_EXPORT_VERIFIED", flush=True)


if __name__ == "__main__":
    if os.environ.get("CADSTUDIO_CHECK_INSTALLED_NATIVE") == "1":
        try:
            verify()
        except Exception:
            import traceback
            traceback.print_exc()
            sys.stderr.flush()
            os._exit(1)
        os._exit(0)
    result = subprocess.run(
        [os.environ["FREECADCMD"]],
        input="import runpy; runpy.run_path('scripts/check-installed-export.py', run_name='__main__')\n",
        text=True,
        encoding="utf-8",
        errors="replace",
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=120,
        env={**os.environ, "CADSTUDIO_CHECK_INSTALLED_NATIVE": "1", "QT_QPA_PLATFORM": "offscreen",
             "CADSTUDIO_CHECK_INSTALLED_POCKET": "1" if "--pocket" in sys.argv else "0",
             "CADSTUDIO_CHECK_INSTALLED_RECORDED": "1" if "--recorded" in sys.argv else "0"},
    )
    print(result.stdout, end="")
    raise SystemExit(0 if result.returncode == 0 and "CADSTUDIO_INSTALLED_EXPORT_VERIFIED" in result.stdout else 1)
