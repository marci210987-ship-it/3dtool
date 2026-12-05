"""Unabhängige FreeCAD-Messung der UI-Exporte von tests/e2e/qa_094_beta9.spec.ts (Befund B8-01).

Aufruf in FreeCADCmd aus dem Repository-Stamm; CADSTUDIO_QA_OUTPUT zeigt auf den Ordner mit `exporte/` und `erwartung/`.
Je Szenario: STEP gültig und ein Solid; je erwarteter Bohrung die Zylinderfläche (Radius, axiale Ausdehnung = Tiefe), Abstand der
Bohrungsoberkante zur Oberkante des Körpers (0 = beginnt oben), Restboden und Volumen-Gegenprobe. Der Teil wird unverschoben und
ungedreht exportiert: „oben“ ist +Z.
"""
import json
import os
import sys
from pathlib import Path

import FreeCAD as App
import Part

wurzel = Path(os.environ["CADSTUDIO_QA_OUTPUT"])
ziel = Path(os.environ.get("BETA9_QA_OUTPUT", str(wurzel)))
zeilen = []
fehler = []


def messen(shape, radius):
    werte = []
    for f in shape.Faces:
        if f.Surface.__class__.__name__ != "Cylinder" or abs(f.Surface.Radius - radius) > 1e-6:
            continue
        a = App.Vector(f.Surface.Axis)
        if abs(abs(a.z) - 1.0) > 1e-9:
            continue
        c = App.Vector(f.Surface.Center)
        zs = [v.Point.z for v in f.Vertexes]
        werte.append((App.Vector(c.x, c.y, 0), min(zs), max(zs)))
    return werte


for datei in sorted((wurzel / "erwartung").glob("*.json")):
    erw = json.loads(datei.read_text(encoding="utf-8"))
    step = wurzel / "exporte" / (erw["name"] + "-1.step")
    zeile = {"szenario": erw["name"], "bohrungen": []}
    shape = Part.read(str(step))
    ok = shape.isValid() and len(shape.Solids) == 1
    zmax = max(v.Point.z for v in shape.Vertexes)
    zmin = min(v.Point.z for v in shape.Vertexes)
    zeile.update(gueltig=ok, volumen_mm3=shape.Volume, z_oben=zmax, z_unten=zmin)
    if not ok:
        fehler.append((erw["name"], "ungültig"))
    verbraucht = []
    for e in erw["bohrungen"]:
        kandidaten = [w for w in messen(shape, e["r"]) if w not in verbraucht]
        passend = [w for w in kandidaten if abs((w[2] - w[1]) - e["tiefe"]) < 1e-6]
        if not passend:
            fehler.append((erw["name"], "keine Bohrung r=%s mit Tiefe %s: %s" % (e["r"], e["tiefe"], [(round(w[2] - w[1], 6)) for w in kandidaten])))
            zeile["bohrungen"].append({"r": e["r"], "erwartet_tiefe": e["tiefe"], "gefunden": [round(w[2] - w[1], 6) for w in kandidaten]})
            continue
        w = passend[0]
        verbraucht.append(w)
        tiefe = w[2] - w[1]
        # Oberkante der Bohrung gegen die Oberkante des Körpers an dieser Stelle (Material oben direkt über dem Zylinder?)
        punkt_ueber = App.Vector(w[0].x, w[0].y, w[2] + 1e-3)
        offen_oben = not shape.isInside(punkt_ueber, 1e-9, False)
        punkt_unter = App.Vector(w[0].x, w[0].y, w[1] - 1e-3)
        boden_vorhanden = shape.isInside(punkt_unter, 1e-9, False)
        boden = None
        if boden_vorhanden:
            linie = Part.makeLine(App.Vector(w[0].x, w[0].y, zmin - 5), App.Vector(w[0].x, w[0].y, zmax + 5))
            segmente = [(min(e_.Vertexes[0].Point.z, e_.Vertexes[-1].Point.z), max(e_.Vertexes[0].Point.z, e_.Vertexes[-1].Point.z)) for e_ in shape.common(linie).Edges]
            unter = [s for s in segmente if abs(s[1] - w[1]) < 1e-6]
            boden = (unter[0][1] - unter[0][0]) if unter else None
            if boden is not None and abs(boden - (w[1] - zmin)) > 1e-6:
                fehler.append((erw["name"], "Restboden Linie %s ≠ Zylinder %s" % (boden, w[1] - zmin)))
        zeile["bohrungen"].append({"r": e["r"], "tiefe": tiefe, "offen_oben": offen_oben, "boden": boden, "z_von": w[1], "z_bis": w[2]})
        if not offen_oben:
            fehler.append((erw["name"], "Bohrung r=%s ist oben von Material bedeckt" % e["r"]))
        if e["boden"] is None:
            if boden_vorhanden:
                fehler.append((erw["name"], "durchgehende Bohrung hat unten Material"))
        elif boden is None or abs(boden - e["boden"]) > 1e-6:
            fehler.append((erw["name"], "Restboden %s ≠ erwartet %s" % (boden, e["boden"])))
        # Eintritt an der Oberkante des Körpers: die Bohrung endet oben dort, wo der Körper endet (zmax oder Oberkante des gewählten Körpers)
        zeile["bohrungen"][-1]["abstand_zur_koerperoberkante"] = zmax - w[2]
    zeilen.append(zeile)

ziel.mkdir(parents=True, exist_ok=True)
(ziel / "ui-messung-beta9.json").write_text(json.dumps(zeilen, indent=1, ensure_ascii=False), encoding="utf-8")
print("UIMESSUNG", len(zeilen), "Szenarien,", len(fehler), "Abweichungen")
for f in fehler:
    print("UIMESSUNG ABW", f)
