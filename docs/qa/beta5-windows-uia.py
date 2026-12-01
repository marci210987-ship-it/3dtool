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


def press(name):
    button = window.ButtonControl(Name=name, searchDepth=45)
    if not button.Exists(8):
        raise RuntimeError(f"Button unavailable: {name}")
    button.GetInvokePattern().Invoke()


def text(name, value):
    field = window.EditControl(Name=name, searchDepth=45)
    if not field.Exists(8):
        raise RuntimeError(f"Input unavailable: {name}")
    field.SetFocus()
    auto.SendKeys("{Ctrl}a" + value + "{Tab}", waitTime=0.15)


try:
    press("Neues Bauteil")
    text("Breite (mm)", "61")
    text("Tiefe (mm)", "43")
    text("Höhe (mm)", "4")
    press("Hinzufügen")
    press("Bohrung")
    combo = window.ComboBoxControl(Name="Bohrungsart", searchDepth=45)
    if not combo.Exists(8):
        raise RuntimeError("Bohrungsart unavailable")
    combo.SetFocus()
    auto.SendKeys("{Home}{Down}{Tab}", waitTime=0.2)
    text("Durchmesser Ø (mm)", "3,317")
    text("Tiefe (mm)", "4,7317")
    press("Bohrung setzen")
    alert = window.TextControl(
        SubName="Das Sackloch würde das Bauteil durchbrechen", searchDepth=45,
    )
    if not alert.Exists(8):
        raise RuntimeError("Expected through-hole diagnostic missing")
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
