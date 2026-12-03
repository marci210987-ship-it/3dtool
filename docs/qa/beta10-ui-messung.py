"""Unabhängige FreeCAD-Messung der UI-Exporte der Playwright-Specs (beta.10): Position, Durchmesser, Tiefe, Restboden, Eintrittsseite.

Aufruf in FreeCADCmd aus dem Repository-Stamm; CADSTUDIO_QA_OUTPUT zeigt auf den Ordner mit `exporte/` und `erwartung/`. Der Teil wird
unverschoben und ungedreht exportiert („oben“ ist +Z; der Export legt den tiefsten Punkt auf Z = 0). Je Erwartung wird die
Bohrung über Radius und (falls angegeben) Mittelpunkt X/Y gesucht und gemessen:
  r (Pflicht), x, y, tiefe (axiale Ausdehnung der Zylinderfläche), z_von (Lochboden), boden (Restmaterial unter dem Lochboden, Linienschnitt
  durch die Achse; null = durchgehend), offen_oben (Standard true: kein Material direkt über der Zylinderöffnung).
Zusätzlich je Szenario: Gültigkeit, Solid-Anzahl, Volumen, Außenmaße; optional `volumen` (analytischer Sollwert) und `hülle` [b, t, h].
"""
import json
import os
from pathlib import Path

import FreeCAD as App
import Part

wurzel = Path(os.environ["CADSTUDIO_QA_OUTPUT"])
ziel = Path(os.environ.get("BETA10_QA_OUTPUT", str(wurzel)))
TOL = 1e-6
zeilen, fehler = [], []


def zylinder(shape, radius):
    ergebnis = []
    for f in shape.Faces:
        if f.Surface.__class__.__name__ != "Cylinder" or abs(f.Surface.Radius - radius) > 1e-6:
            continue
        if abs(abs(App.Vector(f.Surface.Axis).z) - 1.0) > 1e-9:
            continue
        c = App.Vector(f.Surface.Center)
        zs = [v.Point.z for v in f.Vertexes]
        ergebnis.append({"x": c.x, "y": c.y, "zmin": min(zs), "zmax": max(zs)})
    return ergebnis


for datei in sorted((wurzel / "erwartung").glob("*.json")):
    erw = json.loads(datei.read_text(encoding="utf-8"))
    name = erw["name"]
    step = wurzel / "exporte" / (name + "-1.step")
    shape = Part.read(str(step))
    zmin = min(v.Point.z for v in shape.Vertexes)
    bb = shape.BoundBox
    zeile = {"szenario": name, "gueltig": bool(shape.isValid()), "solids": len(shape.Solids), "volumen_mm3": shape.Volume,
             "huelle_mm": [bb.XLength, bb.YLength, bb.ZLength], "bohrungen": []}
    if not zeile["gueltig"] or len(shape.Solids) != 1:
        fehler.append((name, "ungültig oder mehrere Solids"))
    if "volumen" in erw and abs(shape.Volume - erw["volumen"]) > 1e-4:
        fehler.append((name, "Volumen %s ≠ Soll %s" % (shape.Volume, erw["volumen"])))
    if "huelle" in erw and max(abs(a - b) for a, b in zip(zeile["huelle_mm"], erw["huelle"])) > 1e-4:
        fehler.append((name, "Hülle %s ≠ Soll %s" % (zeile["huelle_mm"], erw["huelle"])))
    benutzt = []
    for e in erw["bohrungen"]:
        kand = [c for c in zylinder(shape, e["r"]) if c not in benutzt and ("x" not in e or abs(c["x"] - e["x"]) < TOL) and ("y" not in e or abs(c["y"] - e["y"]) < TOL)]
        if "tiefe" in e:
            kand = [c for c in kand if abs((c["zmax"] - c["zmin"]) - e["tiefe"]) < TOL]
        if not kand:
            fehler.append((name, "keine Bohrung r=%s x=%s y=%s tiefe=%s gefunden; Zylinder: %s" % (e["r"], e.get("x"), e.get("y"), e.get("tiefe"), zylinder(shape, e["r"]))))
            zeile["bohrungen"].append({"erwartet": e, "gefunden": zylinder(shape, e["r"])})
            continue
        c = kand[0]
        benutzt.append(c)
        achse = App.Vector(c["x"], c["y"], 0)
        ueber = App.Vector(c["x"], c["y"], c["zmax"] + 1e-3)
        unter = App.Vector(c["x"], c["y"], c["zmin"] - 1e-3)
        offen_oben = not shape.isInside(ueber, 1e-9, False)
        material_unten = shape.isInside(unter, 1e-9, False)
        boden = None
        if material_unten:
            linie = Part.makeLine(App.Vector(c["x"], c["y"], zmin - 5), App.Vector(c["x"], c["y"], bb.ZMax + 5))
            seg = [(min(k.Vertexes[0].Point.z, k.Vertexes[-1].Point.z), max(k.Vertexes[0].Point.z, k.Vertexes[-1].Point.z)) for k in shape.common(linie).Edges]
            u = [s for s in seg if abs(s[1] - c["zmin"]) < TOL]
            boden = (u[0][1] - u[0][0]) if u else None
        zeile["bohrungen"].append({"r": e["r"], "x": c["x"], "y": c["y"], "z_von": c["zmin"], "z_bis": c["zmax"], "tiefe": c["zmax"] - c["zmin"], "offen_oben": offen_oben, "boden": boden})
        if e.get("offen_oben", True) and not offen_oben:
            fehler.append((name, "Bohrung r=%s bei (%s, %s) ist oben bedeckt" % (e["r"], c["x"], c["y"])))
        if "z_von" in e and abs(c["zmin"] - e["z_von"]) > TOL:
            fehler.append((name, "Lochboden z=%s ≠ Soll %s" % (c["zmin"], e["z_von"])))
        if "boden" in e:
            if e["boden"] is None and material_unten:
                fehler.append((name, "durchgehende Bohrung hat unten Material"))
            elif e["boden"] is not None and (boden is None or abs(boden - e["boden"]) > TOL):
                fehler.append((name, "Restboden %s ≠ Soll %s" % (boden, e["boden"])))
    zeilen.append(zeile)

ziel.mkdir(parents=True, exist_ok=True)
(ziel / "ui-messung-beta10.json").write_text(json.dumps(zeilen, indent=1, ensure_ascii=False), encoding="utf-8")
print("UIMESSUNG10", len(zeilen), "Szenarien,", len(fehler), "Abweichungen")
for f in fehler:
    print("UIMESSUNG10 ABW", str(f).encode("ascii", "replace").decode())
