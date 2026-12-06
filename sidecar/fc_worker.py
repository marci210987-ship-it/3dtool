# -*- coding: utf-8 -*-
"""FreeCAD-Worker. Läuft nur innerhalb von FreeCADCmd.

Protokoll: eine JSON-Zeile je Anfrage über einen lokalen TCP-Socket.
FreeCADCmd liest das Startskript von stdin; der Socket bleibt danach frei.
"""

from __future__ import annotations

import json
import math
import os
import socket
import sys
import traceback
from pathlib import Path


def _src_auf_pfad():
    src = os.environ.get("CADSTUDIO_SRC")
    root = os.environ.get("CADSTUDIO_ROOT")
    for entry in (src, root):
        if entry and entry not in sys.path:
            sys.path.insert(0, entry)


def _antwort(ok, ergebnis=None, fehler=""):
    return {"ok": ok, "result": ergebnis, "fehler": fehler}


def _genaue_bbox(shape):
    """Genaue Bounding-Box; BoundBox ist bei gekrümmten Flächen um bis zu ~1 mm zu groß."""
    try:
        return shape.optimalBoundingBox()
    except Exception:
        return shape.BoundBox


# Ersatzteile, die in Einbaulage modelliert sind und zum Drucken auf den Kopf gestellt werden (die Auswertung der
# Druckausrichtung zeigt dort in der Einbaulage Überhänge, umgedreht keine)
DRUCK_UMGEDREHT = {"stopfen", "knopf"}


def _umdrehen(shape, App):
    """Um die x-Achse um 180° drehen; die Lage in y bleibt erhalten."""
    gedreht = shape.copy()
    gedreht.rotate(App.Vector(0, 0, 0), App.Vector(1, 0, 0), 180)
    bb = _genaue_bbox(shape)
    neu = _genaue_bbox(gedreht)
    gedreht.translate(App.Vector(0, bb.YMin - neu.YMin, 0))
    return gedreht


def _dreh3d_anwenden(shape, d, mitte, App):
    """Dreht eine Kopie des Körpers nach dem Datenmodell aus sidecar/drehung.py (gleiche Konvention).

    Die Schritte wirken der Reihe nach auf die festen globalen Achsen: Euler-Schritt erst x, dann y, dann z um den Drehpunkt
    (R = Rz·Ry·Rx), Achsen-Schritt um die Gerade (p, r). Danach folgt der globale Versatz. ``mitte`` ist die Mitte der Umrissbox
    des Körpers vor jeder Drehung und gilt für den Drehpunkt „mitte“. Die Drehung geschieht hier genau einmal, bevor
    Vereinigung und Schnitt den Körper verwenden; das Frontend dreht nie selbst.
    """
    from sidecar import drehung as dreh

    if not dreh.hat_drehung(d):
        return shape
    neu = shape.copy()
    for schritt in dreh.schritte_von(d):
        if schritt.get("art") == "achse":
            winkel = float(schritt.get("w") or 0.0)
            if abs(winkel) > dreh.EPS:
                neu.rotate(App.Vector(*[float(c) for c in schritt["p"]]), App.Vector(*[float(c) for c in schritt["r"]]), winkel)
            continue
        modus = schritt.get("drehpunkt") or "mitte"
        if modus == "mitte":
            pivot = App.Vector(*mitte)
        elif modus == "ursprung":
            pivot = App.Vector(0, 0, 0)
        else:
            pivot = App.Vector(*[float(c) for c in schritt["p"]])
        for key, achse in (("x", App.Vector(1, 0, 0)), ("y", App.Vector(0, 1, 0)), ("z", App.Vector(0, 0, 1))):
            winkel = float(schritt.get(key) or 0.0)
            if abs(winkel) > dreh.EPS:
                neu.rotate(pivot, achse, winkel)
    v = dreh.versatz_von(d)
    if any(abs(c) > dreh.EPS for c in v):
        neu.translate(App.Vector(*v))
    return neu


def _drucklage(shape, App):
    bb = _genaue_bbox(shape)
    if abs(bb.ZMin) > 1e-4:
        shape = shape.copy()
        shape.translate(App.Vector(0, 0, -bb.ZMin))
    return shape


def _solid_info(shape) -> dict:
    bb = _genaue_bbox(shape)
    return {
        "valid": bool(shape.isValid()),
        "solids": len(shape.Solids),
        "volume_mm3": float(shape.Volume) if shape.Volume else 0.0,
        "bbox_mm": [float(bb.XLength), float(bb.YLength), float(bb.ZLength)],
        "zmin": float(bb.ZMin),
    }


# Tesselierung: Standardabweichung (mm) der Netze für STL und 3MF. Kleine gekrümmte Flächen bekommen eine
# größenabhängig feinere Toleranz, sonst bestünde ein Ø-0,05-mm-Zylinder nur aus wenigen, gröberen Facetten als er selbst.
TESS_STANDARD_MM = 0.08
# Abweichung höchstens ein Viertel der kleinsten Abmessung einer gekrümmten Fläche. Gemessen mit OpenCascade: Ab etwa einem
# Fünftel des Radius ist die Auflösung gesättigt (Kugel 8000 Dreiecke); eine feinere Toleranz kostet nur Zeit (Ø 0,05 mm
# mit Toleranz 0,002 mm: 358 000 Dreiecke, 38 s, ohne bessere Genauigkeit). Bei Ø 0,05 mm ergibt 0,0125 mm 17 500 Dreiecke
# und 0,08 % Volumenfehler statt 800 Dreiecke und 1,7 % bei der Standardtoleranz.
TESS_ANTEIL_KLEINSTE_FLAECHE = 0.25
TESS_MINIMUM_MM = 0.005               # nie feiner: Geometriegrenze 0,05 mm, darunter nur Rechenzeit ohne Gewinn
# Selbstschnitt-Prüfung von FreeCAD rechnet mit absoluten Toleranzen: sehr kleine Netze werden dafür vergrößert
MESH_PRUEF_MINDESTGROESSE_MM = 20.0


def _tess_toleranz(shape, standard: float = TESS_STANDARD_MM) -> float:
    """Größenabhängige Tesselierungstoleranz: `standard`, solange alle gekrümmten Flächen groß genug sind."""
    kleinste = None
    try:
        flaechen = shape.Faces
    except Exception:
        return standard
    for flaeche in flaechen:
        try:
            if flaeche.Surface.TypeId == "Part::GeomPlane":
                continue
            bb = flaeche.BoundBox
            masse = [m for m in (bb.XLength, bb.YLength, bb.ZLength) if m > 1e-9]
            if not masse:
                continue
            klein = min(masse)
            kleinste = klein if kleinste is None else min(kleinste, klein)
        except Exception:
            continue
    if kleinste is None:
        return standard
    return max(TESS_MINIMUM_MM, min(standard, TESS_ANTEIL_KLEINSTE_FLAECHE * kleinste))


MESH_PRUEF_MAX_FAKTOR = 1000.0


def _kleinste_kante(shape):
    """Kürzeste Kante des Körpers (mm) oder None."""
    try:
        laengen = [float(e.Length) for e in shape.Edges if float(e.Length) > 1e-9]
    except Exception:
        return None
    return min(laengen) if laengen else None


def _selbstschnitt(mesh, shape=None) -> bool:
    """Selbstüberschneidung des Netzes.

    FreeCADs Prüfung rechnet mit absoluten Toleranzen und meldet bei sehr kleinen Netzen sowie bei kleinen Details auf großen
    Körpern (Sackloch Ø 0,057 mm in einer Platte von 60 mm) fälschlich Überschneidungen. Das Netz wird deshalb für die Prüfung
    vergrößert: auf mindestens 20 mm Gesamtgröße und so, dass die kürzeste Kante des Körpers mindestens 1 mm lang ist. Vergrößern
    ändert nichts an tatsächlichen Überschneidungen. Normale Teile (Kanten ≥ 1 mm, Größe ≥ 20 mm) werden unverändert geprüft."""
    groesse = max(mesh.BoundBox.XLength, mesh.BoundBox.YLength, mesh.BoundBox.ZLength)
    faktor = 1.0
    if 0 < groesse < MESH_PRUEF_MINDESTGROESSE_MM:
        faktor = MESH_PRUEF_MINDESTGROESSE_MM / groesse
    kante = _kleinste_kante(shape) if shape is not None else None
    if kante is not None and kante < 1.0:
        faktor = max(faktor, min(MESH_PRUEF_MAX_FAKTOR, 1.0 / kante))
    if faktor > 1.0 + 1e-9:
        import FreeCAD as App

        matrix = App.Matrix()
        matrix.scale(faktor, faktor, faktor)
        gross = mesh.copy()
        gross.transform(matrix)
        return bool(gross.hasSelfIntersections())
    return bool(mesh.hasSelfIntersections())


def _mesh_info(Mesh, pfad: Path, shape=None) -> dict:
    mesh = Mesh.Mesh(str(pfad))
    bb = mesh.BoundBox
    info = {
        "punkte": int(mesh.CountPoints),
        "facetten": int(mesh.CountFacets),
        "bbox_mm": [float(bb.XLength), float(bb.YLength), float(bb.ZLength)],
        "zmin": float(bb.ZMin),
    }
    if hasattr(mesh, "isSolid"):
        info["is_solid"] = bool(mesh.isSolid())
    if hasattr(mesh, "hasNonManifolds"):
        info["nicht_mannigfaltig"] = bool(mesh.hasNonManifolds())
    if hasattr(mesh, "hasSelfIntersections"):
        info["selbstschnitt"] = _selbstschnitt(mesh, shape)
    ok = info.get("is_solid", False) and not info.get("nicht_mannigfaltig", False)
    if info.get("selbstschnitt"):
        ok = False
    info["ok"] = ok
    if not ok:
        gruende = []
        if not info.get("is_solid", False):
            gruende.append("nicht geschlossen (offene Kanten)")
        if info.get("nicht_mannigfaltig", False):
            gruende.append("nicht-mannigfaltige Kanten")
        if info.get("selbstschnitt", False):
            gruende.append("Selbstüberschneidungen")
        info["fehler"] = "STL-Netz fehlerhaft (%s) – im Slicer prüfen oder reparieren." % ", ".join(gruende or ["ungültige Geometrie"])
    return info


def _speichern(App, fcstd, title, params, shapes: dict, src_dir: Path, bemerkung: str):
    from hausraster_fcstd import add_spreadsheet, add_shape_object, embed_source

    if fcstd.exists():
        fcstd.unlink()
    fcstd.parent.mkdir(parents=True, exist_ok=True)
    doc = App.newDocument(title)
    add_spreadsheet(doc, params)
    for name, shape in shapes.items():
        add_shape_object(doc, name, shape)
    embed_source(doc, src_dir)
    note = doc.addObject("App::TextDocument", "Lesen")
    note.Text = bemerkung
    doc.recompute()
    doc.saveAs(str(fcstd))
    App.closeDocument(doc.Name)


def _neu_laden(App, pfad: Path) -> dict:
    doc = App.openDocument(str(pfad))
    try:
        blaetter = [o for o in doc.Objects if getattr(o, "TypeId", "") == "Spreadsheet::Sheet"]
        koerper = []
        for obj in doc.Objects:
            shape = getattr(obj, "Shape", None)
            if shape is None or shape.isNull() or not shape.Solids:
                continue
            bb = _genaue_bbox(shape)
            koerper.append(
                {
                    "name": obj.Name,
                    "valid": bool(shape.isValid()),
                    "solids": len(shape.Solids),
                    "volume_mm3": float(shape.Volume) if shape.Volume else 0.0,
                    "bbox_mm": [float(bb.XLength), float(bb.YLength), float(bb.ZLength)],
                }
            )
        ok = bool(blaetter) and len(koerper) >= 1 and all(k["valid"] and k["solids"] >= 1 for k in koerper)
        return {
            "ok": ok,
            "tabellenblatt": bool(blaetter),
            "koerper": koerper,
            "fehler": "" if ok else "FCStd ohne gültigen Körper oder ohne Tabellenblatt.",
        }
    finally:
        App.closeDocument(doc.Name)


def _rechteck_draht(x, y, b, t, radius):
    """Rechteck als Drahtzug, bei radius > 0 mit abgerundeten Ecken."""
    import FreeCAD as App
    import Part

    if radius <= 1e-9:
        return Part.makePolygon([App.Vector(x, y, 0), App.Vector(x + b, y, 0), App.Vector(x + b, y + t, 0), App.Vector(x, y + t, 0), App.Vector(x, y, 0)])
    r = radius
    z = App.Vector(0, 0, 1)
    kanten = [
        Part.makeLine(App.Vector(x + r, y, 0), App.Vector(x + b - r, y, 0)),
        Part.makeCircle(r, App.Vector(x + b - r, y + r, 0), z, 270, 360),
        Part.makeLine(App.Vector(x + b, y + r, 0), App.Vector(x + b, y + t - r, 0)),
        Part.makeCircle(r, App.Vector(x + b - r, y + t - r, 0), z, 0, 90),
        Part.makeLine(App.Vector(x + b - r, y + t, 0), App.Vector(x + r, y + t, 0)),
        Part.makeCircle(r, App.Vector(x + r, y + t - r, 0), z, 90, 180),
        Part.makeLine(App.Vector(x, y + t - r, 0), App.Vector(x, y + r, 0)),
        Part.makeCircle(r, App.Vector(x + r, y + r, 0), z, 180, 270),
    ]
    return Part.Wire(Part.sortEdges(kanten)[0])


def _kante_bearbeiten(shape, oben: bool, art: int, mm: float, bezeichnung: str):
    """Fase (art 1) oder Rundung (art 2) an der Außenkante der obersten bzw. untersten ebenen Fläche."""
    if mm <= 1e-9 or art == 0:
        return shape
    bb = shape.BoundBox
    z_ref = bb.ZMax if oben else bb.ZMin
    kandidaten = []
    for f in shape.Faces:
        if f.Surface.TypeId != "Part::GeomPlane":
            continue
        n = f.normalAt(0, 0)
        if abs(abs(n.z) - 1.0) > 1e-6:
            continue
        if abs(f.BoundBox.ZMax - z_ref) > 1e-6 or abs(f.BoundBox.ZMin - z_ref) > 1e-6:
            continue
        kandidaten.append(f)
    if not kandidaten:
        raise ValueError("%s: Keine ebene Fläche an der Kante gefunden." % bezeichnung)
    flaeche = max(kandidaten, key=lambda f: f.Area)
    aussen = flaeche.OuterWire.Edges
    kanten = [e for e in shape.Edges if any(e.isSame(k) for k in aussen)]
    try:
        neu = shape.makeFillet(mm, kanten) if art == 2 else shape.makeChamfer(mm, kanten)
    except Exception as exc:
        raise ValueError("%s mit %.2f mm ist an diesem Teil nicht möglich (%s). Kleineren Wert wählen." % (bezeichnung, mm, exc))
    if not neu.isValid() or len(neu.Solids) != 1:
        raise ValueError("%s mit %.2f mm ergibt keinen gültigen Körper. Kleineren Wert wählen." % (bezeichnung, mm))
    return neu


def _kontur_abstand(form: dict, px: float, py: float) -> float:
    """Abstand eines Punkts zur Umrisslinie einer Form (Draufsicht)."""
    import math

    typ = form["typ"]
    if typ == "kreis":
        return abs(math.hypot(px - float(form["x"]), py - float(form["y"])) - float(form["r"]))
    if typ == "rechteck":
        x, y, b, t = float(form["x"]), float(form["y"]), float(form["b"]), float(form["t"])
        r = float(form.get("radius") or 0.0)
        winkel = float(form.get("winkel") or 0.0)
        mx, my = x + b / 2.0, y + t / 2.0
        if winkel:
            # Punkt in das Koordinatensystem des ungedrehten Rechtecks zurückdrehen
            w = math.radians(-winkel)
            dx, dy = px - mx, py - my
            px = mx + dx * math.cos(w) - dy * math.sin(w)
            py = my + dx * math.sin(w) + dy * math.cos(w)
        qx = abs(px - mx) - (b / 2.0 - r)
        qy = abs(py - my) - (t / 2.0 - r)
        d = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r
        return abs(d)
    punkte = [(float(a), float(c)) for a, c in form["punkte"]]
    beste = float("inf")
    for i, (ax, ay) in enumerate(punkte):
        bx, by = punkte[(i + 1) % len(punkte)]
        dx, dy = bx - ax, by - ay
        laenge2 = dx * dx + dy * dy
        u = 0.0 if laenge2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / laenge2))
        beste = min(beste, math.hypot(px - (ax + u * dx), py - (ay + u * dy)))
    return beste


def _form_draht(form: dict):
    import FreeCAD as App
    import Part

    typ = form["typ"]
    if typ == "rechteck":
        x, y, b, t = float(form["x"]), float(form["y"]), float(form["b"]), float(form["t"])
        draht = _rechteck_draht(x, y, b, t, float(form.get("radius") or 0.0))
        winkel = float(form.get("winkel") or 0.0)
        if winkel % 360:
            draht = draht.copy()
            draht.rotate(App.Vector(x + b / 2.0, y + t / 2.0, 0), App.Vector(0, 0, 1), winkel)
        return draht
    if typ == "kreis":
        return Part.Wire(Part.makeCircle(float(form["r"]), App.Vector(float(form["x"]), float(form["y"]), 0), App.Vector(0, 0, 1)))
    if typ == "ellipse":
        x, y = float(form["x"]), float(form["y"])
        rx, ry = float(form["rx"]), float(form["ry"])
        if abs(rx - ry) < 1e-6:
            return Part.Wire(Part.makeCircle(rx, App.Vector(x, y, 0), App.Vector(0, 0, 1)))
        el = Part.Ellipse(App.Vector(x, y, 0), max(rx, ry), min(rx, ry))
        draht = Part.Wire(el.toShape())
        winkel = float(form.get("winkel") or 0.0) + (90.0 if ry > rx else 0.0)
        if winkel % 360:
            draht = draht.copy()
            draht.rotate(App.Vector(x, y, 0), App.Vector(0, 0, 1), winkel)
        return draht
    radius = float(form.get("radius") or 0.0)
    if radius > 1e-9:
        return _polygon_gerundet([(float(px), float(py)) for px, py in form["punkte"]], radius)
    pts = [App.Vector(float(px), float(py), 0) for px, py in form["punkte"]]
    return Part.makePolygon(pts + [pts[0]])


def _polygon_gerundet(punkte, radius: float):
    """Vieleck mit Kreisbögen (Radius) an allen Ecken."""
    import FreeCAD as App
    import Part

    n = len(punkte)
    ecken = []
    for i, (vx, vy) in enumerate(punkte):
        px, py = punkte[i - 1]
        nx, ny = punkte[(i + 1) % n]
        a = (px - vx, py - vy)
        b = (nx - vx, ny - vy)
        la, lb = math.hypot(*a), math.hypot(*b)
        ua, ub = (a[0] / la, a[1] / la), (b[0] / lb, b[1] / lb)
        cos_t = max(-1.0, min(1.0, ua[0] * ub[0] + ua[1] * ub[1]))
        theta = math.acos(cos_t)
        if theta > math.pi - 1e-6 or theta < 1e-6:
            ecken.append((App.Vector(vx, vy, 0), None, App.Vector(vx, vy, 0)))
            continue
        tl = radius / math.tan(theta / 2.0)
        if tl > min(la, lb) / 2.0 + 1e-9:
            raise ValueError("Der Eckenradius %.1f mm ist am Punkt %d zu groß für die anliegenden Seiten." % (radius, i + 1))
        p1 = App.Vector(vx + ua[0] * tl, vy + ua[1] * tl, 0)
        p2 = App.Vector(vx + ub[0] * tl, vy + ub[1] * tl, 0)
        bis = (ua[0] + ub[0], ua[1] + ub[1])
        lbis = math.hypot(*bis)
        bis = (bis[0] / lbis, bis[1] / lbis)
        abstand = radius / math.sin(theta / 2.0)
        c = (vx + bis[0] * abstand, vy + bis[1] * abstand)
        mitte = App.Vector(c[0] - bis[0] * radius, c[1] - bis[1] * radius, 0)
        ecken.append((p1, mitte, p2))
    kanten = []
    for i, (p1, mitte, p2) in enumerate(ecken):
        if mitte is not None:
            kanten.append(Part.Arc(p1, mitte, p2).toShape())
        naechste = ecken[(i + 1) % n][0]
        if (p2 - naechste).Length > 1e-9:
            kanten.append(Part.makeLine(p2, naechste))
    return Part.Wire(Part.sortEdges(kanten)[0])


def _text_koerper(form: dict, z0: float, h0: float):
    import FreeCAD as App
    import Part
    from sidecar.pixelschrift import text_rechtecke

    # Leichter 0,005-mm-Überlapp verhindert nicht-mannigfaltige Berührungen an diagonalen Pixel-Ecken
    eps = 0.005
    boxen = [
        Part.makeBox(b + 2.0 * eps, t + 2.0 * eps, h0, App.Vector(x - eps, y - eps, z0))
        for x, y, b, t in text_rechtecke(str(form["text"]), float(form["x"]), float(form["y"]), float(form["schrift_mm"]))
    ]
    if not boxen:
        raise ValueError("Der Text enthält keine Zeichen.")
    koerper = boxen[0]
    for kasten in boxen[1:]:
        koerper = koerper.fuse(kasten)
    return koerper.removeSplitter()


def _senk_werkzeuge(form: dict, hoehe_gesamt: float) -> list:
    """Zusätzliche Schneidkörper für Senkung, Gegenbohrung oder Sechskant an einem runden Loch."""
    import FreeCAD as App
    import Part

    art = form.get("senk_art") or "keine"
    if art == "keine" or form["typ"] != "kreis" or not form.get("loch"):
        return []
    r = float(form["r"])
    gross = float(form["senk_d_mm"]) / 2.0
    tief = (gross - r) if art == "senkung" else float(form.get("senk_t_mm") or 0.0)
    oben = (form.get("senk_seite") or "oben") != "unten"
    x, y = float(form["x"]), float(form["y"])
    z_unten = hoehe_gesamt - tief if oben else 0.0
    ueber = 1.0
    if art == "senkung":
        if oben:
            return [Part.makeCone(r, gross + ueber, tief + ueber, App.Vector(x, y, hoehe_gesamt - tief), App.Vector(0, 0, 1))]
        return [Part.makeCone(gross + ueber, r, tief + ueber, App.Vector(x, y, -ueber), App.Vector(0, 0, 1))]
    z_start = z_unten if oben else -ueber
    if art == "gegenbohrung":
        return [Part.makeCylinder(gross, tief + ueber, App.Vector(x, y, z_start), App.Vector(0, 0, 1))]
    umkreis = gross / math.cos(math.radians(30))
    ecken = [App.Vector(x + umkreis * math.cos(math.radians(60 * k)), y + umkreis * math.sin(math.radians(60 * k)), z_start) for k in range(6)]
    flaeche = Part.Face(Part.makePolygon(ecken + [ecken[0]]))
    return [flaeche.extrude(App.Vector(0, 0, tief + ueber))]


def _seitenloch_werkzeug(s: dict, bb):
    import FreeCAD as App
    import Part

    seite = s["seite"]
    pos = float(s["pos_mm"])
    z = float(s["z_mm"])
    tiefe = float(s.get("tiefe_mm") or 0.0)
    op = s.get("operation") or "abziehen"
    if (s.get("art") or "rund") == "rund":
        b = h = float(s["d_mm"])
    else:
        b, h = float(s["b_mm"]), float(s["h_mm"])
    if seite in ("vorne", "hinten"):
        a0, a1 = bb.YMin, bb.YMax
    else:
        a0, a1 = bb.XMin, bb.XMax
    if op == "aufbauen":
        ueber = 0.2
        eff_tiefe = tiefe
        if seite in ("vorne", "links"):
            von, bis = a0 - eff_tiefe, a0 + ueber
        else:
            von, bis = a1 - ueber, a1 + eff_tiefe
    else:
        ueber = 1.0
        if seite in ("vorne", "links"):
            von, bis = a0 - ueber, (a1 + ueber if tiefe <= 0 else a0 + tiefe)
        else:
            von, bis = (a0 - ueber if tiefe <= 0 else a1 - tiefe), a1 + ueber
    rund = (s.get("art") or "rund") == "rund"
    if seite in ("vorne", "hinten"):
        if rund:
            return Part.makeCylinder(b / 2.0, bis - von, App.Vector(pos, von, z), App.Vector(0, 1, 0))
        return Part.makeBox(b, bis - von, h, App.Vector(pos - b / 2.0, von, z - h / 2.0))
    if rund:
        return Part.makeCylinder(b / 2.0, bis - von, App.Vector(von, pos, z), App.Vector(1, 0, 0))
    return Part.makeBox(bis - von, b, h, App.Vector(von, pos - b / 2.0, z - h / 2.0))


def _profil_koerper(params: dict):
    import FreeCAD as App
    import Part

    dx, dy = float(params.get("DrehX") or 0.0), float(params.get("DrehY") or 0.0)
    pts = [App.Vector(dx + float(r), dy, float(z)) for r, z in params["Profil"]]
    flaeche = Part.Face(Part.makePolygon(pts + [pts[0]]))
    koerper = flaeche.revolve(App.Vector(dx, dy, 0), App.Vector(0, 0, 1), 360)
    if koerper.ShapeType != "Solid":
        koerper = Part.makeSolid(koerper) if koerper.ShapeType == "Shell" else Part.Solid(koerper)
    return koerper


def _form_koerper(form: dict, z0: float, h0: float, schraege: float):
    """Körper einer Form: gerade Extrusion, mit Schräge (Verjüngung/Konus) oder als Keil."""
    import FreeCAD as App
    import Part

    if form["typ"] == "text":
        return _text_koerper(form, z0, h0)
    if form["typ"] == "kugel":
        r = float(form["r"])
        return Part.makeSphere(r, App.Vector(float(form["x"]), float(form["y"]), z0 + r))
    if form["typ"] == "kegel":
        r1 = float(form["r"])
        r2 = max(0.0, float(form.get("r2") or 0.0))
        return Part.makeCone(r1, r2, h0, App.Vector(float(form["x"]), float(form["y"]), z0), App.Vector(0, 0, 1))
    keil = float(form.get("keil_mm") or 0.0) if form["typ"] == "rechteck" else 0.0
    if keil:
        x, y, b, t = float(form["x"]), float(form["y"]), float(form["b"]), float(form["t"])
        profil = Part.makePolygon([
            App.Vector(x, y, 0), App.Vector(x, y + t, 0),
            App.Vector(x, y + t, h0 + keil), App.Vector(x, y, h0), App.Vector(x, y, 0),
        ])
        koerper = Part.Face(profil).extrude(App.Vector(b, 0, 0))
    elif schraege:
        unten = _form_draht(form)
        # Material: Schräge verjüngt nach oben (nach innen). Loch: weitet sich nach oben (nach außen).
        versatz = schraege if form.get("loch") else -schraege
        oben = unten.makeOffset2D(versatz, 2)
        wires = oben.Wires if hasattr(oben, "Wires") else [oben]
        if len(wires) != 1 or not wires[0].isClosed():
            raise ValueError("Die Schräge lässt sich an dieser Form nicht berechnen. Kleineren Wert wählen.")
        oben = wires[0].copy()
        oben.translate(App.Vector(0, 0, h0))
        koerper = Part.makeLoft([unten, oben], True, True)
    else:
        koerper = Part.Face(_form_draht(form)).extrude(App.Vector(0, 0, h0))
    koerper.translate(App.Vector(0, 0, z0))
    return koerper


def _form_kanten(shape, formen: list, hoehe: float, boden: float):
    """Fase oder Rundung am Oberrand einzelner Formen (Material) bzw. am Lochrand (Löcher)."""
    for index, form in enumerate(formen, 1):
        if form.get("aktiv") is False:
            continue
        art = {"fase": 1, "rund": 2}.get(form.get("kante_art") or "keine", 0)
        mm = float(form.get("kante_mm") or 0.0)
        if not art or mm <= 1e-9:
            continue
        bezeichnung = "Kante an Form %d" % index
        if form.get("loch"):
            z0 = float(form["z_mm"]) if form.get("z_mm") not in (None, "") else boden
            h0 = float(form["h_mm"]) if form.get("h_mm") not in (None, "") else hoehe - z0 + 1.0
            z_min, z_max = z0, z0 + h0
        else:
            z0 = float(form.get("z_mm") or 0.0)
            h0 = float(form["h_mm"]) if form.get("h_mm") not in (None, "") else hoehe - z0
            z_min = z_max = z0 + h0
        kandidaten = []
        for e in shape.Edges:
            bb = e.BoundBox
            if bb.ZLength > 1e-5 or bb.ZMin < z_min - 1e-5 or bb.ZMax > z_max + 1e-5:
                continue
            mitte = e.valueAt((e.FirstParameter + e.LastParameter) / 2.0)
            if _kontur_abstand(form, mitte.x, mitte.y) < 0.02:
                kandidaten.append((bb.ZMin, e))
        if not kandidaten:
            raise ValueError("%s: Am Rand dieser Form wurde keine Kante gefunden (verdeckt oder weggeschnitten)." % bezeichnung)
        z_oben = max(z for z, _ in kandidaten)
        kanten = [e for z, e in kandidaten if abs(z - z_oben) < 1e-5]
        try:
            neu = shape.makeFillet(mm, kanten) if art == 2 else shape.makeChamfer(mm, kanten)
        except Exception as exc:
            raise ValueError("%s mit %.2f mm ist nicht möglich (%s). Kleineren Wert wählen." % (bezeichnung, mm, exc))
        if not neu.isValid() or len(neu.Solids) != 1:
            raise ValueError("%s mit %.2f mm ergibt keinen gültigen Körper. Kleineren Wert wählen." % (bezeichnung, mm))
        shape = neu
    return shape


class FormFehler(ValueError):
    """Fehler einer einzelnen Form; `nr` ist die 1-basierte Position in der Formenliste des Bauteils."""

    def __init__(self, text: str, nr=None):
        super().__init__(text)
        self.nr = nr


_TYP_BEZEICHNUNG = {
    "rechteck": "Rechteck", "kreis": "Kreis", "kugel": "Kugel", "kegel": "Kegel",
    "ellipse": "Ellipse", "polygon": "Vieleck", "text": "Text",
}


def _form_marke(form: dict) -> str:
    """„Form 3 (Rechteck)“: gleiche Nummerierung wie die Prüfung in eigenteil.py und die Formliste der Oberfläche."""
    nr = form.get("_nr")
    art = _TYP_BEZEICHNUNG.get(form.get("typ"), str(form.get("typ") or "Form"))
    name = str(form.get("name") or "").strip()
    teile = ["Form %s" % nr if nr else "Form"]
    teile.append("(%s)" % (("%s, %s" % (name, art)) if name else art))
    return " ".join(teile)


# Geometrische Toleranz für die Kontaktprüfung (mm). OpenCascade rechnet mit 1e-7 mm; 1e-5 mm (10 nm) liegt
# deutlich darüber und deutlich unter jeder gültigen Konstruktion. Alles darunter ist Berührung, kein Abtrag.
KONTAKT_TOL_MM = 1e-5


def _abtrag_toleranz(volumen: float) -> float:
    """Nur Rückfall, falls die Durchdringung nicht berechnet werden kann: Rauschgrenze des Volumenunterschieds."""
    return max(1e-4, 1e-8 * abs(volumen))


def _durchdringung(koerper, werkzeug):
    """Volumen (mm³) der echten Durchdringung von Körper und Werkzeug.

    Gemessen wird das Volumen des Schnittkörpers selbst und nicht die Differenz zweier großer Volumina:
    Die Differenz geht bei kleinen Ausschnitten in großen Körpern im Rauschen unter (QA-FINAL-004), das Volumen
    des Schnittkörpers behält seine volle relative Genauigkeit. Reine Berührung (Fläche, Kante, Punkt) ergibt
    einen leeren oder flachen Schnittkörper ohne Dicke und zählt als 0. Liefert None, wenn die Berechnung fehlschlägt.
    """
    try:
        gemeinsam = koerper.common(werkzeug)
    except Exception:
        return None
    if gemeinsam.isNull() or len(gemeinsam.Solids) == 0:
        return 0.0
    volumen = float(sum(s.Volume for s in gemeinsam.Solids))
    bb = gemeinsam.BoundBox
    if volumen <= 1e-12 or min(bb.XLength, bb.YLength, bb.ZLength) <= KONTAKT_TOL_MM:
        return 0.0
    return volumen


def _hat_abtrag(vorher, nachher, werkzeug) -> bool:
    """Hat das Werkzeug Material aus `vorher` entfernt (`nachher` ist das Ergebnis des Abziehens)?"""
    durchdringung = _durchdringung(vorher, werkzeug)
    if durchdringung is not None:
        return durchdringung > 0.0
    return float(vorher.Volume) - float(nachher.Volume) > _abtrag_toleranz(float(vorher.Volume))


def _hat_zuwachs(vorher, werkzeug) -> bool:
    """Liegt ein Teil des Werkzeugs außerhalb von `vorher` (das Hinzufügen verändert den Körper)?"""
    try:
        aussen = werkzeug.cut(vorher)
    except Exception:
        return True
    if aussen.isNull() or len(aussen.Solids) == 0:
        return False
    bb = aussen.BoundBox
    return float(sum(s.Volume for s in aussen.Solids)) > 1e-12 and min(bb.XLength, bb.YLength, bb.ZLength) > KONTAKT_TOL_MM


DURCHBRUCH_MELDUNG = "Das Sackloch würde das Bauteil durchbrechen. Verringere die Bohrtiefe oder wähle eine Durchgangsbohrung."


def _sack_probe(form: dict, z0: float, h0: float):
    """Achse eines Sacklochs als Linie vom Lochboden (z0) zur Öffnung (z0 + h0); wird wie das Werkzeug gedreht."""
    import FreeCAD as App
    import Part

    from sidecar.eigenteil import form_bbox

    x0, y0, x1, y1 = form_bbox(form)
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    return Part.makeLine(App.Vector(cx, cy, z0), App.Vector(cx, cy, z0 + h0))


def _boden_dicke(koerper, achse) -> float:
    """Dicke (mm) des Materials unterhalb des Lochbodens: vom Lochboden (Anfang der Achse) weg von der Öffnung.

    Gemessen wird am tatsächlichen Körper (vor dem Schnitt), nicht an Gesamthöhe oder Hüllquader: Vorhandene Ausschnitte,
    Aufbauten, unterschiedliche lokale Wandstärken und geneigte oder gedrehte Lage gehen so ein."""
    import FreeCAD as App
    import Part

    boden = App.Vector(*achse[0])
    oeffnung = App.Vector(*achse[1])
    richtung = boden - oeffnung
    if richtung.Length < 1e-9:
        return 0.0
    richtung.normalize()
    bb = koerper.BoundBox
    laenge = 2.0 * (bb.DiagonalLength + 1.0)
    try:
        gemeinsam = koerper.common(Part.makeLine(boden, boden + richtung * laenge))
    except Exception:
        return 1e9  # nicht berechenbar: nicht blockieren, die übrigen Prüfungen greifen
    segmente = []
    for kante in gemeinsam.Edges:
        a = (kante.Vertexes[0].Point - boden).dot(richtung)
        b = (kante.Vertexes[-1].Point - boden).dot(richtung)
        segmente.append((min(a, b), max(a, b)))
    ende = 0.0
    for von, bis in sorted(segmente):
        if von <= ende + KONTAKT_TOL_MM:
            ende = max(ende, bis)
    return ende


UNVOLLSTAENDIG_MELDUNG = (
    "Das Sackloch ist unvollständig: Lochtiefe und Z-Position müssen angegeben sein. "
    "Ergänze beide Werte oder wähle eine Durchgangsbohrung."
)
def _sack_unvollstaendig(form: dict) -> bool:
    """Ein markiertes Sackloch braucht Lochtiefe (> 0) und Z-Position als Zahlen."""
    for schluessel in ("h_mm", "z_mm"):
        wert = form.get(schluessel)
        if wert in (None, ""):
            return True
        try:
            zahl = float(wert)
        except (TypeError, ValueError):
            return True
        if zahl != zahl or (schluessel == "h_mm" and zahl <= 0):
            return True
    return False


# --- Sackloch-Prüfung am fertigen Körper (beta.7) ---------------------------------------------------------------
# Verfahren (reihenfolgeunabhängig, nur der Endkörper F und das Lochwerkzeug T mit Achse zählen):
#   A  Boden: Das Plättchen von SACK_SONDE_MM unter der Bodenfläche von T muss in F vollständig Material sein.
#   B  Wandring am Boden: Der Ring von SACK_WAND_MM um T in den ersten SACK_SONDE_MM über dem Boden muss Material sein.
#   C  Wand darüber: Der Ring von SACK_WAND_MM um T bis zum Werkzeugende wird mit F geschnitten; das Leere (U) darf keine
#      „Decke“ haben, also keine Randfläche an F, deren Außennormale von U zur Öffnung zeigt (Material über Leerraum:
#      Hinterschnitt, Tasche, Querbohrung). Senkungen, Planschnitte, schräge oder gekrümmte Eintrittsflächen haben keine
#      Decke und gelten daher als Bearbeitung der Eintrittsseite.
# Fehlvolumina unter SACK_REL der Prüffläche (Tangenten, Rechenrauschen) zählen als Berührung. Ist ein Schritt nicht
# berechenbar, gilt das Sackloch als „nicht prüfbar“ und wird nicht freigegeben.
# Anforderungsänderung 0.9.4-beta.8: Die Endkörperprüfung ist ABGESCHALTEN. Der Anwender entscheidet selbst, ob sich Bohrungen
# und Ausschnitte überschneiden; nachträgliche Durchbrüche sind zulässige Bearbeitungen und verhindern den Export nicht. Der
# Prüfcode bleibt für eine optionale spätere Verwendung erhalten und wird mit `SACK_ENDPRUEFUNG_AKTIV = True` oder der
# Umgebungsvariable CADSTUDIO_SACK_ENDPRUEFUNG=1 wieder eingeschaltet. Unverändert aktiv bleiben die Vollständigkeitsprüfung
# (Lochtiefe und Z-Position, `_sack_unvollstaendig`), alle Maßregeln und die allgemeine Exportvalidierung.
SACK_ENDPRUEFUNG_AKTIV = os.environ.get("CADSTUDIO_SACK_ENDPRUEFUNG") == "1"
SACK_WAND_MM = KONTAKT_TOL_MM
SACK_SONDE_MM = 2.0 * KONTAKT_TOL_MM
SACK_REL = 2e-3
SACK_DECKE_COS = 1e-4
# Importierte STL-Netze haben nur Netzgenauigkeit (float32-Koordinaten, Sewing, Sehnenfehler): Wandstärke und Sonde werden
# dort auf SACK_NETZ_MM gesetzt, Randflächen unter 4·SACK_NETZ_MM² gelten als Netzrauschen.
SACK_NETZ_MM = 2e-3
SACK_NICHT_PRUEFBAR = (
    "Das Sackloch konnte geometrisch nicht zuverlässig geprüft werden (%s). Der Export wird nicht freigegeben; "
    "vereinfache die Geometrie oder wähle eine Durchgangsbohrung."
)
_SACK_REGISTER: list = []


class _SackNichtPruefbar(Exception):
    pass


def _sack_kappe(werkzeug, aus):
    """Bodenfläche des Lochwerkzeugs: ebene Fläche mit Außennormale gegen die Öffnungsrichtung, am weitesten vom Eintritt."""
    beste, pos = None, None
    for f in werkzeug.Faces:
        try:
            u0 = (f.ParameterRange[0] + f.ParameterRange[1]) / 2.0
            v0 = (f.ParameterRange[2] + f.ParameterRange[3]) / 2.0
            n = f.normalAt(u0, v0)
        except Exception:
            continue
        if f.Surface.__class__.__name__ != "Plane" or n.dot(aus) > -0.9999:
            continue
        p = f.CenterOfMass.dot(aus)
        if pos is None or p < pos:
            beste, pos = f, p
    return beste


def _sack_flaechenpunkt(f):
    """Innerer Punkt einer Fläche mit Parametern (q, u, v) oder None.

    Kandidaten in aufsteigenden Kosten: Schwerpunkt, Mitte zwischen den Mittelpunkten zweier Randkanten (schmale Streifen),
    grobe Tesselierung, kleines Parameterraster, zuletzt ein Randpunkt der längsten Kante. Jeder Kandidat wird auf die
    Fläche gelegt und mit isPartOfDomain bestätigt. Keine feine Tesselierung: sie kostete bei dünnen, gekrümmten
    Splitterflächen über 70 s."""
    def versuch(punkt):
        u, v = f.Surface.parameter(punkt)
        if f.isPartOfDomain(u, v):
            return f.Surface.value(u, v), u, v
        return None

    treffer = versuch(f.CenterOfMass)
    if treffer:
        return treffer
    kanten = sorted(f.Edges, key=lambda e: -e.Length)[:6]
    mitten = [e.valueAt((e.FirstParameter + e.LastParameter) / 2.0) for e in kanten]
    for i in range(len(mitten)):
        for j in range(i + 1, len(mitten)):
            treffer = versuch((mitten[i] + mitten[j]) * 0.5)
            if treffer:
                return treffer
    try:
        punkte, dreiecke = f.tessellate(max(1e-3, 0.2 * f.BoundBox.DiagonalLength))
    except Exception:
        punkte, dreiecke = [], []
    for t in sorted(dreiecke, key=lambda t: -(punkte[t[1]] - punkte[t[0]]).cross(punkte[t[2]] - punkte[t[0]]).Length)[:4]:
        treffer = versuch((punkte[t[0]] + punkte[t[1]] + punkte[t[2]]) * (1.0 / 3.0))
        if treffer:
            return treffer
    u0, u1, v0, v1 = f.ParameterRange
    for i in range(1, 9):
        for j in range(1, 9):
            u, v = u0 + (u1 - u0) * i / 9.0, v0 + (v1 - v0) * j / 9.0
            if f.isPartOfDomain(u, v):
                return f.Surface.value(u, v), u, v
    if mitten:
        u, v = f.Surface.parameter(mitten[0])
        return f.Surface.value(u, v), u, v
    return None


def _sack_fehlvolumen(pruefkoerper, koerper, fuzzy=None) -> float:
    try:
        fehl = pruefkoerper.cut(koerper) if fuzzy is None else pruefkoerper.cut(koerper, fuzzy)
    except Exception as exc:
        raise _SackNichtPruefbar("Boolesche Operation: %s" % exc)
    return float(sum(s.Volume for s in fehl.Solids)) if not fehl.isNull() else 0.0


def _sack_pruefen(koerper, werkzeug, achse, netz=False):
    """Prüft ein Sackloch am fertigen Körper. Liefert None (intakt) oder den Grund „durchbruch“.
    Wirft _SackNichtPruefbar, wenn die Geometrie nicht zuverlässig klassifiziert werden kann."""
    import FreeCAD as App
    import Part

    aus = App.Vector(*achse[1]) - App.Vector(*achse[0])
    if aus.Length < 1e-9:
        raise _SackNichtPruefbar("Bohrachse ohne Richtung")
    aus.normalize()
    kappe = _sack_kappe(werkzeug, aus)
    if kappe is None:
        raise _SackNichtPruefbar("keine ebene Bodenfläche am Lochwerkzeug")
    eps, delta = (SACK_NETZ_MM, SACK_NETZ_MM) if netz else (SACK_SONDE_MM, SACK_WAND_MM)
    flaeche_min = 4.0 * SACK_NETZ_MM ** 2 if netz else 1e-14
    try:
        laenge = max((v.Point - kappe.CenterOfMass).dot(aus) for v in werkzeug.Vertexes)
        # Die Sonden liegen 0,25·eps vom Lochboden entfernt: keine zur Bodenfläche koplanaren Flächen (bei Netzkörpern
        # sonst 8 bis 60 s je Prüfung statt unter 1 s).
        versatz = 0.25 * eps
        boden = kappe.translated(aus * (-versatz)).extrude(aus * (-(eps - versatz)))
        ring = kappe.makeOffset2D(delta).cut(kappe)
        scheibe = ring.translated(aus * versatz).extrude(aus * (eps - versatz))
        huelle = ring.extrude(aus * max(laenge, eps))
    except Exception as exc:
        raise _SackNichtPruefbar("Prüfkörper: %s" % exc)
    # Netzkörper tragen Flächentoleranzen bis 0,1 mm (Sewing): ein Unschärfewert von 0,05·delta senkt die Schnittzeit des
    # dünnen Rings von rund 10 s auf unter 0,5 s bei gleichem Ergebnis.
    fuzzy = 0.05 * delta if netz else None
    # A Boden
    if _sack_fehlvolumen(boden, koerper, fuzzy) > SACK_REL * float(boden.Volume):
        return "durchbruch"
    # B Wandring am Boden
    if _sack_fehlvolumen(scheibe, koerper, fuzzy) > SACK_REL * float(scheibe.Volume):
        return "durchbruch"
    # C Wand darüber: Leerraum im Ring darf keine Decke haben
    try:
        leer = huelle.cut(koerper) if fuzzy is None else huelle.cut(koerper, fuzzy)
        rand = Part.Compound(list(koerper.Faces))
    except Exception as exc:
        raise _SackNichtPruefbar("Boolesche Operation: %s" % exc)
    for stueck in (leer.Solids if not leer.isNull() else []):
        for f in stueck.Faces:
            if f.Area <= flaeche_min:
                continue
            try:
                probe = _sack_flaechenpunkt(f)
                if probe is None:
                    raise _SackNichtPruefbar("Randfläche ohne inneren Punkt")
                q, u, v = probe
                if rand.distToShape(Part.Vertex(q))[0] > 0.3 * delta:
                    continue  # Rand des Prüfrings, keine Fläche des Körpers
                n = f.normalAt(u, v)
                # Die Orientierung von Randflächen ist bei importierten Netzen nicht verlässlich: Die Seite des Materials wird
                # mit einer Punktprobe bestimmt (n_U zeigt vom Leerraum ins Material).
                schritt = 0.2 * delta
                if koerper.isInside(q + n * schritt, 1e-9, False):
                    n_u = n
                elif koerper.isInside(q - n * schritt, 1e-9, False):
                    n_u = n * (-1.0)
                else:
                    continue  # Material auf keiner Seite eindeutig: Rechenrauschen ohne Dicke
            except _SackNichtPruefbar:
                raise
            except Exception as exc:
                raise _SackNichtPruefbar("Flächenklassifikation: %s" % exc)
            if n_u.dot(aus) > SACK_DECKE_COS:
                return "durchbruch"
    return None


def _sack_registrieren(marke: str, nr, werkzeug, achse=None) -> None:
    """Merkt ein Sackloch für die Endprüfung. Ohne Achse (nur Kompatibilität) gilt +Z als Öffnungsrichtung."""
    if achse is None:
        bb = werkzeug.BoundBox
        achse = [[(bb.XMin + bb.XMax) / 2.0, (bb.YMin + bb.YMax) / 2.0, bb.ZMin], [(bb.XMin + bb.XMax) / 2.0, (bb.YMin + bb.YMax) / 2.0, bb.ZMax]]
    _SACK_REGISTER.append({"marke": marke, "nr": nr, "werkzeug": werkzeug, "achse": achse})


def _sack_endpruefung(koerper, netz=False) -> None:
    """Endprüfung aller registrierten Sacklöcher; ohne Wirkung, solange SACK_ENDPRUEFUNG_AKTIV nicht gesetzt ist."""
    if SACK_ENDPRUEFUNG_AKTIV:
        _sack_alle_pruefen(koerper, netz)


def _sack_alle_pruefen(koerper, netz=False) -> None:
    """Prüft alle registrierten Sacklöcher am fertigen Körper (unabhängig von der Reihenfolge der Operationen)."""
    for eintrag in list(_SACK_REGISTER):
        try:
            grund = _sack_pruefen(koerper, eintrag["werkzeug"], eintrag["achse"], netz)
        except _SackNichtPruefbar as exc:
            raise FormFehler("%s: %s" % (eintrag["marke"], SACK_NICHT_PRUEFBAR % exc), eintrag["nr"])
        if grund:
            raise FormFehler("%s: %s" % (eintrag["marke"], DURCHBRUCH_MELDUNG), eintrag["nr"])


def _sack_oeffnungen(davor, werkzeug, achse) -> bool:
    """Kompatibilität: Wäre das Sackloch im Körper `davor` nach dem Ausschneiden durchbrochen?"""
    try:
        return _sack_pruefen(davor.cut(werkzeug), werkzeug, achse) is not None
    except _SackNichtPruefbar:
        return True


def _sack_schritt(vorher, nachher) -> None:
    """Kompatibilität: Prüft die registrierten Sacklöcher am Körper `nachher` (unabhängig vom Schalter)."""
    _sack_alle_pruefen(nachher)


def _formen_abziehen(shape, liste: list):
    """Zieht die Werkzeuge ab. Jede Form (mehrere Werkzeuge derselben Form zählen zusammen) muss
    tatsächlich Material entfernen, sonst Fehler statt stillschweigendem Überspringen."""
    gruppen: list = []
    for wk, ist_text, form in liste:
        if gruppen and gruppen[-1][1] is form:
            gruppen[-1][0].append((wk, ist_text))
        else:
            gruppen.append([[(wk, ist_text)], form])
    for tools, form in gruppen:
        ergebnis = shape
        abtrag = False
        for wk, _ in tools:
            davor = ergebnis
            ergebnis = davor.cut(wk)
            abtrag = _hat_abtrag(davor, ergebnis, wk) or abtrag
        marke = _form_marke(form) if form else "Ausschnitt"
        nr = form.get("_nr") if form else None
        if ergebnis.isNull() or len(ergebnis.Solids) == 0 or float(ergebnis.Volume) <= 1e-9:
            raise FormFehler("%s: Der Ausschnitt entfernt den gesamten Körper. Prüfe Position, Größe und Tiefe." % marke, nr)
        if not abtrag:
            if any(t for _, t in tools):
                raise FormFehler("%s: Die Gravur berührt die Bauteiloberfläche nicht. Prüfe Position und Tiefe." % marke, nr)
            raise FormFehler("%s: Der Ausschnitt berührt den Körper nicht. Prüfe Position und Tiefe." % marke, nr)
        if form and form.get("sackloch") and form.get("_sack"):
            _sack_registrieren(marke, nr, tools[0][0], form["_sack"])
        shape = ergebnis
    return shape


def _werkzeuge_mit_sack(form: dict, z0: float, h0: float, schraege: float, hoehe: float, boden: float, hoehe_gesamt: float) -> list:
    """Werkzeuge einer abziehenden Form (gedreht). Bei einem Sackloch wird zusätzlich die gedrehte Achse in `_sack` vermerkt."""
    if form.get("sackloch") and _sack_unvollstaendig(form):
        raise FormFehler("%s: %s" % (_form_marke(form), UNVOLLSTAENDIG_MELDUNG), form.get("_nr"))
    liste = [_form_koerper(form, z0, h0, schraege)] + _senk_werkzeuge(form, hoehe_gesamt)
    sack = bool(form.get("sackloch"))
    if sack:
        liste.append(_sack_probe(form, z0, h0))
    werkzeuge = _form_gedreht(liste, form, hoehe, boden, True, _app())
    if sack:
        achse = werkzeuge[-1]
        werkzeuge = werkzeuge[:-1]
        form["_sack"] = [[p.x, p.y, p.z] for p in (achse.Vertexes[0].Point, achse.Vertexes[-1].Point)]
    return werkzeuge


def _formen_zu_solid(formen: list, hoehe: float, boden: float, hoehe_gesamt: float, chronologisch: bool, plus_start=None):
    """Wertet eine Formenliste entweder im Altprojekt-Modus (erst Vereinigen, dann Abziehen) oder chronologisch aus."""
    plus = plus_start
    if not chronologisch:
        minus = []
        schnitt = []
        for form in formen:
            if form.get("aktiv") is False:
                continue
            schraege = float(form.get("schraege_mm") or 0.0)
            op = form.get("operation") or ("abziehen" if form.get("loch") else "vereinigen")
            if op == "abziehen" or form.get("loch"):
                z0 = float(form["z_mm"]) if form.get("z_mm") not in (None, "") else boden
                standard = form.get("h_mm") in (None, "")
                h0 = hoehe_gesamt - z0 + 1.0 if standard else float(form["h_mm"])
                if standard and schraege:
                    schraege = schraege * h0 / max(h0 - 1.0, 1e-6)
                werkzeuge = _werkzeuge_mit_sack(form, z0, h0, schraege, hoehe, boden, hoehe_gesamt)
                minus.extend((wk, form.get("typ") == "text", form) for wk in werkzeuge)
            elif op == "schnittmenge":
                z0 = float(form.get("z_mm") or 0.0)
                if form.get("typ") == "kugel" and form.get("h_mm") in (None, ""):
                    h0 = 2.0 * float(form.get("r") or 0.0)
                else:
                    h0 = float(form["h_mm"]) if form.get("h_mm") not in (None, "") else hoehe - z0
                schnitt.extend(_form_gedreht([_form_koerper(form, z0, h0, schraege)], form, hoehe, boden, False, _app()))
            else:
                z0 = float(form.get("z_mm") or 0.0)
                if form.get("typ") == "kugel" and form.get("h_mm") in (None, ""):
                    h0 = 2.0 * float(form.get("r") or 0.0)
                else:
                    h0 = float(form["h_mm"]) if form.get("h_mm") not in (None, "") else hoehe - z0
                koerper = _form_gedreht([_form_koerper(form, z0, h0, schraege)], form, hoehe, boden, False, _app())[0]
                plus = koerper if plus is None else plus.fuse(koerper)
        if plus is None:
            return None
        for s in schnitt:
            plus = plus.common(s)
        return _formen_abziehen(plus, minus)

    nachlauf_minus = []
    nachlauf_schnitt = []
    for form in formen:
        if form.get("aktiv") is False:
            continue
        schraege = float(form.get("schraege_mm") or 0.0)
        op = form.get("operation") or ("abziehen" if form.get("loch") else "vereinigen")
        if op == "abziehen" or form.get("loch"):
            z0 = float(form["z_mm"]) if form.get("z_mm") not in (None, "") else boden
            standard = form.get("h_mm") in (None, "")
            h0 = hoehe_gesamt - z0 + 1.0 if standard else float(form["h_mm"])
            if standard and schraege:
                schraege = schraege * h0 / max(h0 - 1.0, 1e-6)
            werkzeuge = _werkzeuge_mit_sack(form, z0, h0, schraege, hoehe, boden, hoehe_gesamt)
            if plus is None:
                nachlauf_minus.extend((wk, form.get("typ") == "text", form) for wk in werkzeuge)
            else:
                plus = _formen_abziehen(plus, [(wk, form.get("typ") == "text", form) for wk in werkzeuge])
        elif op == "schnittmenge":
            z0 = float(form.get("z_mm") or 0.0)
            if form.get("typ") == "kugel" and form.get("h_mm") in (None, ""):
                h0 = 2.0 * float(form.get("r") or 0.0)
            else:
                h0 = float(form["h_mm"]) if form.get("h_mm") not in (None, "") else hoehe - z0
            wk = _form_gedreht([_form_koerper(form, z0, h0, schraege)], form, hoehe, boden, False, _app())[0]
            if plus is None:
                nachlauf_schnitt.append(wk)
            else:
                plus = plus.common(wk)
        else:
            z0 = float(form.get("z_mm") or 0.0)
            if form.get("typ") == "kugel" and form.get("h_mm") in (None, ""):
                h0 = 2.0 * float(form.get("r") or 0.0)
            else:
                h0 = float(form["h_mm"]) if form.get("h_mm") not in (None, "") else hoehe - z0
            koerper = _form_gedreht([_form_koerper(form, z0, h0, schraege)], form, hoehe, boden, False, _app())[0]
            plus = koerper if plus is None else plus.fuse(koerper)
            if nachlauf_schnitt:
                for s in nachlauf_schnitt:
                    plus = plus.common(s)
                nachlauf_schnitt.clear()
            if nachlauf_minus:
                plus = _formen_abziehen(plus, nachlauf_minus)
                nachlauf_minus.clear()
    return plus


def _seiten_achse(s: dict, bb):
    """Achse eines seitlichen Sacklochs (Tiefe > 0): [Lochboden, Öffnungsseite], oder None bei Durchgang/Aufbau."""
    import FreeCAD as App

    tiefe = float(s.get("tiefe_mm") or 0.0)
    if tiefe <= 0 or (s.get("operation") or "abziehen") == "aufbauen":
        return None
    pos, z = float(s["pos_mm"]), float(s["z_mm"])
    seite = s["seite"]
    if seite == "vorne":
        boden, richtung = App.Vector(pos, bb.YMin + tiefe, z), App.Vector(0, 1, 0)
    elif seite == "hinten":
        boden, richtung = App.Vector(pos, bb.YMax - tiefe, z), App.Vector(0, -1, 0)
    elif seite == "links":
        boden, richtung = App.Vector(bb.XMin + tiefe, pos, z), App.Vector(1, 0, 0)
    else:
        boden, richtung = App.Vector(bb.XMax - tiefe, pos, z), App.Vector(-1, 0, 0)
    oeffnung = boden - richtung
    return [[boden.x, boden.y, boden.z], [oeffnung.x, oeffnung.y, oeffnung.z]]


def _seitenloecher_anwenden(plus, seitenloecher: list, chronologisch: bool):
    if not seitenloecher:
        return plus
    box = None if chronologisch else _genaue_bbox(plus)
    for seitenloch in seitenloecher:
        if seitenloch.get("aktiv") is False:
            continue
        if chronologisch:
            box = _genaue_bbox(plus)
        wk = _seitenloch_werkzeug(seitenloch, box)
        if seitenloch.get("operation") == "aufbauen":
            plus = plus.fuse(wk)
        else:
            davor = plus
            plus = davor.cut(wk)
            if not _hat_abtrag(davor, plus, wk):
                raise ValueError(
                    "Seitenausschnitt (%s): Der Ausschnitt berührt den Körper nicht. Prüfe Position und Tiefe."
                    % (seitenloch.get("seite") or "Seite")
                )
            if seitenloch.get("sackloch"):
                seite = seitenloch.get("seite") or "Seite"
                achse = _seiten_achse(seitenloch, box)
                if achse is None:
                    raise ValueError("Seitenausschnitt (%s): %s" % (seite, UNVOLLSTAENDIG_MELDUNG))
                _sack_registrieren("Seitenausschnitt (%s)" % seite, None, wk, achse)
        if plus.isNull() or len(plus.Solids) == 0 or plus.Volume <= 1e-6:
            raise ValueError("Die Flächen-Operation ergibt keinen gültigen Volumenkörper.")
        if not plus.isValid():
            raise ValueError("Die Flächen-Operation hat eine ungültige Geometrie erzeugt.")
        plus = plus.removeSplitter()
    return plus


def _app():
    import FreeCAD as App

    return App


def _box_mitte(box):
    """Mitte einer Box: FreeCAD-BoundBox (XMin ...) oder Tupel (x0, y0, z0, x1, y1, z1)."""
    if hasattr(box, "XMin"):
        return ((box.XMin + box.XMax) / 2.0, (box.YMin + box.YMax) / 2.0, (box.ZMin + box.ZMax) / 2.0)
    return ((box[0] + box[3]) / 2.0, (box[1] + box[4]) / 2.0, (box[2] + box[5]) / 2.0)


def _form_gedreht(werkzeuge: list, form: dict, hoehe: float, boden: float, abziehend: bool, App) -> list:
    """Wendet die 3D-Drehung der Form auf ihren Körper (und bei Löchern auf Senkungen) an.

    Fase oder Rundung der Form entsteht vor der Drehung am eigenen Körper; bei abziehenden Formen ist das nicht möglich
    (Prüfung im Sidecar). ``werkzeuge[0]`` ist der Hauptkörper, weitere Einträge (Senkungen) drehen mit demselben Drehpunkt mit.
    """
    from sidecar import drehung as dreh
    from sidecar.eigenteil import form_huelle

    d3 = form.get("dreh3d")
    if not dreh.hat_drehung(d3):
        return werkzeuge
    if abziehend:
        mitte = _box_mitte(_genaue_bbox(werkzeuge[0]))
    else:
        werkzeuge = [_form_kanten(werkzeuge[0], [form], hoehe, boden)] + werkzeuge[1:]
        mitte = _box_mitte(form_huelle(form, hoehe)[0])
    return [_dreh3d_anwenden(w, d3, mitte, App) for w in werkzeuge]


def _flaechen_werkzeug(feature: dict, shape):
    """Prisma der Flächenkontur. Ausschneiden startet knapp außerhalb, damit die Fläche sicher getroffen wird."""
    import FreeCAD as App
    import Part

    from sidecar.flaeche import punkt_von_uv, richtung_feature

    ebene = feature["ebene"]
    n = App.Vector(*[float(c) for c in ebene["normal"]])
    if n.Length < 1e-9:
        raise ValueError("Die gewählte Fläche hat keine Richtung.")
    n.normalize()
    richtung = App.Vector(*richtung_feature(feature))
    op = feature.get("operation")
    tiefe = float(feature.get("tiefe_mm") or 0.0)
    if op == "ausschneiden" and tiefe <= 0:
        ursprung = App.Vector(*[float(c) for c in ebene["ursprung"]])
        bb = _genaue_bbox(shape)
        ecken = [
            App.Vector(x, y, z)
            for x in (bb.XMin, bb.XMax)
            for y in (bb.YMin, bb.YMax)
            for z in (bb.ZMin, bb.ZMax)
        ]
        weit = max((ecke - ursprung).dot(richtung) for ecke in ecken)
        tiefe = max(1.0, weit + 1.0)
    from sidecar.eigenteil import MIN_MASS_MM

    if tiefe < MIN_MASS_MM and not (op == "ausschneiden" and float(feature.get("tiefe_mm") or 0.0) <= 0):
        raise ValueError("Tiefe bzw. Höhe muss mindestens %s mm sein." % ("%g" % MIN_MASS_MM).replace(".", ","))
    kontur = feature["kontur"]
    typ = kontur.get("typ")
    if typ == "kreis":
        mitte = App.Vector(*punkt_von_uv(ebene, float(kontur["x"]), float(kontur["y"])))
        draht = Part.Wire([Part.makeCircle(float(kontur["r"]), mitte, n)])
    elif typ == "rechteck":
        x, y, b, t = (float(kontur[k]) for k in ("x", "y", "b", "t"))
        pts = [App.Vector(*punkt_von_uv(ebene, uu, vv)) for uu, vv in ((x, y), (x + b, y), (x + b, y + t), (x, y + t), (x, y))]
        draht = Part.makePolygon(pts)
    elif typ == "polygon":
        roh = [App.Vector(*punkt_von_uv(ebene, float(p[0]), float(p[1]))) for p in kontur["punkte"]]
        draht = Part.makePolygon(roh + [roh[0]])
    else:
        raise ValueError("Unbekannte Kontur „%s“." % typ)
    flaeche = Part.Face(draht)
    if flaeche.isNull() or flaeche.Area < 1e-6:
        raise ValueError("Die Kontur ergibt keine Fläche. Bitte eine geschlossene Kontur ohne Selbstschnitt zeichnen.")
    # Ausschneiden startet knapp außerhalb der Fläche (entlang der äußeren Normalen),
    # damit die Boolesche Operation die Fläche sicher trifft. „Umkehren“ extrudiert
    # dann vollständig nach außen und trifft den Körper nicht mehr.
    extra = 0.05 if op == "ausschneiden" else 0.0
    if extra:
        flaeche.translate(n * extra)
    koerper = flaeche.extrude(richtung * (tiefe + extra))
    if koerper.isNull() or koerper.Volume <= 1e-6:
        raise ValueError("Aus der Kontur lässt sich kein Körper erzeugen.")
    return koerper


# Toleranzen beim Einrasten der Aufbau-Ebene auf die tatsächliche Körperfläche
EBENE_ABSTAND_MM = 0.02      # größter Abstand der gespeicherten Ebene von der Körperfläche (Rundung der Projektdatei, 32-Bit-Netz)
EBENE_WINKEL_COS = 0.99985   # größte Abweichung der gespeicherten Normalen: etwa 1°


def _ebene_an_flaeche(feature: dict, shape) -> dict:
    """Legt die Ebene eines Aufbaus exakt auf die ebene Körperfläche, an der sie gewählt wurde.

    Die gespeicherte Ebene stammt aus dem Vorschaunetz (32-Bit) und ist in der Projektdatei gerundet. Ein Aufbau startet
    ohne Überlappung genau in der Fläche; schon ein Versatz von wenigen Mikrometern trennt ihn vom Körper
    („Der Körper zerfällt in mehrere Teile“). Die Maße der Kontur bleiben unverändert; nur Ursprung und Richtungsvektoren
    werden auf die Fläche projiziert. Liegt keine passende Fläche in der Nähe, bleibt die Ebene unverändert."""
    import FreeCAD as App
    import Part

    ebene = feature["ebene"]
    n = App.Vector(*[float(c) for c in ebene["normal"]])
    if n.Length < 1e-9:
        return feature
    n.normalize()
    o = App.Vector(*[float(c) for c in ebene["ursprung"]])
    beste = None
    for flaeche in shape.Faces:
        try:
            if flaeche.Surface.TypeId != "Part::GeomPlane":
                continue
            u, v = flaeche.Surface.parameter(o)
            fn = flaeche.normalAt(u, v)
            if fn.dot(n) < EBENE_WINKEL_COS:
                continue
            abstand = (o - flaeche.Surface.value(u, v)).dot(fn)
            if abs(abstand) > EBENE_ABSTAND_MM:
                continue
            nah = flaeche.distToShape(Part.Vertex(o))[0]
        except Exception:
            continue
        if nah > EBENE_ABSTAND_MM + 1e-6:
            continue
        if beste is None or nah < beste[0]:
            beste = (nah, fn, abstand)
    if beste is None:
        return feature
    _nah, fn, abstand = beste
    ursprung = o - fn * abstand
    eu = App.Vector(*[float(c) for c in ebene["u"]])
    eu = eu - fn * eu.dot(fn)
    if eu.Length < 1e-9:
        return feature
    eu.normalize()
    ev = fn.cross(eu)
    neu = dict(feature)
    neu["ebene"] = {
        "ursprung": [ursprung.x, ursprung.y, ursprung.z],
        "normal": [fn.x, fn.y, fn.z],
        "u": [eu.x, eu.y, eu.z],
        "v": [ev.x, ev.y, ev.z],
    }
    return neu


def _flaechen_achse(feature: dict):
    """Achse einer Flächenbohrung oder -tasche mit Tiefe: [Boden, Öffnungsseite] in der Mitte der Kontur, sonst None."""
    from sidecar.flaeche import punkt_von_uv, richtung_feature

    if feature.get("operation") == "hinzufuegen":
        return None
    tiefe = float(feature.get("tiefe_mm") or 0.0)
    kontur = feature.get("kontur") or {}
    if tiefe <= 0 or kontur.get("typ") not in ("kreis", "rechteck"):
        return None
    if kontur["typ"] == "kreis":
        u, v = float(kontur["x"]), float(kontur["y"])
    else:
        u, v = float(kontur["x"]) + float(kontur["b"]) / 2.0, float(kontur["y"]) + float(kontur["t"]) / 2.0
    mitte = punkt_von_uv(feature["ebene"], u, v)
    r = richtung_feature(feature)
    boden = [mitte[i] + r[i] * tiefe for i in range(3)]
    return [boden, [boden[i] - r[i] for i in range(3)]]


def _flaechen_feature_versuch(plus, feature: dict, bezeichnung: str):
    """Wendet ein einzelnes Flächen-Feature an und prüft das Ergebnis. Gibt den neuen Körper zurück oder wirft ValueError."""
    try:
        werkzeug = _flaechen_werkzeug(feature, plus)
    except ValueError as exc:
        raise ValueError("%s: %s" % (bezeichnung, exc))
    try:
        if feature.get("operation") == "hinzufuegen":
            neu = plus.fuse(werkzeug)
        else:
            neu = plus.cut(werkzeug)
    except Exception as exc:
        raise ValueError("%s: Die Operation ist fehlgeschlagen (%s)." % (bezeichnung, exc))
    if neu.isNull() or len(neu.Solids) == 0 or neu.Volume <= 1e-6:
        raise ValueError("%s: Die Operation ergibt keinen gültigen Körper." % bezeichnung)
    if len(neu.Solids) != 1:
        raise ValueError("%s: Der Körper zerfällt in mehrere Teile. Bitte eine kleinere Tiefe oder eine andere Kontur wählen." % bezeichnung)
    if not neu.isValid():
        raise ValueError("%s: Die Operation hat eine ungültige Geometrie erzeugt." % bezeichnung)
    if feature.get("operation") != "hinzufuegen" and not _hat_abtrag(plus, neu, werkzeug):
        raise ValueError("%s: Der Ausschnitt trifft den Körper nicht. Lage, Tiefe oder Richtung prüfen." % bezeichnung)
    if feature.get("operation") != "hinzufuegen":
        if feature.get("sackloch"):
            achse = _flaechen_achse(feature)
            if achse is None:
                raise ValueError("%s: %s" % (bezeichnung, UNVOLLSTAENDIG_MELDUNG))
            _sack_registrieren(bezeichnung, None, werkzeug, achse)
    if feature.get("operation") == "hinzufuegen" and not _hat_zuwachs(plus, werkzeug):
        raise ValueError("%s: Das Hinzufügen verändert den Körper nicht. Die Kontur liegt vielleicht im vorhandenen Material." % bezeichnung)
    return neu


def _flaechen_features_anwenden(plus, features: list):
    """Wendet Flächen-Features der Reihe nach an. Der Körper bleibt ein einzelner gültiger Solid.

    Ein Aufbau wird zuerst mit der gespeicherten Ebene versucht, damit bestehende Projekte ihre Geometrie bit-genau behalten.
    Scheitert er nur, weil die gespeicherte Ebene (gerundete Projektdatei, 32-Bit-Netz) um Mikrometer neben der Körperfläche
    liegt, wird die Ebene einmal auf die tatsächliche Körperfläche gelegt (`_ebene_an_flaeche`) und der Aufbau wiederholt."""
    if not features:
        return plus
    for index, feature in enumerate(features, 1):
        if not isinstance(feature, dict) or feature.get("aktiv") is False:
            continue
        bezeichnung = feature.get("name") or ("Fläche %d" % index)
        try:
            neu = _flaechen_feature_versuch(plus, feature, bezeichnung)
        except ValueError:
            if feature.get("operation") != "hinzufuegen":
                raise
            eingerastet = _ebene_an_flaeche(feature, plus)
            if eingerastet is feature:
                raise
            neu = _flaechen_feature_versuch(plus, eingerastet, bezeichnung)
        plus = neu.removeSplitter()
    return plus
    for index, feature in enumerate(features, 1):
        if not isinstance(feature, dict) or feature.get("aktiv") is False:
            continue
        bezeichnung = feature.get("name") or ("Fläche %d" % index)
        if feature.get("operation") == "hinzufuegen":
            feature = _ebene_an_flaeche(feature, plus)
        try:
            werkzeug = _flaechen_werkzeug(feature, plus)
        except ValueError as exc:
            raise ValueError("%s: %s" % (bezeichnung, exc))
        try:
            if feature.get("operation") == "hinzufuegen":
                neu = plus.fuse(werkzeug)
            else:
                neu = plus.cut(werkzeug)
        except Exception as exc:
            raise ValueError("%s: Die Operation ist fehlgeschlagen (%s)." % (bezeichnung, exc))
        if neu.isNull() or len(neu.Solids) == 0 or neu.Volume <= 1e-6:
            raise ValueError("%s: Die Operation ergibt keinen gültigen Körper." % bezeichnung)
        if len(neu.Solids) != 1:
            raise ValueError("%s: Der Körper zerfällt in mehrere Teile. Bitte eine kleinere Tiefe oder eine andere Kontur wählen." % bezeichnung)
        if not neu.isValid():
            raise ValueError("%s: Die Operation hat eine ungültige Geometrie erzeugt." % bezeichnung)
        if feature.get("operation") != "hinzufuegen" and not _hat_abtrag(plus, neu, werkzeug):
            raise ValueError("%s: Der Ausschnitt trifft den Körper nicht. Lage, Tiefe oder Richtung prüfen." % bezeichnung)
        if feature.get("operation") == "hinzufuegen" and not _hat_zuwachs(plus, werkzeug):
            raise ValueError("%s: Das Hinzufügen verändert den Körper nicht. Die Kontur liegt vielleicht im vorhandenen Material." % bezeichnung)
        plus = neu.removeSplitter()
    return plus


def _eigen_shape(params: dict):
    """Extrudiert die gezeichneten Formen inkl. eigenständiger boolescher Körpergruppen."""
    hoehe = float(params["Hoehe"])
    boden = float(params.get("Boden") or 0.0)
    chronologisch = params.get("AuswertungModus") == "chronologisch"
    mesh_stl = params.get("MeshStl")
    # Oberkante des Materials wie eigenteil_hoehe: die Standardhöhe zählt nur, wenn nichts anderes Material hinzufügt
    hoehe_gesamt = 0.0
    if isinstance(mesh_stl, dict):
        bb = mesh_stl.get("bbox_mm") or []
        sk = mesh_stl.get("skala") or [1.0, 1.0, 1.0]
        if len(bb) == 6:
            hoehe_gesamt = max(
                hoehe_gesamt,
                (float(bb[5]) - float(bb[2])) * float(sk[2]),
                float(bb[5]) * float(sk[2]),
            )
    from sidecar.eigenteil import form_oberkante

    _SACK_REGISTER.clear()
    for nr, f in enumerate(params["Formen"], 1):
        f["_nr"] = nr
    for f in params["Formen"]:
        if not f.get("loch"):
            hoehe_gesamt = max(hoehe_gesamt, form_oberkante(f, hoehe))
    for _r, z_p in params.get("Profil") or []:
        hoehe_gesamt = max(hoehe_gesamt, float(z_p))
    if hoehe_gesamt <= 0:
        hoehe_gesamt = hoehe

    basis_formen = [f for f in params["Formen"] if not f.get("bool_gruppe")]
    plus = None
    if isinstance(mesh_stl, dict):
        import FreeCAD as App
        import Mesh
        import Part

        plus = _mesh_stl_zu_solid(mesh_stl, App, Part, Mesh)
    if params.get("Profil"):
        prof = _profil_koerper(params)
        plus = prof if plus is None else plus.fuse(prof)
    plus = _formen_zu_solid(basis_formen, hoehe, boden, hoehe_gesamt, chronologisch, plus_start=plus)
    if plus is None:
        raise ValueError("Keine Form, die Material hinzufügt.")

    # Boolesche Gruppen (aus booleschKombinieren) jeweils als vollständigen Teilkörper auswerten und kombinieren
    gruppen_ids = []
    gruppen_map = {}
    for f in params["Formen"]:
        gid = f.get("bool_gruppe")
        if not gid or f.get("aktiv") is False:
            continue
        if gid not in gruppen_map:
            gruppen_ids.append(gid)
            gruppen_map[gid] = {"op": f.get("bool_op") or "vereinigen", "formen": []}
        gruppen_map[gid]["formen"].append(f)

    for gid in gruppen_ids:
        grp = gruppen_map[gid]
        grp_solid = _formen_zu_solid(grp["formen"], hoehe, boden, hoehe_gesamt, True)
        if grp_solid is None or grp_solid.isNull() or len(grp_solid.Solids) == 0 or grp_solid.Volume <= 1e-6:
            raise ValueError("Der kombinierte Teilkörper enthält kein gültiges Volumen.")
        grp_seiten = [
            s for s in (params.get("Seitenloecher") or [])
            if s.get("bool_gruppe") == gid and s.get("aktiv") is not False
        ]
        if grp_seiten:
            grp_solid = _seitenloecher_anwenden(grp_solid, grp_seiten, True)
        bop = grp["op"]
        if bop == "abziehen":
            davor = plus
            plus = davor.cut(grp_solid)
            if not _hat_abtrag(davor, plus, grp_solid):
                erste = grp["formen"][0] if grp["formen"] else {}
                raise FormFehler(
                    "%s: Die abgezogene Gruppe berührt den Körper nicht. Prüfe Position und Tiefe." % _form_marke(erste),
                    erste.get("_nr"),
                )
        elif bop == "schnittmenge":
            plus = plus.common(grp_solid)
        else:
            plus = plus.fuse(grp_solid)
    if plus.isNull() or len(plus.Solids) == 0 or plus.Volume <= 1e-6:
        raise ValueError("Die boolesche Operation ergibt keinen gültigen Volumenkörper (z. B. keine Überlappung bei Schnittmenge oder Körper vollständig abgezogen).")
    if not plus.isValid():
        raise ValueError("Die boolesche Operation hat eine ungültige Geometrie erzeugt.")
    plus = plus.removeSplitter()
    # Gedrehte Formen haben ihre Kante schon am eigenen Körper bekommen
    from sidecar import drehung as dreh

    plus = _form_kanten(plus, [dict(f, kante_art="keine") if dreh.hat_drehung(f.get("dreh3d")) else f for f in params["Formen"]], hoehe_gesamt, boden)
    plus = _kante_bearbeiten(plus, True, int(params.get("KanteObenArt") or 0), float(params.get("KanteObenMm") or 0.0), "Obere Kante")
    plus = _kante_bearbeiten(plus, False, 1, float(params.get("KanteUntenMm") or 0.0), "Untere Fase")
    basis_seiten = [
        s for s in (params.get("Seitenloecher") or [])
        if not s.get("bool_gruppe") and s.get("aktiv") is not False
    ]
    plus = _seitenloecher_anwenden(plus, basis_seiten, chronologisch)
    plus = _kanten_ops_anwenden(plus, params.get("KantenOps") or [])
    # Drehpunkt vor den Flächen-Features, damit eine spätere Teildrehung den bisherigen Körper nicht verschiebt.
    dreh_mitte = _box_mitte(_genaue_bbox(plus))
    plus = _flaechen_features_anwenden(plus, params.get("FlaechenFeatures") or [])
    _sack_endpruefung(plus, isinstance(mesh_stl, dict))
    d_teil = params.get("Dreh3d")
    if dreh.hat_drehung(d_teil):
        # Formen, Löcher, Seitenlöcher, Profil, STL, Kanten und Flächen-Features drehen gemeinsam.
        plus = _dreh3d_anwenden(plus, d_teil, dreh_mitte, _app())
    return plus, dreh_mitte


def _kanten_extrahieren(shape) -> list[dict]:
    """Extrahiert lokale Kanten mit geometrischer Signatur (inkl. angrenzender Flächennormalen) für stabile Auswahl."""
    bb = _genaue_bbox(shape)
    dx = max(1e-6, bb.XMax - bb.XMin)
    dy = max(1e-6, bb.YMax - bb.YMin)
    dz = max(1e-6, bb.ZMax - bb.ZMin)
    ergebnis = []
    for e in shape.Edges:
        laenge = float(e.Length)
        if laenge <= 1e-4:
            continue
        p_mid = (e.FirstParameter + e.LastParameter) / 2.0
        mitte = e.valueAt(p_mid)
        try:
            tang = e.tangentAt(p_mid)
            richtung = [round(float(tang.x), 4), round(float(tang.y), 4), round(float(tang.z), 4)]
        except Exception:
            richtung = [0.0, 0.0, 0.0]
        normalen = []
        try:
            for f in shape.ancestorsOfType(e, type(shape.Faces[0])) if shape.Faces else []:
                try:
                    uv = f.Surface.parameter(mitte)
                    n = f.normalAt(uv[0], uv[1])
                except Exception:
                    n = f.normalAt(0, 0)
                normalen.append([round(float(n.x), 4), round(float(n.y), 4), round(float(n.z), 4)])
        except Exception:
            normalen = []
        typ_id = getattr(e.Curve, "TypeId", "")
        if "GeomLine" in typ_id:
            k_typ = "gerade"
            p1 = e.Vertexes[0].Point
            p2 = e.Vertexes[-1].Point
            punkte = [
                [round(float(p1.x), 3), round(float(p1.y), 3), round(float(p1.z), 3)],
                [round(float(p2.x), 3), round(float(p2.y), 3), round(float(p2.z), 3)],
            ]
        else:
            k_typ = "kreis" if ("GeomCircle" in typ_id and e.isClosed()) else ("bogen" if "GeomCircle" in typ_id else "sonstige")
            try:
                pts = e.discretize(24)
                punkte = [[round(float(p.x), 3), round(float(p.y), 3), round(float(p.z), 3)] for p in pts]
            except Exception:
                punkte = []
            p1 = e.Vertexes[0].Point if e.Vertexes else mitte
            p2 = e.Vertexes[-1].Point if e.Vertexes else mitte
        mitte_r = [round(float(mitte.x), 3), round(float(mitte.y), 3), round(float(mitte.z), 3)]
        rel_mitte = [
            round((float(mitte.x) - bb.XMin) / dx, 4),
            round((float(mitte.y) - bb.YMin) / dy, 4),
            round((float(mitte.z) - bb.ZMin) / dz, 4),
        ]
        kid = "k_%s_%.2f_%.2f_%.2f_%.2f" % (k_typ[0], mitte_r[0], mitte_r[1], mitte_r[2], laenge)
        ergebnis.append(
            {
                "id": kid,
                "typ": k_typ,
                "mitte": mitte_r,
                "rel_mitte": rel_mitte,
                "flaechen_normalen": normalen,
                "p1": [round(float(p1.x), 3), round(float(p1.y), 3), round(float(p1.z), 3)],
                "p2": [round(float(p2.x), 3), round(float(p2.y), 3), round(float(p2.z), 3)],
                "richtung": richtung,
                "laenge": round(laenge, 3),
                "punkte": punkte,
            }
        )
    return ergebnis


def _normalen_passen(sig_norm: list, edge_norm: list) -> bool:
    """Prüft, ob die angrenzenden Flächennormalen übereinstimmen (verhindert Sprung auf gegenüberliegende Kante)."""
    if not sig_norm or not edge_norm:
        return True
    for sn in sig_norm:
        if not any((sn[0] * en[0] + sn[1] * en[1] + sn[2] * en[2]) >= 0.85 for en in edge_norm):
            return False
    return True


def _kante_matchen(shape, sig: dict):
    """Findet die geometrisch passende FreeCAD-Kante über Typ, Flächennormalen, Tangente und Lage. Verlangt Eindeutigkeit."""
    import FreeCAD as App
    import Part

    edges = shape.Edges
    bb = _genaue_bbox(shape)
    dx = max(1e-6, bb.XMax - bb.XMin)
    dy = max(1e-6, bb.YMax - bb.YMin)
    dz = max(1e-6, bb.ZMax - bb.ZMin)

    mitte = sig.get("mitte") or [0.0, 0.0, 0.0]
    ziel_vec = App.Vector(float(mitte[0]), float(mitte[1]), float(mitte[2]))
    ziel_vtx = Part.Vertex(ziel_vec)
    richtung = sig.get("richtung")
    laenge = sig.get("laenge")
    sig_typ = sig.get("typ")
    sig_norm = sig.get("flaechen_normalen") or []
    sig_rel = sig.get("rel_mitte")
    ist_legacy = not sig_norm and not sig_rel

    kandidaten = []
    for e in edges:
        if float(e.Length) <= 1e-4:
            continue
        typ_id = getattr(e.Curve, "TypeId", "")
        e_typ = "gerade" if "GeomLine" in typ_id else ("kreis" if ("GeomCircle" in typ_id and e.isClosed()) else ("bogen" if "GeomCircle" in typ_id else "sonstige"))
        if sig_typ and sig_typ in ("gerade", "kreis") and e_typ != sig_typ:
            continue

        p_mid = (e.FirstParameter + e.LastParameter) / 2.0
        em = e.valueAt(p_mid)

        # Angrenzende Flächennormalen prüfen (verhindert Springen auf gegenüberliegende Kante)
        if sig_norm and shape.Faces:
            e_norm = []
            for f in shape.ancestorsOfType(e, type(shape.Faces[0])):
                try:
                    uv = f.Surface.parameter(em)
                    n = f.normalAt(uv[0], uv[1])
                except Exception:
                    n = f.normalAt(0, 0)
                e_norm.append([float(n.x), float(n.y), float(n.z)])
            if not _normalen_passen(sig_norm, e_norm):
                continue

        # Tangentenrichtung prüfen
        if richtung and any(abs(float(x)) > 1e-5 for x in richtung):
            try:
                t = e.tangentAt(p_mid)
                dot = abs(t.x * float(richtung[0]) + t.y * float(richtung[1]) + t.z * float(richtung[2]))
                if dot < (0.95 if ist_legacy else 0.9):
                    continue
            except Exception:
                pass

        d_mitte = (em - ziel_vec).Length
        d_kurve = float(e.distToShape(ziel_vtx)[0])
        if ist_legacy:
            # Altprojekte ohne Flächennormalen/rel_mitte nur bei exakter Lage auf der Kante akzeptieren, niemals raten
            exakt_mitte = d_kurve <= 0.35 and d_mitte <= 0.5 and (not laenge or abs(float(e.Length) - float(laenge)) <= 0.5)
            durch_vor_op_gekuerzt = d_kurve <= 0.15 and d_mitte <= 2.5
            if not (exakt_mitte or durch_vor_op_gekuerzt):
                continue
            score = d_kurve * 2.0 + d_mitte
        else:
            rel_dist = 1e9
            if sig_rel and len(sig_rel) == 3:
                er = [(float(em.x) - bb.XMin) / dx, (float(em.y) - bb.YMin) / dy, (float(em.z) - bb.ZMin) / dz]
                rel_dist = max(abs(er[0] - float(sig_rel[0])), abs(er[1] - float(sig_rel[1])), abs(er[2] - float(sig_rel[2])))

            # Entweder exakte geometrische Nähe oder konsistente relative Lage nach Maßänderung
            if d_kurve > 0.8 and d_mitte > 1.2 and rel_dist > 0.08:
                continue

            score = min(d_kurve * 2.0 + d_mitte, rel_dist * 10.0)
            if laenge and float(laenge) > 0:
                score += 0.1 * abs(float(e.Length) - float(laenge))
        kandidaten.append((score, e))

    if not kandidaten:
        return None
    kandidaten.sort(key=lambda item: item[0])
    if len(kandidaten) >= 2 and abs(kandidaten[1][0] - kandidaten[0][0]) < 0.05:
        # Nicht eindeutig (z. B. symmetrische Kanten ohne klare Unterscheidung) -> erneute Auswahl verlangen
        return None
    return kandidaten[0][1] if kandidaten[0][0] < 2.0 else None


def _kanten_ops_anwenden(shape, kanten_ops: list):
    """Wendet selektive Verrundungen und Fasen mit vollständiger Volumen-/Mannigfaltigkeitsprüfung an."""
    for idx, op in enumerate(kanten_ops or [], 1):
        if not isinstance(op, dict) or op.get("aktiv") is False:
            continue
        kanten_sigs = op.get("kanten") or []
        if not kanten_sigs:
            continue
        art = op.get("art")
        mm = float(op.get("wert_mm") or 0.0)
        name = op.get("name") or ("Verrundung %d" % idx if art == "rund" else "Fase %d" % idx)
        if art not in ("rund", "fase"):
            raise ValueError("%s: Unbekannte Kantenoperation „%s“." % (name, art))
        if mm <= 1e-6:
            raise ValueError("%s: Maß muss größer als 0 mm sein." % name)

        treffer = []
        for sig in kanten_sigs:
            e = _kante_matchen(shape, sig)
            if e is None:
                raise ValueError("%s: Ausgewählte Kante konnte nicht eindeutig zugeordnet werden. Bitte Kante erneut auswählen." % name)
            if not any(e.isSame(vorh) for vorh in treffer):
                treffer.append(e)

        try:
            neu = shape.makeFillet(mm, treffer) if art == "rund" else shape.makeChamfer(mm, treffer)
        except Exception as exc:
            raise ValueError(
                "%s (%.2f mm) ist an den gewählten Kanten nicht möglich (%s). Tipp: Radius verkleinern oder Schritt in der Konstruktionshistorie deaktivieren."
                % (name, mm, exc)
            )
        if neu.isNull() or not neu.isValid() or len(neu.Solids) != 1 or neu.Volume <= 1e-6:
            raise ValueError("%s (%.2f mm) ergibt keinen gültigen Volumenkörper. Kleineren Wert wählen." % (name, mm))
        if len(neu.Shells) != 1 or not neu.Shells[0].isClosed():
            raise ValueError("%s (%.2f mm) erzeugt eine nicht-mannigfaltige oder offene Geometrie." % (name, mm))
        shape = neu
    return shape


def _shapes_fuer(teil: dict):
    import FreeCAD as App
    rolle = teil["rolle"]
    params = teil["params"]
    if rolle == "grundplatte":
        from hausraster_geom import make_plate_shape

        return {"Grundplatte": _drucklage(make_plate_shape(params), App)}, {"zentriert": True}
    if rolle == "box":
        from hausraster_geom import make_box_shape

        return {"Box": _drucklage(make_box_shape(params), App)}, {"zentriert": True}
    if rolle == "phase4":
        from hausraster_phase4_geom import make_phase4_box

        _p, shapes, _hinweise = make_phase4_box(params)
        return {name: _drucklage(shape, App) for name, shape in shapes.items()}, {"zentriert": True}
    if rolle == "verbinder":
        from hausraster_geom import make_verbinder_clip_shape

        return {"Plattenverbinder": _drucklage(make_verbinder_clip_shape(params, drucklage=True), App)}, {"zentriert": True}
    if rolle == "rastclip":
        from hausraster_geom import make_rastclip_shape

        return {"Rastclip": _drucklage(make_rastclip_shape(params), App)}, {"zentriert": False}
    if rolle == "eigen":
        roh, dreh_mitte = _eigen_shape(params)
        zmin = _genaue_bbox(roh).ZMin
        # Die Drucklage setzt den tiefsten Punkt auf z = 0; die Verschiebung wird gemeldet, damit die 3D-Ansicht den Drehpunkt
        # (in den gezeichneten Koordinaten) an die richtige Höhe legt.
        versatz_z = round(-zmin, 4) if abs(zmin) > 1e-4 else 0.0
        shape = _drucklage(roh, App)
        lokal_kanten = _kanten_extrahieren(shape)
        lage = teil.get("global_lage") or {}
        gx = float(lage.get("x_mm") or 0.0)
        gy = float(lage.get("y_mm") or 0.0)
        gz = float(lage.get("z_mm") or 0.0)
        gd = float(lage.get("drehung") or 0.0)
        bb0 = _genaue_bbox(shape)
        lage_info = {
            "dz": versatz_z,
            "cx": (bb0.XMin + bb0.XMax) / 2.0,
            "cy": (bb0.YMin + bb0.YMax) / 2.0,
            "gd": gd,
            "gx": gx,
            "gy": gy,
            "gz": gz,
            "dreh_mitte": [round(float(dreh_mitte[0]), 4), round(float(dreh_mitte[1]), 4), round(float(dreh_mitte[2]), 4)],
        }
        if gd % 360:
            bb = _genaue_bbox(shape)
            cx = (bb.XMin + bb.XMax) / 2.0
            cy = (bb.YMin + bb.YMax) / 2.0
            shape = shape.copy()
            shape.rotate(App.Vector(cx, cy, 0.0), App.Vector(0, 0, 1), gd)
        if gx != 0.0 or gy != 0.0 or gz != 0.0:
            shape = shape.copy()
            shape.translate(App.Vector(gx, gy, gz))
        return {"Eigenteil": shape}, {"zentriert": False, "lokal_kanten": lokal_kanten, "versatz_z_mm": versatz_z, "lage": lage_info}
    if rolle == "ersatzteil":
        from sidecar.ersatzteil_geom import baue_ersatzteil

        shape = baue_ersatzteil(params)
        if str(params.get("art")) in DRUCK_UMGEDREHT:
            shape = _umdrehen(shape, App)
        return {"Ersatzteil": _drucklage(shape, App)}, {"zentriert": False}
    if rolle == "kabel":
        from sidecar.kabel_geom import baue_kabel

        return {"Kabel": _drucklage(baue_kabel(params), App)}, {"zentriert": False}
    if rolle == "gehaeuse":
        from sidecar.gehaeuse_geom import baue_gehaeuse

        name = "Deckel" if str(params.get("teil")) == "deckel" else "Gehäuse"
        shape = baue_gehaeuse(params)
        if name == "Deckel" and str(params.get("deckel")) != "schiebe":
            # Der Schraubdeckel ist in Einbaulage modelliert (Rand nach unten). Zum Drucken liegt die glatte Oberseite
            # auf dem Bett und der Rand zeigt nach oben, sonst hängt die ganze Platte über dem Rand.
            shape = _umdrehen(shape, App)
        return {name: _drucklage(shape, App)}, {"zentriert": False}
    if rolle == "besteck":
        from hausraster_phase3_geom import besteck_teile

        plan, shapes = besteck_teile(params)
        meta = {"zentriert": False, "segmente": []}
        ausgabe = {}
        for name, shape in shapes.items():
            ausgabe[name] = _drucklage(shape, App)
        for seg in plan.segmente:
            meta["segmente"].append(
                {"name": "Segment_%d_%d" % (seg.ix + 1, seg.iy + 1), "x0": seg.x0, "y0": seg.y0, "breite": seg.breite, "tiefe": seg.tiefe}
            )
        return ausgabe, meta
    raise ValueError("Unbekannte Rolle %s" % rolle)


def _passt_soll(ist, soll, tol=0.6) -> str:
    if not soll:
        return ""
    # Die Toleranz darf nie größer sein als die halbe kleinste Soll-Abmessung (sonst prüft sie bei kleinen Teilen nichts)
    positiv = [float(v) for v in soll if float(v) > 0]
    if positiv:
        tol = min(tol, 0.5 * min(positiv))
    diffs = [abs(float(ist[i]) - float(soll[i])) for i in range(3)]
    if any(d > tol for d in diffs):
        from sidecar.eigenteil import mm_text

        return "BREP-Maß %s×%s×%s mm weicht vom Soll %s×%s×%s mm ab." % (
            mm_text(ist[0]), mm_text(ist[1]), mm_text(ist[2]), mm_text(soll[0]), mm_text(soll[1]), mm_text(soll[2])
        )
    return ""


_BAURAUM_MM = [256.0, 256.0, 256.0]


def _bauraum_fehler(bbox) -> str:
    grenzen = tuple(_BAURAUM_MM)
    if any(bbox[i] > grenzen[i] + 0.2 for i in range(3)):
        if len(set(grenzen)) == 1:
            text = "%s mm" % ("%g" % grenzen[0]).replace(".", ",")
        else:
            text = "%s mm" % "×".join(("%g" % g).replace(".", ",") for g in grenzen)
        return "Teil überschreitet den Bauraum %s: %.1f×%.1f×%.1f mm." % ((text,) + tuple(bbox))
    return ""


def _mesh_stl_aus_daten(mesh_stl: dict, lage: dict, App, Mesh):
    import base64
    import tempfile

    raw = base64.b64decode(mesh_stl["stl_b64"])
    fd, tmp_name = tempfile.mkstemp(suffix=".stl")
    os.close(fd)
    tmp_path = Path(tmp_name)
    try:
        tmp_path.write_bytes(raw)
        mesh = Mesh.Mesh(str(tmp_path))
    finally:
        try:
            tmp_path.unlink()
        except OSError:
            pass
    sk = mesh_stl.get("skala") or [1.0, 1.0, 1.0]
    sx, sy, sz = float(sk[0]), float(sk[1]), float(sk[2])
    if abs(sx - 1.0) > 1e-6 or abs(sy - 1.0) > 1e-6 or abs(sz - 1.0) > 1e-6:
        mat = App.Matrix()
        mat.scale(sx, sy, sz)
        mesh.transform(mat)
    gd = float((lage or {}).get("drehung") or 0.0)
    if gd % 360:
        bb = mesh.BoundBox
        cx = (bb.XMin + bb.XMax) / 2.0
        cy = (bb.YMin + bb.YMax) / 2.0
        pl = App.Placement(App.Vector(0, 0, 0), App.Rotation(App.Vector(0, 0, 1), gd), App.Vector(cx, cy, 0))
        mesh.transform(pl.toMatrix())
    gx = float((lage or {}).get("x_mm") or 0.0)
    gy = float((lage or {}).get("y_mm") or 0.0)
    gz = float((lage or {}).get("z_mm") or 0.0)
    if gx != 0.0 or gy != 0.0 or gz != 0.0:
        mesh.translate(gx, gy, gz)
    return mesh


def _mesh_stl_hat_zusatz(params: dict) -> bool:
    """Prüft, ob ein importiertes STL-Teil zusätzliche Formen oder Operationen enthält."""
    if any(f.get("aktiv") is not False for f in (params.get("Formen") or [])):
        return True
    if params.get("Profil") or params.get("Dreh3d"):
        return True
    if any(s.get("aktiv") is not False for s in (params.get("Seitenloecher") or [])):
        return True
    if any(k.get("aktiv") is not False for k in (params.get("KantenOps") or [])):
        return True
    return float(params.get("KanteObenMm") or 0.0) > 0 or float(params.get("KanteUntenMm") or 0.0) > 0


def _mesh_stl_zu_solid(mesh_stl: dict, App, Part, Mesh):
    """Wandelt ein importiertes STL-Netz in einen geschlossenen FreeCAD-Volumenkörper um."""
    m = _mesh_stl_aus_daten(mesh_stl, {}, App, Mesh)
    shape = Part.Shape()
    shape.makeShapeFromMesh(m.Topology, 0.1)
    try:
        solid = Part.makeSolid(shape)
    except Exception:
        solid = Part.makeSolid(Part.Shell(shape.Faces))
    if solid.isNull() or solid.Volume <= 1e-6:
        raise ValueError("Das importierte STL-Netz ist kein geschlossener Volumenkörper und kann nicht mit neuen Formen kombiniert werden.")
    return solid.removeSplitter()


def _sicherer_dateiname(wert: str) -> str:
    sauber = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in str(wert or "teil"))
    return sauber.strip("_") or "teil"


def _eindeutiger_dateistamm(basis: str, belegt: set[str]) -> str:
    name = basis
    nummer = 2
    while name.casefold() in belegt:
        name = f"{basis}_{nummer}"
        nummer += 1
    belegt.add(name.casefold())
    return name


def baue_teil(teil: dict, out_dir: Path, dateistaemme: set[str] | None = None) -> dict:
    belegt = dateistaemme if dateistaemme is not None else set()
    import FreeCAD as App
    import Mesh
    from hausraster_fcstd import export_step, export_stl
    from sidecar.cad_kernel.threemf import schreibe_3mf
    from sidecar.paths import HAUSRASTER_SRC

    if teil["rolle"] == "eigen" and isinstance((teil.get("params") or {}).get("MeshStl"), dict) and not _mesh_stl_hat_zusatz(teil["params"]):
        datei_id = _eindeutiger_dateistamm(_sicherer_dateiname(teil["id"]), belegt)
        stl = out_dir / ("%s.stl" % datei_id)
        threemf = out_dir / ("%s.3mf" % datei_id)
        fcstd = out_dir / ("%s.FCStd" % datei_id)
        m = _mesh_stl_aus_daten(teil["params"]["MeshStl"], teil.get("global_lage") or {}, App, Mesh)
        bb = m.BoundBox
        bbox_mm = [float(bb.XLength), float(bb.YLength), float(bb.ZLength)]
        bauraum = _bauraum_fehler(bbox_mm)
        if bauraum:
            return {"id": datei_id, "rolle": teil.get("rolle") or "eigen", "name": teil.get("name") or datei_id, "ok": False, "fehler": [bauraum], "dateien": [{"id": datei_id, "name": teil.get("name") or datei_id, "ok": False, "fehler": bauraum}], "hinweise": []}
        m.write(str(stl))
        punkte_3mf, dreiecke_3mf = m.Topology
        schreibe_3mf(threemf, [(teil.get("name") or datei_id, [(v.x, v.y, v.z) for v in punkte_3mf], dreiecke_3mf)])
        if fcstd.exists():
            fcstd.unlink()
        doc = App.newDocument(datei_id)
        obj = doc.addObject("Mesh::Feature", "ImportSTL")
        obj.Mesh = m
        doc.recompute()
        doc.saveAs(str(fcstd))
        App.closeDocument(doc.Name)
        try:
            vol = float(m.Volume)
        except Exception:
            vol = 0.0
        mesh_info = _mesh_info(Mesh, stl)
        solid_info = {"valid": bool(mesh_info.get("ok")), "solids": 1 if mesh_info.get("ok") else 0, "volume_mm3": vol, "bbox_mm": bbox_mm, "zmin": float(bb.ZMin)}
        ok = bool(mesh_info.get("ok")) and stl.stat().st_size > 200 and fcstd.stat().st_size > 200
        fehler_liste = [] if ok else [mesh_info.get("fehler") or "STL-Export fehlgeschlagen."]
        hinweise = [] if mesh_info.get("ok") else [mesh_info.get("fehler") or "Das STL-Netz ist möglicherweise nicht druckbar."]
        return {
            "id": datei_id,
            "rolle": teil.get("rolle") or "eigen",
            "name": teil.get("name") or "ImportSTL",
            "ok": ok,
            "fehler": fehler_liste,
            "hinweise": hinweise,
            "dateien": [{
                "id": datei_id,
                "name": teil.get("name") or "ImportSTL",
                "ok": ok,
                "anzahl": int(teil.get("anzahl") or 1),
                "passt_in_bauraum": True,
                "soll_mm": teil.get("soll_mm"),
                "solid": solid_info,
                "mesh_freecad": mesh_info,
                "fcstd_erneut_geladen": {"ok": True, "koerper": [{"name": "ImportSTL", "valid": ok, "solids": 1 if ok else 0, "volume_mm3": vol, "bbox_mm": bbox_mm, "zmin": float(bb.ZMin)}]},
                "stl": str(stl),
                "threemf": str(threemf),
                "step": "",
                "fcstd": str(fcstd),
                "platz": {"zentriert": False, "z_mm": 0.0},
            }],
        }

    shapes, meta = _shapes_fuer(teil)
    dateien = []
    fehler = []
    hinweise: list[str] = []
    soll = teil.get("soll_mm")
    haupt = True
    for name, shape in shapes.items():
        info = _solid_info(shape)
        sicher_id = _sicherer_dateiname(teil["id"])
        datei_id = _eindeutiger_dateistamm(
            sicher_id if len(shapes) == 1 else "%s_%s" % (sicher_id, _sicherer_dateiname(name)), belegt,
        )
        stl = out_dir / ("%s.stl" % datei_id)
        threemf = out_dir / ("%s.3mf" % datei_id)
        step = out_dir / ("%s.step" % datei_id)
        fcstd = out_dir / ("%s.FCStd" % datei_id)
        if not info["valid"] or info["solids"] != 1 or info["volume_mm3"] <= 1e-6:
            fehler.append(
                "%s besteht aus mehreren getrennten Körpern oder ist ungültig. Formen müssen sich berühren oder überlappen, auch in der Höhe." % datei_id
                if teil["rolle"] == "eigen"
                else "%s ist kein einzelner gültiger Körper." % datei_id
            )
            dateien.append({"id": datei_id, "name": name, "ok": False, "solid": info, "stl": str(stl), "fcstd": str(fcstd)})
            continue
        bauraum = _bauraum_fehler(info["bbox_mm"])
        soll_fehler = ""
        if haupt and teil["rolle"] in ("grundplatte", "box", "phase4", "eigen", "ersatzteil", "kabel", "gehaeuse"):
            soll_fehler = _passt_soll(info["bbox_mm"], soll)
        haupt = False
        if bauraum or soll_fehler:
            fehler.append(bauraum or soll_fehler)
            dateien.append({"id": datei_id, "name": name, "ok": False, "solid": info, "fehler": bauraum or soll_fehler})
            continue
        tess = _tess_toleranz(shape)
        export_stl(shape, stl, deflection=tess)
        punkte_3mf, dreiecke_3mf = shape.tessellate(tess)
        schreibe_3mf(threemf, [(name, [(v.x, v.y, v.z) for v in punkte_3mf], dreiecke_3mf)])
        export_step(shape, step)
        if teil["rolle"] in ("eigen", "ersatzteil", "kabel", "gehaeuse"):
            from sidecar.druckpruefung_geom import druckhinweise

            hinweise.extend("%s: %s" % (teil.get("name") or datei_id, h) for h in druckhinweise(shape))
            if teil["rolle"] == "eigen":
                from sidecar.eigenteil import flaechenbezug_hinweise, kleine_details_hinweise

                params = teil.get("params") or {}
                details = kleine_details_hinweise(params.get("Formen")) + flaechenbezug_hinweise(params)
                hinweise.extend("%s: %s" % (teil.get("name") or datei_id, h) for h in details)
        params = dict(teil["params"])
        formen_text = ""
        if teil["rolle"] == "eigen":
            # Das Tabellenblatt kennt nur Zahlen; die Formen stehen im Lesen-Text.
            params.pop("MeshStl", None)
            params.pop("AuswertungModus", None)
            formen_text = "\nFormen (mm, Draufsicht): " + json.dumps(params.pop("Formen", []), ensure_ascii=False)
            for schluessel, titel in (
                ("Seitenloecher", "Seitenlöcher"),
                ("KantenOps", "Kantenbearbeitungen"),
                ("Profil", "Drehprofil (Radius, Höhe)"),
                ("Dreh3d", "3D-Drehung des Teils"),
                ("FlaechenFeatures", "Flächen-Operationen"),
            ):
                eintrag = params.pop(schluessel, None)
                if eintrag:
                    formen_text += "\n%s: %s" % (titel, json.dumps(eintrag, ensure_ascii=False))
        if teil["rolle"] in ("ersatzteil", "kabel", "gehaeuse"):
            texte = {k: v for k, v in params.items() if not isinstance(v, (int, float))}
            for key in texte:
                params.pop(key)
            formen_text = "\n" + "\n".join("%s: %s" % (k, v) for k, v in texte.items())
        bemerkung = (
            "Hausraster 0.2-qs1, erzeugt von CAD Studio.\n"
            "Teil %s – %s.\n"
            "Masse im Tabellenblatt HIER_MASSE_AENDERN. Geometrie entsteht neu, "
            "wenn das Makro Hausraster_NeuBerechnen.FCMacro ausgeführt wird.\n"
            "Ursprungsplatten ohne QS1 nicht verwenden.\n"
            "Schubladenspiel und Verbinder-Spiel sind ungeprüfte Vorgaben."
            % (datei_id, teil.get("name") or name)
        ) + formen_text
        _speichern(App, fcstd, datei_id, params, {name: shape}, HAUSRASTER_SRC, bemerkung)
        mesh = _mesh_info(Mesh, stl, shape)
        reload = _neu_laden(App, fcstd)
        # Abweichung Netz gegen BRep: höchstens 0,8 mm und höchstens die halbe kleinste BRep-Abmessung (sonst prüft sie bei kleinen Teilen nichts)
        mesh_tol = min(0.8, 0.5 * min([m for m in info["bbox_mm"] if m > 0] or [0.8]))
        mesh_bbox_ok = all(abs(mesh["bbox_mm"][i] - info["bbox_mm"][i]) <= mesh_tol for i in range(3))
        ok = mesh.get("ok") and mesh_bbox_ok and reload.get("ok") and stl.stat().st_size > 200 and fcstd.stat().st_size > 200
        if not mesh_bbox_ok:
            fehler.append("%s: Mesh-Bounding-Box passt nicht zum Körper." % datei_id)
        if not mesh.get("ok"):
            fehler.append("%s: %s" % (datei_id, mesh.get("fehler") or "Mesh-Prüfung fehlgeschlagen"))
        if not reload.get("ok"):
            fehler.append("%s: %s" % (datei_id, reload.get("fehler")))
        platz = {"zentriert": bool(meta.get("zentriert")), "z_mm": 0.0}
        if teil.get("lage"):
            platz.update(teil["lage"])
        if teil["rolle"] == "besteck":
            seg = next((s for s in meta.get("segmente", []) if s["name"] == name), None)
            if seg and teil.get("lage"):
                platz = {
                    "zentriert": False,
                    "links_mm": teil["lage"]["links_mm"] + seg["x0"],
                    "vorne_mm": teil["lage"]["vorne_mm"] + seg["y0"],
                    "breite_mm": seg["breite"],
                    "tiefe_mm": seg["tiefe"],
                }
        dateien.append(
            {
                "id": datei_id,
                "name": name,
                "ok": ok,
                "stl": str(stl),
                "threemf": str(threemf),
                "step": str(step),
                "fcstd": str(fcstd),
                "bytes_stl": stl.stat().st_size,
                "bytes_fcstd": fcstd.stat().st_size,
                "solid": info,
                "mesh_freecad": mesh,
                "fcstd_erneut_geladen": reload,
                "platz": platz,
                "soll_mm": info["bbox_mm"],
            }
        )
    return {
        "id": teil["id"],
        "rolle": teil["rolle"],
        "name": teil.get("name"),
        "anzahl": teil.get("anzahl", 1),
        "anzahl_ist_vorschlag": bool(teil.get("anzahl_ist_vorschlag")),
        "ok": not fehler and all(d.get("ok") for d in dateien),
        "fehler": fehler,
        "hinweise": hinweise,
        "dateien": dateien,
    }


def baue_alles(payload: dict) -> dict:
    global _BAURAUM_MM
    bauraum_roh = payload.get("bauraum_mm")
    _BAURAUM_MM = [float(v) for v in bauraum_roh] if isinstance(bauraum_roh, (list, tuple)) and len(bauraum_roh) == 3 else [256.0, 256.0, 256.0]
    out_dir = Path(payload["out_dir"])
    out_dir.mkdir(parents=True, exist_ok=True)
    status = Path(payload["status_file"]) if payload.get("status_file") else None
    ergebnisse = []
    teile = payload["teile"]
    dateistaemme = {"projekt"}
    for index, teil in enumerate(teile, 1):
        if status:
            status.write_text(
                json.dumps(
                    {"status": "laeuft", "schritt": index, "gesamt": len(teile), "teil": teil.get("name") or teil["id"]},
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
        try:
            ergebnisse.append(baue_teil(teil, out_dir, dateistaemme))
        except Exception as exc:
            ergebnisse.append(
                {
                    "id": teil.get("id"),
                    "rolle": teil.get("rolle"),
                    "name": teil.get("name"),
                    "ok": False,
                    "fehler": [str(exc)],
                    "dateien": [],
                    "trace": traceback.format_exc(),
                }
            )
    ok = all(item.get("ok") for item in ergebnisse) and len(ergebnisse) == len(teile)
    gesamt_3mf_pfad = ""
    if ok and len(teile) > 1:
        try:
            from sidecar.cad_kernel.threemf import schreibe_3mf

            import FreeCAD as App
            import Mesh

            objekte_3mf = []
            for teil in teile:
                lage = teil.get("lage") or {}
                positioniert = teil["rolle"] == "eigen" and bool(lage) and not teil.get("global_lage")
                export_teil = {**teil, "global_lage": {"drehung": lage.get("drehung", 0)}} if positioniert else teil
                name = teil.get("name") or teil.get("id")
                hat_mitte = "mitte_x_mm" in lage and "mitte_y_mm" in lage
                if teil["rolle"] == "eigen" and isinstance((teil.get("params") or {}).get("MeshStl"), dict) and not _mesh_stl_hat_zusatz(teil["params"]):
                    m = _mesh_stl_aus_daten(teil["params"]["MeshStl"], export_teil.get("global_lage") or {}, App, Mesh)
                    if positioniert and hat_mitte:
                        bb = m.BoundBox
                        m.translate(float(lage["mitte_x_mm"]) - (bb.XMin + bb.XMax) / 2,
                                    float(lage["mitte_y_mm"]) - (bb.YMin + bb.YMax) / 2,
                                    float(lage.get("z_mm", 0)) - bb.ZMin)
                    punkte_3mf, dreiecke_3mf = m.Topology
                    objekte_3mf.append((name or "STL", [(v.x, v.y, v.z) for v in punkte_3mf], dreiecke_3mf))
                    continue
                shapes, _meta = _shapes_fuer(export_teil)
                for s_name, shape in shapes.items():
                    if hat_mitte and (positioniert or teil["rolle"] != "eigen"):
                        x, y, z = float(lage["mitte_x_mm"]), float(lage["mitte_y_mm"]), float(lage.get("z_mm", 0))
                        if positioniert:
                            bb = _genaue_bbox(shape)
                            x -= (bb.XMin + bb.XMax) / 2
                            y -= (bb.YMin + bb.YMax) / 2
                            z -= bb.ZMin
                        shape = shape.copy()
                        shape.translate(App.Vector(x, y, z))
                    punkte_3mf, dreiecke_3mf = shape.tessellate(_tess_toleranz(shape))
                    objekte_3mf.append((name or s_name, [(v.x, v.y, v.z) for v in punkte_3mf], dreiecke_3mf))
            if objekte_3mf:
                ziel_3mf = out_dir / "projekt.3mf"
                schreibe_3mf(ziel_3mf, objekte_3mf)
                gesamt_3mf_pfad = str(ziel_3mf)
        except Exception as exc:
            print("WARNUNG gesamt_3mf:", exc, flush=True)
            gesamt_3mf_pfad = ""
    return {"ok": ok, "teile": ergebnisse, "gesamt_3mf": gesamt_3mf_pfad}


def pruefe_dateien(payload: dict) -> dict:
    """Lädt FCStd erneut und prüft STL-Meshes. Für einen zweiten Prozess."""
    import FreeCAD as App
    import Mesh

    bericht = []
    ok = True
    for eintrag in payload.get("dateien") or []:
        fcstd = Path(eintrag["fcstd"])
        stl = Path(eintrag["stl"])
        item = {"id": eintrag.get("id"), "fcstd": str(fcstd), "stl": str(stl)}
        if not fcstd.is_file() or not stl.is_file() or fcstd.stat().st_size < 200 or stl.stat().st_size < 200:
            item["ok"] = False
            item["fehler"] = "Datei fehlt oder ist leer."
            ok = False
            bericht.append(item)
            continue
        try:
            geladen = _neu_laden(App, fcstd)
            mesh = _mesh_info(Mesh, stl)
            item["fcstd_erneut_geladen"] = geladen
            item["mesh_freecad"] = mesh
            item["ok"] = bool(geladen.get("ok") and mesh.get("ok"))
            if not item["ok"]:
                ok = False
                item["fehler"] = geladen.get("fehler") or mesh.get("fehler") or "Prüfung fehlgeschlagen"
        except Exception as exc:
            item["ok"] = False
            item["fehler"] = str(exc)
            ok = False
        bericht.append(item)
    return {"ok": ok, "dateien": bericht}


def vorschau_netze(anfrage: dict) -> dict:
    """Dreiecksnetze der Körper für die 3D-Ansicht (Koordinaten wie gezeichnet, z nach oben)."""
    from sidecar.druckpruefung_geom import druckhinweise

    toleranz = float(anfrage.get("toleranz") or 0.12)
    netze = []
    hinweise: list[str] = []
    for teil in anfrage.get("teile") or []:
        if teil.get("rolle") == "eigen" and isinstance((teil.get("params") or {}).get("MeshStl"), dict) and not _mesh_stl_hat_zusatz(teil["params"]):
            import FreeCAD as App
            import Mesh

            m = _mesh_stl_aus_daten(teil["params"]["MeshStl"], teil.get("global_lage") or {}, App, Mesh)
            punkte, dreiecke = m.Topology
            bb = m.BoundBox
            try:
                vol = round(float(m.Volume), 3)
            except Exception:
                vol = 0.0
            netze.append(
                {
                    "teil": teil.get("id"),
                    "name": teil.get("name") or teil.get("id"),
                    "punkte": [round(c, 6) for v in punkte for c in (v.x, v.y, v.z)],
                    "dreiecke": [i for d in dreiecke for i in d],
                    "bbox_mm": [round(bb.XMin, 6), round(bb.YMin, 6), round(bb.ZMin, 6), round(bb.XMax, 6), round(bb.YMax, 6), round(bb.ZMax, 6)],
                    "volumen_mm3": vol,
                }
            )
            continue
        shapes, meta = _shapes_fuer(teil)
        for name, shape in shapes.items():
            punkte, dreiecke = shape.tessellate(_tess_toleranz(shape, toleranz))
            bb = _genaue_bbox(shape)
            netz_eintrag = {
                "teil": teil.get("id"),
                "name": "%s%s" % (teil.get("name") or teil.get("id"), "" if len(shapes) == 1 else " (%s)" % name),
                "punkte": [round(c, 6) for v in punkte for c in (v.x, v.y, v.z)],
                "dreiecke": [i for d in dreiecke for i in d],
                "bbox_mm": [round(bb.XMin, 6), round(bb.YMin, 6), round(bb.ZMin, 6), round(bb.XMax, 6), round(bb.YMax, 6), round(bb.ZMax, 6)],
                "volumen_mm3": round(shape.Volume, 6),
            }
            netz_eintrag["versatz_z_mm"] = float(meta.get("versatz_z_mm") or 0.0)
            if meta.get("lage"):
                netz_eintrag["lage"] = meta["lage"]
            if meta.get("lokal_kanten"):
                netz_eintrag["kanten"] = meta["lokal_kanten"]
            netze.append(netz_eintrag)
            if teil.get("rolle") in ("eigen", "ersatzteil", "kabel", "gehaeuse"):
                hinweise.extend("%s: %s" % (teil.get("name") or teil.get("id"), h) for h in druckhinweise(shape))
        if teil.get("rolle") == "eigen":
            from sidecar.eigenteil import flaechenbezug_hinweise, kleine_details_hinweise

            params = teil.get("params") or {}
            details = kleine_details_hinweise(params.get("Formen")) + flaechenbezug_hinweise(params)
            hinweise.extend("%s: %s" % (teil.get("name") or teil.get("id"), h) for h in details)
    return {"netze": netze, "hinweise": hinweise}


def behandle(anfrage: dict) -> dict:
    cmd = anfrage.get("cmd")
    try:
        if cmd == "ping":
            import FreeCAD as App
            from hausraster_const import SYSTEM_VERSION

            version = ".".join(str(x) for x in list(App.Version())[:3])
            return _antwort(True, {"freecad": version, "hausraster": SYSTEM_VERSION})
        if cmd == "build_all":
            return _antwort(True, baue_alles(anfrage))
        if cmd == "vorschau":
            return _antwort(True, vorschau_netze(anfrage))
        if cmd == "verify_files":
            return _antwort(True, pruefe_dateien(anfrage))
        if cmd == "kabel_passung":
            from sidecar.kabel_geom import passung_geometrisch

            return _antwort(True, passung_geometrisch(anfrage.get("a") or {}, anfrage.get("b") or {}))
        if cmd == "gehaeuse_passung":
            from sidecar.gehaeuse_geom import passung as gehaeuse_passung

            return _antwort(True, gehaeuse_passung(anfrage.get("parameter") or {}))
        return _antwort(False, fehler="Unbekannter Befehl: %s" % cmd)
    except Exception as exc:
        return _antwort(False, fehler="%s\n%s" % (exc, traceback.format_exc()))


def serve():
    _src_auf_pfad()
    host = "127.0.0.1"
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind((host, 0))
    sock.listen(1)
    port = sock.getsockname()[1]
    portfile = os.environ.get("CADSTUDIO_PORTFILE")
    if portfile:
        Path(portfile).write_text(str(port), encoding="utf-8")
    print("CADSTUDIO_READY %d" % port, flush=True)
    conn, _addr = sock.accept()
    mit_datei = conn.makefile("rwb")
    try:
        while True:
            zeile = mit_datei.readline()
            if not zeile:
                break
            anfrage = json.loads(zeile.decode("utf-8"))
            if anfrage.get("cmd") == "shutdown":
                mit_datei.write(json.dumps(_antwort(True, {"bye": True})).encode("utf-8") + b"\n")
                mit_datei.flush()
                break
            antwort = behandle(anfrage)
            mit_datei.write(json.dumps(antwort, ensure_ascii=False).encode("utf-8") + b"\n")
            mit_datei.flush()
    finally:
        for handle in (mit_datei, conn, sock):
            try:
                handle.close()
            except Exception:
                pass


if __name__ == "__main__":
    serve()
