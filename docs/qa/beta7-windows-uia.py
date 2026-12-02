"""Repeat the common installed UI flow, then observe the beta.7 floor-opening case."""
from pathlib import Path
import runpy

ui = runpy.run_path("docs/qa/beta5-windows-uia.py")
ui["press"]("← Zurück zur Workbench")
ui["open_project"](Path("docs/qa/beta7-unabhaengig/sackloch-boden-durchbruch.cadstudio.json"))
ui["press"]("Exportieren")
ui["press"]("Export berechnen & prüfen")
try:
    ui["find"]("HyperlinkControl", "STEP")
except RuntimeError:
    ui["find"]("TextControl", "Das Sackloch würde das Bauteil durchbrechen", contains=True)
    print("B7 floor-opening fixture: installed UI rejected the export", flush=True)
else:
    print("B7 floor-opening fixture: installed UI offered STEP export despite the opening", flush=True)
