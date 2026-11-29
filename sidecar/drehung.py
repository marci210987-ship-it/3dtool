# -*- coding: utf-8 -*-
"""3D-Drehung von Formen und Teilen: Datenmodell, Prüfung und Rechenregeln ohne FreeCAD.

Koordinatensystem (wie überall in CAD Studio, Millimeter): x nach rechts, y nach hinten, z nach oben, rechtshändig.
Ein positiver Winkel dreht nach der Rechte-Hand-Regel: Daumen entlang der Achse, die Finger zeigen den Drehsinn
(um z also gegen den Uhrzeigersinn von oben gesehen, um x nach hinten oben: +y wird zu +z).

Gespeichert wird je Form (``form["dreh3d"]``) und je Teil (``Eigenteil.dreh3d``) ein Objekt::

    {"schritte": [Schritt, ...], "versatz": [dx, dy, dz]}

Die Schritte werden der Reihe nach auf die *festen globalen Achsen* angewendet (extrinsisch), danach folgt der globale Versatz:

* ``{"art": "euler", "x": ax, "y": ay, "z": az, "drehpunkt": "mitte" | "ursprung" | "punkt", "p": [px, py, pz]}``:
  erst um x, dann um y, dann um z, jeweils durch den Drehpunkt. Gesamt: R = Rz · Ry · Rx. ``mitte`` ist die Mitte der
  Umrissbox des Körpers vor jeder Drehung.
* ``{"art": "achse", "w": winkel, "p": [px, py, pz], "r": [rx, ry, rz]}``: Drehung um die Gerade durch p mit Richtung r
  (zum Beispiel eine Bauteilkante).

Absolute Werte: Ein Objekt mit genau einem ``euler``-Schritt. Das erneute Anwenden desselben Objekts ändert nichts.
Relative Drehung: ein weiterer Schritt wird angehängt; ein einmal angehängter Schritt wirkt immer genau einmal.

Dieses Modul rechnet nur zur Prüfung, für Hüllmaße und in Tests. Die Geometrie selbst dreht der FreeCAD-Worker
(``fc_worker._dreh3d_anwenden``) mit der gleichen Konvention.
"""

from __future__ import annotations

import math

MAX_SCHRITTE = 16
MAX_BETRAG = 1e6  # Grad bzw. Millimeter, nur als Schutz gegen Unsinn
ARTEN = ("euler", "achse")
DREHPUNKTE = ("mitte", "ursprung", "punkt")
EPS = 1e-9

Matrix = tuple  # 3 Zeilen mit je 3 Zahlen
Vek = tuple


def _zahl(wert, name: str) -> float:
    try:
        zahl = float(wert)
    except (TypeError, ValueError):
        raise ValueError("%s ist keine Zahl." % name)
    if not math.isfinite(zahl) or abs(zahl) > MAX_BETRAG:
        raise ValueError("%s ist keine zulässige Zahl." % name)
    return zahl


def _vektor(wert, name: str) -> Vek:
    if not isinstance(wert, (list, tuple)) or len(wert) != 3:
        raise ValueError("%s braucht drei Zahlen (x, y, z)." % name)
    return tuple(_zahl(v, name) for v in wert)


def schritte_von(d) -> list:
    if not isinstance(d, dict):
        return []
    s = d.get("schritte")
    return list(s) if isinstance(s, (list, tuple)) else []


def versatz_von(d) -> Vek:
    if not isinstance(d, dict):
        return (0.0, 0.0, 0.0)
    v = d.get("versatz")
    try:
        return _vektor(v, "Versatz") if v is not None else (0.0, 0.0, 0.0)
    except ValueError:
        return (0.0, 0.0, 0.0)


def hat_drehung(d) -> bool:
    """True, wenn das Objekt die Geometrie überhaupt verändert (ein Winkel oder der Versatz ist ungleich 0)."""
    if not isinstance(d, dict):
        return False
    try:
        for s in schritte_von(d):
            if s.get("art") == "achse":
                if abs(float(s.get("w") or 0.0)) > EPS:
                    return True
            elif any(abs(float(s.get(k) or 0.0)) > EPS for k in ("x", "y", "z")):
                return True
        return any(abs(v) > EPS for v in versatz_von(d))
    except (TypeError, ValueError, AttributeError):
        return True  # ungültig zählt als vorhanden, damit die Prüfung den Fehler meldet


def hat_schritte(d) -> bool:
    """True, wenn mindestens ein Winkel ungleich 0 ist (ohne Versatz)."""
    if not isinstance(d, dict):
        return False
    return hat_drehung({"schritte": schritte_von(d)})


def pruefen(d, marke: str, drehpunkt_mitte_erlaubt: bool = True) -> list[str]:
    """Deutsche Fehlertexte; leere Liste = in Ordnung. ``None`` oder ein leeres Objekt ist gültig."""
    if d in (None, {}):
        return []
    if not isinstance(d, dict):
        return ["%s: Die 3D-Drehung hat ein ungültiges Format." % marke]
    fehler: list[str] = []
    schritte = d.get("schritte")
    if schritte is None:
        schritte = []
    if not isinstance(schritte, list):
        return ["%s: Die Schritte der 3D-Drehung müssen eine Liste sein." % marke]
    if len(schritte) > MAX_SCHRITTE:
        return ["%s: Zu viele Drehschritte (höchstens %d)." % (marke, MAX_SCHRITTE)]
    for i, s in enumerate(schritte, 1):
        m = "%s, Drehschritt %d" % (marke, i)
        if not isinstance(s, dict):
            fehler.append("%s: ungültiges Format." % m)
            continue
        art = s.get("art")
        try:
            if art == "euler":
                for k in ("x", "y", "z"):
                    _zahl(s.get(k) or 0.0, "Winkel %s" % k.upper())
                dp = s.get("drehpunkt") or "mitte"
                if dp not in DREHPUNKTE:
                    fehler.append("%s: Unbekannter Drehpunkt „%s“." % (m, dp))
                elif dp == "punkt":
                    _vektor(s.get("p"), "Drehpunkt")
                elif dp == "mitte" and not drehpunkt_mitte_erlaubt:
                    fehler.append("%s: Dieser Körper kann nicht um seine Mitte gedreht werden; Koordinatenursprung, Punkt oder Kante wählen." % m)
            elif art == "achse":
                _zahl(s.get("w") or 0.0, "Winkel")
                _vektor(s.get("p"), "Punkt der Drehachse")
                r = _vektor(s.get("r"), "Richtung der Drehachse")
                if math.sqrt(sum(c * c for c in r)) < 1e-6:
                    fehler.append("%s: Die Drehachse hat keine Richtung (Kante mit Länge 0)." % m)
            else:
                fehler.append("%s: Unbekannte Art „%s“." % (m, art))
        except ValueError as exc:
            fehler.append("%s: %s" % (m, exc))
    if d.get("versatz") is not None:
        try:
            _vektor(d.get("versatz"), "Versatz")
        except ValueError as exc:
            fehler.append("%s: %s" % (marke, exc))
    return fehler


# ---------------------------------------------------------------- Rechnen

def matrix_mul(a: Matrix, b: Matrix) -> Matrix:
    return tuple(tuple(sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)) for i in range(3))


def matrix_vek(m: Matrix, v: Vek) -> Vek:
    return tuple(sum(m[i][k] * v[k] for k in range(3)) for i in range(3))


def drehung_x(grad: float) -> Matrix:
    c, s = math.cos(math.radians(grad)), math.sin(math.radians(grad))
    return ((1, 0, 0), (0, c, -s), (0, s, c))


def drehung_y(grad: float) -> Matrix:
    c, s = math.cos(math.radians(grad)), math.sin(math.radians(grad))
    return ((c, 0, s), (0, 1, 0), (-s, 0, c))


def drehung_z(grad: float) -> Matrix:
    c, s = math.cos(math.radians(grad)), math.sin(math.radians(grad))
    return ((c, -s, 0), (s, c, 0), (0, 0, 1))


def drehung_euler(x: float, y: float, z: float) -> Matrix:
    """R = Rz · Ry · Rx (erst x, dann y, dann z um die festen globalen Achsen)."""
    return matrix_mul(drehung_z(z), matrix_mul(drehung_y(y), drehung_x(x)))


def drehung_achse(r: Vek, grad: float) -> Matrix:
    """Rodrigues-Formel: Drehung um die Richtung r (muss nicht normiert sein)."""
    n = math.sqrt(sum(c * c for c in r))
    ux, uy, uz = (c / n for c in r)
    c, s = math.cos(math.radians(grad)), math.sin(math.radians(grad))
    k = 1 - c
    return (
        (c + ux * ux * k, ux * uy * k - uz * s, ux * uz * k + uy * s),
        (uy * ux * k + uz * s, c + uy * uy * k, uy * uz * k - ux * s),
        (uz * ux * k - uy * s, uz * uy * k + ux * s, c + uz * uz * k),
    )


def _um_punkt(rot: Matrix, p: Vek) -> tuple[Matrix, Vek]:
    """Drehung rot um den Punkt p als (Matrix, Verschiebung): q' = rot·q + t mit t = p − rot·p."""
    rp = matrix_vek(rot, p)
    return rot, tuple(p[i] - rp[i] for i in range(3))


def transformation(d, mitte: Vek = (0.0, 0.0, 0.0)) -> tuple[Matrix, Vek]:
    """Gesamte Transformation (Matrix R, Verschiebung t): q' = R·q + t. ``mitte`` gilt für Drehpunkt „mitte“."""
    R: Matrix = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
    t: Vek = (0.0, 0.0, 0.0)
    for s in schritte_von(d):
        if s.get("art") == "achse":
            rot, ts = _um_punkt(drehung_achse(_vektor(s.get("r"), "r"), _zahl(s.get("w") or 0.0, "w")), _vektor(s.get("p"), "p"))
        else:
            dp = s.get("drehpunkt") or "mitte"
            p = mitte if dp == "mitte" else ((0.0, 0.0, 0.0) if dp == "ursprung" else _vektor(s.get("p"), "p"))
            # Reihenfolge x, dann y, dann z: jeweils um denselben Punkt
            rot, ts = _um_punkt(drehung_euler(_zahl(s.get("x") or 0.0, "x"), _zahl(s.get("y") or 0.0, "y"), _zahl(s.get("z") or 0.0, "z")), p)
        R_neu = matrix_mul(rot, R)
        mt = matrix_vek(rot, t)
        t = tuple(mt[i] + ts[i] for i in range(3))
        R = R_neu
    v = versatz_von(d)
    return R, tuple(t[i] + v[i] for i in range(3))


def punkt_drehen(d, p: Vek, mitte: Vek = (0.0, 0.0, 0.0)) -> Vek:
    R, t = transformation(d, mitte)
    q = matrix_vek(R, tuple(p))
    return tuple(q[i] + t[i] for i in range(3))


def box_mitte(box: tuple) -> Vek:
    return ((box[0] + box[3]) / 2.0, (box[1] + box[4]) / 2.0, (box[2] + box[5]) / 2.0)


def ecken(box: tuple) -> list[Vek]:
    return [(x, y, z) for x in (box[0], box[3]) for y in (box[1], box[4]) for z in (box[2], box[5])]


def huelle_gedreht(d, punkte: list, mitte: Vek, scheiben: list | None = None, kugeln: list | None = None) -> tuple:
    """Achsenparallele Box (x0, y0, z0, x1, y1, z1) der gedrehten Punktwolke.

    ``scheiben``: Kreisscheiben (Mittelpunkt, Radius), deren Normale die z-Achse ist; sie werden exakt berücksichtigt
    (Ausdehnung r·√(1−nₐ²) je Achse a). ``kugeln``: (Mittelpunkt, Radius); sie dehnen sich in jeder Achse um r aus.
    """
    R, t = transformation(d, mitte)
    lo = [math.inf] * 3
    hi = [-math.inf] * 3
    for p in punkte:
        q = matrix_vek(R, tuple(p))
        for i in range(3):
            w = q[i] + t[i]
            lo[i], hi[i] = min(lo[i], w), max(hi[i], w)
    for c, r in scheiben or []:
        q = matrix_vek(R, tuple(c))
        n = (R[0][2], R[1][2], R[2][2])  # Bild der z-Achse
        for i in range(3):
            w = q[i] + t[i]
            ausdehnung = r * math.sqrt(max(0.0, 1.0 - n[i] * n[i]))
            lo[i], hi[i] = min(lo[i], w - ausdehnung), max(hi[i], w + ausdehnung)
    for c, r in kugeln or []:
        q = matrix_vek(R, tuple(c))
        for i in range(3):
            w = q[i] + t[i]
            lo[i], hi[i] = min(lo[i], w - r), max(hi[i], w + r)
    return (lo[0], lo[1], lo[2], hi[0], hi[1], hi[2])


def gerundet(box: tuple, stellen: int = 6) -> tuple:
    return tuple(round(v + 0.0, stellen) for v in box)


def versetzt(d, dx: float, dy: float, dz: float = 0.0) -> dict | None:
    """Das Objekt starr um (dx, dy, dz) verschieben: Drehpunkte und Achsen wandern mit (Versatz bleibt)."""
    if not isinstance(d, dict):
        return d
    neu = {"schritte": []}
    for s in schritte_von(d):
        s = dict(s)
        if s.get("art") == "achse" or s.get("drehpunkt") == "punkt":
            p = s.get("p") or [0, 0, 0]
            s["p"] = [p[0] + dx, p[1] + dy, p[2] + dz]
        elif s.get("drehpunkt") == "ursprung":
            # ein fester Punkt im Raum bleibt fest; der Körper wandert aber mit seiner Form, deshalb wird er zum Punkt
            s["drehpunkt"] = "punkt"
            s["p"] = [dx, dy, dz]
        neu["schritte"].append(s)
    if d.get("versatz") is not None:
        neu["versatz"] = list(d["versatz"])
    return neu
