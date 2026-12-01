"""Exercise the installed app using Windows UI Automation instead of WebView debugging."""
import sys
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
        for control, _ in auto.WalkControl(window, maxDepth=40):
            label = control.Name.strip()
            if control.ControlTypeName == kind and (
                name in label if contains else label == name
            ):
                return control
        time.sleep(0.5)
    raise RuntimeError(f"{kind} unavailable: {name}")


def press(name):
    find("ButtonControl", name).GetInvokePattern().Invoke()


def text(name, value):
    field = find("EditControl", name)
    field.SetFocus()
    auto.SendKeys("{Ctrl}a" + value + "{Tab}", waitTime=0.15)


try:
    press("Neues Bauteil")
    text("B", "61")
    text("T", "43")
    text("H", "4")
    press("+ Hinzufügen")
    press("Bohrung")
    combo = find("ComboBoxControl", "Bohrungsart")
    combo.SetFocus()
    auto.SendKeys("{Home}{Down}{Tab}", waitTime=0.2)
    text("Durchmesser Ø (mm)", "3,317")
    text("Tiefe (mm)", "4,7317")
    press("Bohrung setzen")
    find("TextControl", "Das Sackloch würde das Bauteil durchbrechen", contains=True)
    print("Windows UI Automation: original invalid blind hole rejected", flush=True)
    text("Tiefe (mm)", "3,713")
    press("Bohrung setzen")
    press("Auswählen")
    press("Speichern")
    print("Windows UI Automation: valid blind hole added and save invoked", flush=True)
except Exception:
    for control, depth in auto.WalkControl(window, maxDepth=40):
        if control.Name and depth < 40:
            print(f"{depth}: {control.ControlTypeName}: {control.Name}")
    raise
