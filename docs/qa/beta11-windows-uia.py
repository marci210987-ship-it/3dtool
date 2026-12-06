"""Exercise the installed app using Windows UI Automation instead of WebView debugging.

Variante für 0.9.4-beta.11 (unveränderte Szenarien der Beta-9-Fassung; B9-01/B9-02 sind durch Playwright und native FreeCAD-Tests abgedeckt).
Beta.8: (Kopie von beta5-windows-uia.py). Anforderungsänderung: Die Sackloch-Durchbruchprüfung ist abgeschaltet;
neben dem gültigen Sackloch (Restboden 0,287 mm) wird das zu tiefe Sackloch (Ø 3,317 mm, Tiefe 4,7317 mm in 4 mm Material)
übernommen und exportiert (früher: abgelehnt). Danach folgen Altprojekt, Maßkopplung und die Beta-7-Fixture mit Öffnung von
unten im Sacklochboden (früher: Export gesperrt, jetzt: exportierbar).
"""
import json
import os
from pathlib import Path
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


def text(name, value):
    field = find("EditControl", name)
    field.SetFocus()
    auto.SendKeys("{Ctrl}a" + value + "{Tab}", waitTime=0.15)


def beta13():
    press("← Zurück zur Workbench")
    fixture = Path("docs/qa/beta12-abschluss-nachweise/installer-beta13.cadstudio.json")
    expected = json.loads(fixture.read_text(encoding="utf-8"))
    open_project(fixture)
    press("Prüfquader")
    find(None, "60 × 40 × 20 mm", contains=True)
    press("Messen")
    text("X (mm)", "10")
    text("Z (mm)", "2")
    text("Höhe (mm)", "24")
    press("Gesamtmaß")
    find(None, "Abmessung (Lokal) 60 × 40 × 24 mm", contains=True)
    print("BETA13_UI_MESSEN: 60 × 40 × 24 mm nach einem Klick", flush=True)
    press("Fertig")
    press("Speichern")
    saved = wait_file(Path(os.environ["CADSTUDIO_HOME"]) / "projekte")
    for _ in range(30):
        gespeichert = json.loads(saved.read_text(encoding="utf-8"))
        if gespeichert["name"] == expected["name"]:
            break
        time.sleep(0.5)
        saved = wait_file(Path(os.environ["CADSTUDIO_HOME"]) / "projekte")
    assert gespeichert["name"] == expected["name"], gespeichert["name"]
    assert gespeichert["notiz"] == expected["notiz"]
    assert gespeichert["boxen"][0]["notiz"] == expected["boxen"][0]["notiz"]
    part = gespeichert["eigene"][0]
    form, = part["formen"]
    feature, = part["flaechen_features"]
    assert (form["x"], form["z_mm"], form["h_mm"]) == (10, 2, 24), form
    before = expected["eigene"][0]["flaechen_features"][0]
    assert feature["formbezug"]["fid"] == form["fid"]
    assert feature["ebene"]["ursprung"] == [40, 20, 26], feature
    assert feature["kontur"] == before["kontur"] and feature["tiefe_mm"] == 4, feature
    print("BETA13_UI_SPEICHERN: Notizen erhalten, Taschenebene mitgeführt", flush=True)
    open_project(saved)
    press("Prüfquader")
    find(None, "Tasche auf Fläche 1", contains=True)
    export_project()
    print("BETA13_UI_EXPORT: Projekt wieder geöffnet und vier Formate exportiert", flush=True)


if "--beta13" in sys.argv:
    beta13()
    sys.exit(0)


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
    text("Tiefe (mm)", "3,713")
    press("Bohrung setzen")
    # Das zu tiefe Sackloch (4,7317 mm in 4 mm Material) folgt als zweites Loch im selben Ort: Es entfernt den Restboden von
    # 0,287 mm und wird ohne Durchbruchsperre übernommen (ein zweites Loch ohne Materialabtrag wäre ein Abtragsfehler).
    text("Tiefe (mm)", "4,7317")
    press("Bohrung setzen")
    print("Windows UI Automation: too deep blind hole accepted (no breakthrough check)", flush=True)
    press("Auswählen")
    press("Speichern")
    project_dir = Path(os.environ["CADSTUDIO_HOME"]) / "projekte"
    saved = wait_file(project_dir)
    formen = json.loads(saved.read_text(encoding="utf-8"))["eigene"][0]["formen"]
    hole, deep = formen[1], formen[2]
    assert deep["sackloch"] is True and deep["z_mm"] == 0 and abs(deep["h_mm"] - 5.7317) < 1e-9, deep
    assert hole["sackloch"] is True and hole["z_mm"] == 0.287, hole
    print("Windows UI Automation: deep and valid blind holes added and saved with marker", flush=True)
    open_project(saved)
    export_project()
    print("Windows UI Automation: saved blind hole opened and exported", flush=True)

    press("← Zurück zur Workbench")
    open_project(Path("docs/qa/beta3-fixtures/Kegelstumpf-Alt.cadstudio.json"))
    action("E1 · Kegelstumpf", "ButtonControl")
    press("Duplizieren")
    find("TextControl", "Bestandsmaß", contains=True)
    press("Speichern")
    legacy = json.loads(wait_file(project_dir).read_text(encoding="utf-8"))
    assert [t["formen"][0]["r2"] for t in legacy["eigene"]] == [0.0125, 0.0125]
    print("Windows UI Automation: legacy project opened, duplicated and saved with notice", flush=True)

    open_project(Path("docs/qa/beta4-nachweise/T-breitenkopplung.cadstudio.json"))
    find("TextControl", "Die Kopplung ergibt für die Breite 0,049 mm", contains=True)
    action("E1 · Eigenes Teil 1", "ButtonControl")
    summary = find("ButtonControl", "Erweiterte Bauteil-Einstellungen")
    summary.SetFocus()
    auto.SendKeys("{Enter}", waitTime=0.25)
    press("Bearbeiten")
    text("Versatz Breite (mm, z. B. -4)", "-5")
    press("Bedingung übernehmen")
    press("Speichern")
    corrected = json.loads(wait_file(project_dir).read_text(encoding="utf-8"))
    assert corrected["eigene"][0]["formen"][1]["b"] == 3.12731
    export_project()
    print("Windows UI Automation: saved constraint diagnosed, repaired, and exported", flush=True)

    press("← Zurück zur Workbench")
    open_project(Path("docs/qa/beta7-unabhaengig/sackloch-boden-durchbruch.cadstudio.json"))
    export_project()
    print("Windows UI Automation: floor-opening fixture exported (intentional overlap allowed)", flush=True)

    # B8-01: Platte 61 x 43 x 4 mm lokal um 2 mm angehoben, Sackloch Ø 3,317 mm, 3,2 mm tief: Start an der Oberkante (6 mm)
    press("← Zurück zur Workbench")
    press("← Startseite")
    press("Neues Bauteil")
    try:
        press("OK")  # Dialog „Ungespeicherte Änderungen verwerfen …“ bestätigen, falls er erscheint
    except RuntimeError:
        pass
    text("B", "61")
    text("T", "43")
    text("H", "4")
    press("+ Hinzufügen")
    text("Z (mm)", "2")
    press("Bohrung")
    combo = find("ComboBoxControl", "Bohrungsart")
    combo.SetFocus()
    auto.SendKeys("{Home}{Down}{Tab}", waitTime=0.2)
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
    export_project()
    print("Windows UI Automation: B8-01 blind hole in raised plate starts at the top edge (z 2.8, exported)", flush=True)
except Exception:
    for control, depth in auto.WalkControl(window, maxDepth=40):
        if control.Name and depth < 40:
            print(f"{depth}: {control.ControlTypeName}: {control.Name}")
    raise
