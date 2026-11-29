"""Persistente starre 3D-Rotationen. Rechtshändig, Weltachsen X, dann Y, dann Z.

Drehpunkte werden als explizite Modellkoordinaten gespeichert. Damit behalten
Mehrfachauswahlen denselben Drehpunkt und vorhandene Dateien bleiben unverändert.
"""
from __future__ import annotations
import math

IDENTITAET = (1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.)
MAX_ROTATIONEN = 100


def pruefe(rotationen) -> list[str]:
    if not isinstance(rotationen, list) or len(rotationen) > MAX_ROTATIONEN:
        return ["3D-Rotationen müssen eine Liste mit höchstens 100 Einträgen sein."]
    ids = set()
    for r in rotationen:
        if not isinstance(r, dict) or not isinstance(r.get("id"), str) or not r["id"] or r["id"] in ids:
            return ["Jede 3D-Rotation braucht eine eindeutige Kennung."]
        ids.add(r["id"])
        if r.get("drehpunkt") not in ("mitte", "kante", "ursprung"):
            return ["Unbekannter 3D-Drehpunkt."]
        for key in ("winkel", "punkt"):
            v = r.get(key)
            if not isinstance(v, (list, tuple)) or len(v) != 3 or any(isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) for x in v):
                return ["3D-Rotation: Winkel und Drehpunkt brauchen je drei endliche Zahlen."]
    return []


def produkt(a, b):
    return tuple(sum(a[row * 4 + k] * b[k * 4 + col] for k in range(4)) for row in range(4) for col in range(4))


def matrix(rotationen):
    fehler = pruefe(rotationen)
    if fehler:
        raise ValueError(" ".join(fehler))
    gesamt = IDENTITAET
    for r in rotationen:
        x, y, z = (math.radians(float(a) % 360) for a in r["winkel"])
        sx, cx, sy, cy, sz, cz = math.sin(x), math.cos(x), math.sin(y), math.cos(y), math.sin(z), math.cos(z)
        rx = (1, 0, 0, 0, 0, cx, -sx, 0, 0, sx, cx, 0, 0, 0, 0, 1)
        ry = (cy, 0, sy, 0, 0, 1, 0, 0, -sy, 0, cy, 0, 0, 0, 0, 1)
        rz = (cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
        rot = list(produkt(rz, produkt(ry, rx)))
        p = r["punkt"]
        for i in range(3):
            rot[i * 4 + 3] = p[i] - sum(rot[i * 4 + j] * p[j] for j in range(3))
        gesamt = produkt(rot, gesamt)
    return gesamt


def punkt(m, p):
    return tuple(sum(m[i * 4 + j] * p[j] for j in range(3)) + m[i * 4 + 3] for i in range(3))


def invers(m):
    out = list(IDENTITAET)
    for i in range(3):
        for j in range(3):
            out[i * 4 + j] = m[j * 4 + i]
        out[i * 4 + 3] = -sum(out[i * 4 + j] * m[j * 4 + 3] for j in range(3))
    return tuple(out)


def shape_drehen(shape, rotationen):
    if not rotationen:
        return shape
    import FreeCAD as App
    neu = shape.copy()
    neu.transformShape(App.Matrix(*matrix(rotationen)))
    return neu


def bbox_drehen(box, rotationen):
    m = matrix(rotationen)
    pts = [punkt(m, (x, y, z)) for x in (box[0], box[3]) for y in (box[1], box[4]) for z in (box[2], box[5])]
    return tuple(min(p[i] for p in pts) for i in range(3)) + tuple(max(p[i] for p in pts) for i in range(3))


def teil_bbox(teil):
    """Konservative Hülle für Lageplan/Kollisionen; der Export prüft zusätzlich das echte Netz."""
    from sidecar.eigenteil import form_bbox, form_hoehen, form_oberkante, profil_bbox
    boxes = []
    for f in teil.formen:
        if f.get("loch"):
            continue
        x0, y0, x1, y1 = form_bbox(f)
        z, h = form_hoehen(f, teil.hoehe_mm)
        box = (x0, y0, z, x1, y1, form_oberkante(f, teil.hoehe_mm))
        boxes.append(bbox_drehen(box, f.get("rotationen3d") or []))
    pb = profil_bbox(teil)
    if pb:
        boxes.append((pb[0], pb[1], min(p[1] for p in teil.profil), pb[2], pb[3], max(p[1] for p in teil.profil)))
    if not boxes:
        return None
    box = tuple(min(b[i] for b in boxes) for i in range(3)) + tuple(max(b[i] for b in boxes) for i in range(3, 6))
    return bbox_drehen(box, teil.rotationen3d)
