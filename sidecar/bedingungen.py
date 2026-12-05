"""Gerichtete Skizzenbedingungen für Rechtecke, Kreise, Ellipsen, Kegel und Kugeln, ohne FreeCAD."""
from copy import deepcopy
from math import cos, hypot, isfinite, radians, sin

MIN_MASS_MM = 0.05  # geometrische Mindestgröße, wie sidecar/eigenteil.py (hier ohne Import, um Zyklen zu vermeiden)


class KopplungsKonflikt(ValueError):
    """Eine Maßkopplung würde ein Maß unter die geometrische Mindestgröße bringen (B4-04)."""


def _kopplungsmass(wert, name):
    """Maß aus einer Kopplung. Unter der Mindestgröße wird die Bedingung abgelehnt statt das Maß still anzuheben (B4-04)."""
    fein = round(wert, 9)
    if not isfinite(fein) or fein < MIN_MASS_MM:
        text = ("%.6f" % fein).rstrip("0").rstrip(".").replace(".", ",") if isfinite(fein) else "keinen gültigen Wert"
        raise KopplungsKonflikt(
            "Die Kopplung ergibt für die %s %s mm, mindestens %s mm sind nötig. Bitte den Versatz ändern."
            % (name, text, ("%g" % MIN_MASS_MM).replace(".", ","))
        )
    return fein


def anwenden(formen, regeln):
    if not regeln:
        return formen
    formen = deepcopy(formen)
    ids = {}
    for f in formen:
        if f.get("fid"):
            if f["fid"] in ids:
                raise ValueError("Formkennungen sind doppelt vorhanden.")
            ids[f["fid"]] = f
    belegt = set()
    for r in regeln:
        if r.get("art") not in ("mittig", "abstand", "randabstand", "gleich", "parallel", "breite_gleich", "tiefe_gleich", "verteilt_x", "verteilt_y"):
            raise ValueError("Unbekannte Skizzenbedingung.")
        if r.get("quelle") not in ids or r.get("ziel") not in ids:
            raise ValueError("Bezugsform fehlt.")
        if r["quelle"] == r["ziel"]:
            raise ValueError("Eine Form kann nicht ihr eigener Bezug sein.")
        prop = "lage" if r["art"] in ("mittig", "abstand", "randabstand", "verteilt_x", "verteilt_y") else r["art"]
        key = (r["ziel"], prop)
        if key in belegt:
            raise ValueError("Mehrere Bedingungen für dieselbe Eigenschaft.")
        belegt.add(key)
    fertig, besucht = set(), set()

    zentriert = ("kreis", "ellipse", "kegel", "kugel")
    fehler_typ = "Bedingungen unterstützen Rechtecke, Kreise, Ellipsen, Kegel und Kugeln."

    def mitte(f):
        if f["typ"] in zentriert:
            return float(f["x"]), float(f["y"])
        if f["typ"] == "rechteck":
            return float(f["x"]) + float(f["b"]) / 2, float(f["y"]) + float(f["t"]) / 2
        raise ValueError(fehler_typ)

    def box(f):
        if f["typ"] in ("kreis", "kugel"):
            x, y, r = float(f["x"]), float(f["y"]), float(f["r"])
            return x - r, y - r, x + r, y + r
        if f["typ"] == "kegel":
            x, y = float(f["x"]), float(f["y"])
            rm = max(float(f["r"]), float(f.get("r2") or 0.0))
            return x - rm, y - rm, x + rm, y + rm
        if f["typ"] == "ellipse":
            x, y, rx, ry = float(f["x"]), float(f["y"]), float(f["rx"]), float(f["ry"])
            w = radians(float(f.get("winkel") or 0.0))
            hx = hypot(rx * cos(w), ry * sin(w))
            hy = hypot(rx * sin(w), ry * cos(w))
            return x - hx, y - hy, x + hx, y + hy
        if f["typ"] == "rechteck":
            x, y, b, t = float(f["x"]), float(f["y"]), float(f["b"]), float(f["t"])
            return x, y, x + b, y + t
        raise ValueError(fehler_typ)

    def loese(fid):
        if fid in fertig:
            return
        if fid in besucht:
            raise ValueError("Kreisbezug in Skizzenbedingungen.")
        besucht.add(fid)
        z = ids[fid]
        for r in sorted((r for r in regeln if r["ziel"] == fid), key=lambda r: r["art"] in ("mittig", "abstand", "randabstand", "verteilt_x", "verteilt_y")):
            loese(r["quelle"])
            q = ids[r["quelle"]]
            mitte(q), mitte(z)
            if r["art"] == "gleich":
                if q["typ"] != z["typ"]:
                    raise ValueError("Gleiche Größe benötigt gleiche Formtypen.")
                if z["typ"] == "kreis":
                    z["r"] = q["r"]
                else:
                    z["b"], z["t"] = q["b"], q["t"]
                    if z.get("radius"):
                        z["radius"] = min(z["radius"], z["b"] / 2, z["t"] / 2)
            elif r["art"] == "breite_gleich":
                if q["typ"] != "rechteck" or z["typ"] != "rechteck":
                    raise ValueError("Breite koppeln benötigt zwei Rechtecke.")
                z["b"] = _kopplungsmass(float(q["b"]) + float(r.get("dx") or 0.0), "Breite")
                if z.get("radius"):
                    z["radius"] = min(z["radius"], z["b"] / 2, z["t"] / 2)
            elif r["art"] == "tiefe_gleich":
                if q["typ"] != "rechteck" or z["typ"] != "rechteck":
                    raise ValueError("Tiefe koppeln benötigt zwei Rechtecke.")
                z["t"] = _kopplungsmass(float(q["t"]) + float(r.get("dy") or 0.0), "Tiefe")
                if z.get("radius"):
                    z["radius"] = min(z["radius"], z["b"] / 2, z["t"] / 2)
            elif r["art"] in ("verteilt_x", "verteilt_y"):
                qx0, qy0, qx1, qy1 = box(q)
                anzahl = max(1, round(float(r.get("anzahl") or 1)))
                idx = max(1, min(anzahl, round(float(r.get("index") or 1))))
                if r["art"] == "verteilt_x":
                    rand = float(r.get("abstand_x") or 0.0)
                    zb = float(z["b"]) if z["typ"] == "rechteck" else 0.0
                    innen = (qx1 - qx0) - 2.0 * rand
                    fach = (innen - anzahl * zb) / (anzahl + 1.0)
                    z["x"] = round(qx0 + rand + idx * fach + (idx - 1) * zb + (zb / 2.0 if z["typ"] in zentriert else 0.0), 3)
                else:
                    rand = float(r.get("abstand_y") or 0.0)
                    zt = float(z["t"]) if z["typ"] == "rechteck" else 0.0
                    innen = (qy1 - qy0) - 2.0 * rand
                    fach = (innen - anzahl * zt) / (anzahl + 1.0)
                    z["y"] = round(qy0 + rand + idx * fach + (idx - 1) * zt + (zt / 2.0 if z["typ"] in zentriert else 0.0), 3)
            elif r["art"] == "parallel":
                if q["typ"] != "rechteck" or z["typ"] != "rechteck":
                    raise ValueError("Parallel benötigt zwei Rechtecke.")
                z["winkel"] = q.get("winkel") or 0
            elif r["art"] == "randabstand":
                qx0, qy0, qx1, qy1 = box(q)
                sx = r.get("seite_x") or "frei"
                sy = r.get("seite_y") or "frei"
                ax = float(r.get("abstand_x") or 0)
                ay = float(r.get("abstand_y") or 0)
                if not isfinite(ax) or not isfinite(ay):
                    raise ValueError("Abstände müssen endliche Zahlen sein.")
                if sx == "links":
                    z["x"] = qx0 + ax
                elif sx == "rechts":
                    z["x"] = qx1 - ax - (float(z["b"]) if z["typ"] == "rechteck" else 0.0)
                elif sx == "mitte":
                    z["x"] = (qx0 + qx1) / 2.0 - (float(z["b"]) / 2.0 if z["typ"] == "rechteck" else 0.0)
                if sy == "unten":
                    z["y"] = qy0 + ay
                elif sy == "oben":
                    z["y"] = qy1 - ay - (float(z["t"]) if z["typ"] == "rechteck" else 0.0)
                elif sy == "mitte":
                    z["y"] = (qy0 + qy1) / 2.0 - (float(z["t"]) / 2.0 if z["typ"] == "rechteck" else 0.0)
            else:
                dx, dy = (float(r.get("dx", 0)), float(r.get("dy", 0))) if r["art"] == "abstand" else (0, 0)
                if not isfinite(dx) or not isfinite(dy):
                    raise ValueError("Abstände müssen endliche Zahlen sein.")
                x, y = mitte(q)
                z["x"] = x + dx - (float(z["b"]) / 2 if z["typ"] == "rechteck" else 0)
                z["y"] = y + dy - (float(z["t"]) / 2 if z["typ"] == "rechteck" else 0)
        besucht.remove(fid)
        fertig.add(fid)

    for fid in ids:
        loese(fid)
    return formen
