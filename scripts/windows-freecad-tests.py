"""Run the full suite with the portable FreeCAD distribution used by Windows CI."""

import os
from pathlib import Path
import subprocess
import sys
import unittest


ROOT = Path(__file__).resolve().parents[1]
NATIVE_MODULES = ("test_qa_audit", "test_stl_plus_quader", "test_usb_organizer_regressions", "test_massmatrix_native", "test_qa_schnittvolumen_native", "test_sackloch_native", "test_sackloch_matrix_native", "test_bohrung_hoehenbezug_native", "test_audit_koerper_native", "test_bauraum_profil_native")
NATIVE_FLAG = "CADSTUDIO_CI_FREECAD_TESTS"
NATIVE_DONE = "CADSTUDIO_CI_FREECAD_TESTS_FINISHED"


def test_cases(suite):
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            yield from test_cases(item)
        else:
            yield item


def main():
    sys.path.insert(0, str(ROOT))
    native = os.environ.get(NATIVE_FLAG) == "1"
    discovered = unittest.defaultTestLoader.discover(str(ROOT / "tests"))
    selected = unittest.TestSuite(
        test for test in test_cases(discovered)
        if (test.id().split(".")[0] in NATIVE_MODULES) == native
    )
    if not selected.countTestCases():
        raise RuntimeError("No tests discovered")
    result = unittest.TextTestRunner(verbosity=2).run(selected)
    if native:
        # FreeCADCmd runs an interactive Python console. Flush and exit explicitly.
        from sidecar.engine import _vorschau_schliessen
        _vorschau_schliessen()
        print(NATIVE_DONE, flush=True)
        sys.stderr.flush()
        os._exit(0 if result.wasSuccessful() else 1)

    env = {**os.environ, NATIVE_FLAG: "1", "QT_QPA_PLATFORM": "offscreen"}
    command = "import runpy; runpy.run_path('scripts/windows-freecad-tests.py', run_name='__main__')\n"
    try:
        run = subprocess.run(
            [os.environ["FREECADCMD"]], input=command, encoding="utf-8", errors="replace",
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, cwd=ROOT, env=env, timeout=600,
        )
    except subprocess.TimeoutExpired as exc:
        # TimeoutExpired carries bytes even with subprocess text mode enabled.
        if exc.stdout:
            print(exc.stdout.decode("utf-8", errors="replace"), end="", flush=True)
        raise
    print(run.stdout, end="", flush=True)
    return 0 if result.wasSuccessful() and run.returncode == 0 and NATIVE_DONE in run.stdout else 1


if __name__ == "__main__":
    raise SystemExit(main())
