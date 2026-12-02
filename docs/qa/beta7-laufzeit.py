"""Misst die Exportdauer ganzer Projekte mit und ohne Sackloch-Prüfung (Aufruf: python docs/qa/beta7-laufzeit.py <FreeCADCmd> [Ausgabe.json])."""
import json
import statistics
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, ".")
from sidecar.eigenteil import Eigenteil  # noqa: E402
from sidecar.engine import generiere  # noqa: E402
from sidecar.layout import Projekt  # noqa: E402

FC = sys.argv[1]


def teil(formen):
    return Projekt(nur_eigene=True, eigene=[Eigenteil.from_dict({"id": "t", "name": "T", "hoehe_mm": 8, "boden_mm": 0, "anzahl": 1, "formen": formen})])


platte = {"typ": "rechteck", "x": 0, "y": 0, "b": 60, "t": 40, "loch": False, "h_mm": 8}


def sack(x, y, marker=True, z=3.0):
    d = {"typ": "kreis", "x": x, "y": y, "r": 1.25, "z_mm": z, "h_mm": 6.0, "loch": True}
    if marker:
        d["sackloch"] = True
    return d


senk = lambda x, y: {"typ": "kreis", "x": x, "y": y, "r": 2.5, "z_mm": 7.0, "h_mm": 2.0, "loch": True}  # noqa: E731
punkte = [(10 + 10 * i, 12 + 8 * j) for i in range(5) for j in range(3)]
faelle = {
    "Platte ohne Sackloch": [platte],
    "Platte, 1 Sackloch (markiert)": [platte, sack(30, 20)],
    "Platte, 1 Sackloch (ohne Marker, Altprojekt)": [platte, sack(30, 20, marker=False)],
    "Platte, 5 Sacklöcher (markiert)": [platte] + [sack(*p) for p in punkte[:5]],
    "Platte, 15 Sacklöcher (markiert)": [platte] + [sack(*p) for p in punkte],
    "Platte, 15 Sacklöcher (ohne Marker)": [platte] + [sack(*p, marker=False) for p in punkte],
    "Platte, Sackloch + Senkung": [platte, sack(30, 20), senk(30, 20)],
}
ergebnis = []
for name, formen in faelle.items():
    zeiten, ok = [], None
    for _ in range(3):
        with tempfile.TemporaryDirectory() as tmp:
            t0 = time.perf_counter()
            res = generiere(teil(formen), Path(tmp), freecad_pfad=FC)
            zeiten.append(time.perf_counter() - t0)
            ok = bool(res.get("ok"))
    ergebnis.append({"fall": name, "ok": ok, "median_s": round(statistics.median(zeiten), 2), "zeiten_s": [round(z, 2) for z in zeiten]})
    print("%-48s ok=%-5s median %.2f s  %s" % (name, ok, statistics.median(zeiten), [round(z, 2) for z in zeiten]), flush=True)
if len(sys.argv) > 2:
    Path(sys.argv[2]).write_text(json.dumps(ergebnis, indent=1, ensure_ascii=False), encoding="utf-8")
