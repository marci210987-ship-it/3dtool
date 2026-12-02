"""Vergleicht die erneut exportierten Praxisprojekte A–N mit den Referenzdaten der unabhängigen QA (beta.6).

Aufruf in FreeCADCmd aus dem Repository-Stamm; CADSTUDIO_QA_OUTPUT zeigt auf den Ordner mit `exporte/`, BETA7_QA_OUTPUT
auf das Ausgabeverzeichnis. Je Modell: STEP gültig und ein Solid, STEP-Volumen/-Hülle gegen Referenz, STL geschlossen und
Volumen gegen Referenz, 3MF-Dreiecke gegen STL, FCStd neu berechenbar.
"""
import json
import os
import sys
from pathlib import Path

import FreeCAD as App
import Mesh
import Part

sys.path[:0] = [".", "docs/qa"]
from final_geometrie import mesh_from_3mf  # noqa: E402

wurzel = Path(os.environ["CADSTUDIO_QA_OUTPUT"]) / "exporte"
ref = Path("docs/qa/beta6-nachweise")
zeilen = []
# F und H haben zwei dokumentierte Referenzstände (historisches Projekt und Neuaufbau über die Oberfläche): beta6-nachweise/F-Planvergleich.json
# (bestand 65229,7194 / klick_044 65229,6001) und H-referenzvergleich.json (history 31883,9580 / snapshot 31884,0348).
ALTERNATIVEN = {
    "F-geneigte-flaeche-1": [65229.719447871255, 65229.60007176868],
    "H-sensoraufnahme-1": [31883.95803949945, 31884.034814942057],
}


def pruefe(name, ref_step_mm3, ref_stl_mm3, ref_box=None):
    z = {"modell": name}
    step = wurzel / (name + ".step")
    stl = wurzel / (name + ".stl")
    if step.exists():
        s = Part.read(str(step))
        z.update(step_gueltig=bool(s.isValid()), step_solids=len(s.Solids), step_mm3=s.Volume)
        if ref_step_mm3 is not None:
            z["step_diff_mm3"] = s.Volume - ref_step_mm3
            z["step_ok"] = abs(s.Volume - ref_step_mm3) <= max(1e-3, 1e-7 * abs(ref_step_mm3))
            if not z["step_ok"] and name in ALTERNATIVEN:
                z["step_ok"] = any(abs(s.Volume - a) <= 1e-6 for a in ALTERNATIVEN[name])
                z["referenz"] = "alternativer dokumentierter Referenzstand" if z["step_ok"] else "keiner"
        if ref_box:
            bb = s.optimalBoundingBox() if hasattr(s, "optimalBoundingBox") else s.BoundBox
            ist = [bb.XMin, bb.YMin, bb.ZMin, bb.XMax, bb.YMax, bb.ZMax]
            z["huelle_diff_mm"] = max(abs(a - b) for a, b in zip(ist, ref_box))
            if name in ALTERNATIVEN:
                z["huelle_hinweis"] = "Referenzhülle gehört zum anderen Referenzstand; nur Volumen verbindlich"
    else:
        z["step"] = "nicht vorhanden (Netzteil)"
    if stl.exists():
        m = Mesh.Mesh(str(stl))
        z.update(stl_geschlossen=bool(m.isSolid()), stl_mm3=m.Volume, stl_facetten=m.CountFacets)
        if ref_stl_mm3 is not None:
            z["stl_diff_mm3"] = m.Volume - ref_stl_mm3
            z["stl_ok"] = abs(m.Volume - ref_stl_mm3) <= max(1e-2, 1e-6 * abs(ref_stl_mm3))
            if not z["stl_ok"] and name in ALTERNATIVEN:
                z["stl_ok"] = z.get("step_ok", False) and abs(m.Volume - z["step_mm3"]) <= max(1e-2, 1e-6 * z["step_mm3"])
        t3 = wurzel / (name + ".3mf")
        if t3.exists():
            m3 = mesh_from_3mf(t3)
            z["3mf_dreiecke_gleich_stl"] = m3.CountFacets == m.CountFacets
    fc = wurzel / (name + ".fcstd")
    if not fc.exists():
        fc = wurzel / (name + ".FCStd")
    if fc.exists():
        doc = App.openDocument(str(fc))
        doc.recompute()
        z["fcstd_gueltig"] = all(o.isValid() for o in doc.Objects if hasattr(o, "isValid"))
        App.closeDocument(doc.Name)
    zeilen.append(z)


for e in json.loads((ref / "praxisprojekte-A-I.json").read_text(encoding="utf-8")):
    pruefe(e["modell"], e.get("step_mm3"), e.get("stl_mm3"), e.get("step_mm"))
for e in json.loads((ref / "praxisprojekte-J-N.json").read_text(encoding="utf-8")):
    pruefe(e["name"], e.get("step_mm3"), e.get("stl_mm3"), e.get("box_mm"))

ziel = Path(os.environ.get("BETA7_QA_OUTPUT", "."))
ziel.mkdir(parents=True, exist_ok=True)
(ziel / "praxis-vergleich.json").write_text(json.dumps(zeilen, indent=1, ensure_ascii=False), encoding="utf-8")
schlecht = [z for z in zeilen if z.get("step_ok") is False or z.get("stl_ok") is False or z.get("step_gueltig") is False
            or z.get("stl_geschlossen") is False or z.get("fcstd_gueltig") is False or z.get("3mf_dreiecke_gleich_stl") is False]
print("PRAXIS", len(zeilen), "Modelle,", len(schlecht), "Abweichungen")
for z in schlecht:
    print("PRAXIS ABW", z)
