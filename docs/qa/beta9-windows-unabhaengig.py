"""Exercise and measure two bore scenarios in the installed Windows application."""
import json
import os
from pathlib import Path
import sys
import subprocess
import time

import uiautomation as auto

auto.SetGlobalSearchTimeout(4)
pid = int(sys.argv[1])
root = auto.GetRootControl()
window = next((w for w in root.GetChildren() if w.ProcessId == pid), None)
for _ in range(25):
    if window:
        break
    time.sleep(1)
    window = next((w for w in root.GetChildren() if w.ProcessId == pid), None)
if not window:
    raise RuntimeError(f"No Windows desktop window for installed process {pid}")

window.SetActive()
window.SetFocus()


def find(kind, name, contains=False):
    for _ in range(10):
        try:
            for control, _ in auto.WalkControl(window, maxDepth=40):
                label = control.Name.strip()
                if (kind is None or control.ControlTypeName == kind) and (
                    name in label if contains else label == name
                ):
                    return control
        except Exception:
            # Flüchtiger COM-Fehler der UI-Automation („An event was unable to invoke any of the subscribers“, _ctypes.COMError)
            # beim Durchlaufen der Steuerelemente: erneut versuchen statt abbrechen. Ein dauerhafter Fehler endet nach 10 Versuchen
            # in der RuntimeError unten.
            pass
        time.sleep(0.5)
    raise RuntimeError(f"{kind} unavailable: {name}")


def press(name):
    find("ButtonControl", name).GetInvokePattern().Invoke()


def action(name, kind=None):
    control = find(kind, name)
    try:
        control.GetInvokePattern().Invoke()
    except Exception:
        control.Click()


def wait_file(folder):
    for _ in range(20):
        files = sorted(folder.glob("*.cadstudio.json"), key=lambda f: f.stat().st_mtime)
        if files:
            return files[-1]
        time.sleep(0.5)
    raise RuntimeError(f"No project saved in {folder}")


def open_project(file):
    press("← Startseite")
    find("TextControl", "Projekt öffnen").Click()
    for _ in range(10):
        if any(c.Name in {"Open", "Öffnen"} for c in root.GetChildren()):
            break
        time.sleep(0.5)
    auto.SendKeys(str(file.resolve()) + "{Enter}", waitTime=0.3)
    time.sleep(1.0)


def export_project():
    press("Exportieren")
    press("Export berechnen & prüfen")
    for artifact in ("STL", "STEP", "3MF", "FCStd"):
        for _ in range(18):
            try:
                find("HyperlinkControl", artifact)
                break
            except RuntimeError:
                continue
        else:
            raise RuntimeError(f"Export link missing: {artifact}")


def measure_installed_export(since, expected):
    folder = Path(os.environ["CADSTUDIO_HOME"]) / "export"
    deadline = time.time() + 15
    while time.time() < deadline:
        files = [p for p in folder.rglob("*.step") if p.stat().st_mtime >= since - 1]
        if files:
            step = max(files, key=lambda p: p.stat().st_mtime)
            break
        time.sleep(0.5)
    else:
        raise RuntimeError("New installed STEP export not found")
    code = "import runpy; runpy.run_path('docs/qa/beta9-installer-messung.py', run_name='__main__')\n"
    run = subprocess.run(
        [os.environ["FREECADCMD"]], input=code, encoding="utf-8", errors="replace", timeout=60,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        env={**os.environ, "QA9_STEP": str(step), "QA9_EXPECTED": json.dumps(expected), "QT_QPA_PLATFORM": "offscreen"},
    )
    print(run.stdout, flush=True)
    assert run.returncode == 0 and "BETA9 INSTALLED GEOMETRY OK" in run.stdout, run.stdout


def text(name, value):
    field = find("EditControl", name)
    field.SetFocus()
    auto.SendKeys("{Ctrl}a" + value + "{Tab}", waitTime=0.15)


def start_new_part():
    button = find("ButtonControl", "Neues Bauteil")
    button.Click()
    try:
        find("EditControl", "B")
    except RuntimeError:
        button = find("ButtonControl", "Neues Bauteil")
        button.GetInvokePattern().Invoke()
        find("EditControl", "B")


def select_sackloch():
    for _ in range(3):
        combo = find("ComboBoxControl", "Bohrungsart")
        combo.SetFocus()
        auto.SendKeys("{Home}{Down}", waitTime=0.25)
        auto.SendKeys("{Tab}", waitTime=0.25)
        try:
            find("EditControl", "Tiefe (mm)")
            return
        except RuntimeError:
            pass
    raise RuntimeError("Could not select Sackloch in Bohrungsart")


try:
    start_new_part()
    project_dir = Path(os.environ["CADSTUDIO_HOME"]) / "projekte"
    text("B", "61")
    text("T", "43")
    text("H", "4")
    press("+ Hinzufügen")
    text("Z (mm)", "2")
    press("Bohrung")
    select_sackloch()
    text("Durchmesser Ø (mm)", "3,317")
    text("Tiefe (mm)", "3,2")
    press("Bohrung setzen")
    press("Auswählen")
    gespeichert_seit = time.time()
    press("Speichern")
    for _ in range(30):
        neu = [f for f in project_dir.glob("*.cadstudio.json") if f.stat().st_mtime >= gespeichert_seit - 1]
        if neu:
            break
        time.sleep(0.5)
    else:
        raise RuntimeError("B8-01 project was not saved")
    b8 = json.loads(sorted(neu, key=lambda f: f.stat().st_mtime)[-1].read_text(encoding="utf-8"))["eigene"][0]["formen"]
    assert b8[0]["z_mm"] == 2 and b8[0]["h_mm"] == 4, b8[0]
    assert b8[1]["sackloch"] is True and b8[1]["z_mm"] == 2.8 and abs(b8[1]["h_mm"] - 4.2) < 1e-9, b8[1]
    before_raised = time.time()
    export_project()
    measure_installed_export(before_raised, [[30.5, 21.5, 1.6585, 0.8, 4.0, 0.79, 3.99]])
    print("Windows UI Automation: B8-01 independently measured", flush=True)

    press("← Zurück zur Workbench")
    text("B", "20")
    text("T", "12")
    text("H", "6")
    press("+ Hinzufügen")
    text("X (mm)", "12")
    text("Y (mm)", "8")
    text("Z (mm)", "6")
    press("Bohrung")
    select_sackloch()
    text("Durchmesser Ø (mm)", "2,137")
    text("Tiefe (mm)", "2,1")
    press("Bohrung setzen")
    press("Auswählen")
    press("Speichern")
    multi = wait_file(project_dir)
    for _ in range(20):
        data = json.loads(multi.read_text(encoding="utf-8"))["eigene"][0]
        if len(data["formen"]) == 4:
            break
        time.sleep(0.5)
        multi = wait_file(project_dir)
    first, first_hole, selected, new_hole = data["formen"]
    assert abs(new_hole["x"] - 22) < 1e-8 and abs(new_hole["y"] - 14) < 1e-8, new_hole
    binding = next(item for item in data["bedingungen"] if item["ziel"] == new_hole["fid"])
    assert binding["quelle"] == selected["fid"], binding
    open_project(multi)
    before_multi = time.time()
    export_project()
    measure_installed_export(before_multi, [
        [30.5, 21.5, 1.6585, 0.8, 4.0, 0.79, 3.99],
        [22, 14, 1.0685, 7.9, 10.0, 7.89, 9.99],
    ])
    print("Windows UI Automation: second body binding saved, reopened and independently measured", flush=True)
except Exception:
    for control, depth in auto.WalkControl(window, maxDepth=40):
        if control.Name and depth < 40:
            print(f"{depth}: {control.ControlTypeName}: {control.Name}")
    raise
