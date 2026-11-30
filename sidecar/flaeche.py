# -*- coding: utf-8 -*-
"""Flächenbezogene Konstruktion: Ebene, Kontur und Prüfung ohne FreeCAD.

Ein Flächen-Feature liegt im Modellraum des Teils, also vor der 3D-Drehung des
ganzen Teils und vor der Platzierung (x/y/z, Drehung um z). Die Fläche trägt
Ursprung, nach außen zeigende Normale und die Achsen u, v (rechtshändig,
u × v = Normale). Die Kontur ist in Millimetern in dieser Ebene.

Hinzufügen extrudiert entlang der Normalen aus dem Körper heraus, Ausschneiden
entgegen der Normalen in den Körper hinein. „umkehren“ dreht diese Richtung um.
Tiefe 0 beim Ausschneiden bedeutet durchgehend.
"""

from __future__ import annotations

import math

from sidecar import drehung as dreh
from sidecar.eigenteil import MIN_MASS_MM, mm_text, polygon_selbstschnitt

V3 = tuple
MAX_FEATURES = 40
WINKEL_TOL = 1e-3
LAENGEN_TOL = 1e-3


def _v(wert, name: str) -> V3:
    if not isinstance(wert, (list, tuple)) or len(wert) != 3:
        raise ValueError("%s braucht drei Zahlen." % name)
    aus = []
    for komponente in wert:
        try:
            zahl = float(komponente)
        except (TypeError, ValueError):
            raise ValueError("%s ist keine Zahl." % name)
        if not math.isfinite(zahl):
            raise ValueError("%s ist keine endliche Zahl." % name)
        aus.append(zahl)
    return (aus[0], aus[1], aus[2])


def laenge(v: V3) -> float:
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def normiert(v: V3, name: str = "Richtung") -> V3:
    lang = laenge(v)
    if lang < 1e-9:
        raise ValueError("%s hat keine Richtung." % name)
    return (v[0] / lang, v[1] / lang, v[2] / lang)


def kreuz(a: V3, b: V3) -> V3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def punkt(a: V3, b: V3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def add(a: V3, b: V3) -> V3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def sub(a: V3, b: V3) -> V3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def mal(v: V3, s: float) -> V3:
    return (v[0] * s, v[1] * s, v[2] * s)


def basis_aus_normal(normal: V3, bezug: V3 | None = None) -> tuple[V3, V3, V3]:
    """Rechtshändige Achsen: u liegt möglichst waagerecht, v = n × u, u × v = n."""
    n = normiert(normal, "Normale")
    hilf = bezug if bezug is not None else ((1.0, 0.0, 0.0) if abs(n[2]) > 0.99 else (0.0, 0.0, 1.0))
    u = kreuz(hilf, n)
    if laenge(u) < 1e-6:
        hilf = (0.0, 1.0, 0.0)
        u = kreuz(hilf, n)
    u = normiert(u, "u-Achse")
    v = normiert(kreuz(n, u), "v-Achse")
    return u, v, n


def punkt_von_uv(ebene: dict, u_mm: float, v_mm: float) -> V3:
    o = _v(ebene["ursprung"], "Ursprung")
    u = _v(ebene["u"], "u-Achse")
    v = _v(ebene["v"], "v-Achse")
    return add(o, add(mal(u, float(u_mm)), mal(v, float(v_mm))))


def uv_von_punkt(ebene: dict, p: V3) -> tuple[float, float]:
    o = _v(ebene["ursprung"], "Ursprung")
    d = sub(p, o)
    return (punkt(d, _v(ebene["u"], "u-Achse")), punkt(d, _v(ebene["v"], "v-Achse")))


def richtung_feature(feature: dict) -> V3:
    """Extrusionsrichtung (Einheitsvektor) aus der Fläche heraus oder in den Körper hinein."""
    n = normiert(_v(feature["ebene"]["normal"], "Normale"), "Normale")
    nach_aussen = (feature.get("operation") == "hinzufuegen") != bool(feature.get("umkehren"))
    return n if nach_aussen else mal(n, -1.0)


def _matrix_transponiert_mal(R, v: V3) -> V3:
    return (
        R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2],
        R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2],
        R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2],
    )


def invers_punkt(dreh3d, p: V3, mitte: V3) -> V3:
    """Umkehr von q' = R·q + t. Ohne Drehung bleibt der Punkt unverändert."""
    if not dreh.hat_drehung(dreh3d):
        return (float(p[0]), float(p[1]), float(p[2]))
    R, t = dreh.transformation(dreh3d, mitte)
    return _matrix_transponiert_mal(R, sub(tuple(p), t))


def invers_richtung(dreh3d, v: V3, mitte: V3) -> V3:
    if not dreh.hat_drehung(dreh3d):
        return normiert(v, "Richtung")
    R, _t = dreh.transformation(dreh3d, mitte)
    return normiert(_matrix_transponiert_mal(R, v), "Richtung")


def ebene_pruefen(ebene, marke: str) -> list[str]:
    if not isinstance(ebene, dict):
        return ["%s: Die Fläche hat kein Koordinatensystem." % marke]
    fehler = []
    try:
        o = _v(ebene.get("ursprung"), "Ursprung")
        u = normiert(_v(ebene.get("u"), "u-Achse"), "u-Achse")
        v = normiert(_v(ebene.get("v"), "v-Achse"), "v-Achse")
        n = normiert(_v(ebene.get("normal"), "Normale"), "Normale")
    except ValueError as exc:
        return ["%s: %s" % (marke, exc)]
    if any(abs(c) > 1e5 for c in o):
        fehler.append("%s: Der Flächenursprung liegt außerhalb des zulässigen Bereichs." % marke)
    if abs(punkt(u, v)) > WINKEL_TOL or abs(punkt(u, n)) > WINKEL_TOL or abs(punkt(v, n)) > WINKEL_TOL:
        fehler.append("%s: Die Flächenachsen stehen nicht senkrecht aufeinander." % marke)
    kreuz_uv = kreuz(u, v)
    if laenge(sub(kreuz_uv, n)) > 0.02:
        fehler.append("%s: Die Flächenachsen bilden kein rechtshändiges System (u × v muss die Normale sein)." % marke)
    return fehler


def _kontur_masse(kontur: dict) -> tuple[str, float]:
    """Kurzbeschreibung und kleinste Kantenlänge bzw. Durchmesser."""
    typ = kontur.get("typ")
    if typ == "kreis":
        r = float(kontur.get("r"))
        return "kreis", 2.0 * r
    if typ == "rechteck":
        return "rechteck", min(float(kontur.get("b")), float(kontur.get("t")))
    punkte = kontur.get("punkte") or []
    kleinste = math.inf
    for i, p in enumerate(punkte):
        q = punkte[(i + 1) % len(punkte)]
        kleinste = min(kleinste, math.hypot(float(q[0]) - float(p[0]), float(q[1]) - float(p[1])))
    return "polygon", kleinste


def kontur_pruefen(kontur, marke: str) -> list[str]:
    if not isinstance(kontur, dict):
        return ["%s: Die Kontur fehlt." % marke]
    typ = kontur.get("typ")
    fehler = []
    try:
        if typ == "kreis":
            _v_uv(kontur.get("x"), kontur.get("y"))
            r = float(kontur.get("r"))
            if not math.isfinite(r) or r * 2 < MIN_MASS_MM:
                fehler.append("%s: Der Kreisdurchmesser muss mindestens %s mm sein." % (marke, mm_text(MIN_MASS_MM)))
        elif typ == "rechteck":
            _v_uv(kontur.get("x"), kontur.get("y"))
            b = float(kontur.get("b"))
            t = float(kontur.get("t"))
            if not math.isfinite(b) or not math.isfinite(t) or b < MIN_MASS_MM or t < MIN_MASS_MM:
                fehler.append("%s: Rechteckbreite und -höhe müssen mindestens %s mm sein." % (marke, mm_text(MIN_MASS_MM)))
        elif typ == "polygon":
            roh = kontur.get("punkte")
            if not isinstance(roh, list) or len(roh) < 3:
                return ["%s: Ein Vieleck braucht mindestens drei Punkte. Die Kontur ist noch nicht geschlossen." % marke]
            punkte = []
            for i, p in enumerate(roh, 1):
                if not isinstance(p, (list, tuple)) or len(p) != 2:
                    return ["%s: Punkt %d der Kontur ist ungültig." % (marke, i)]
                punkte.append((float(p[0]), float(p[1])))
            if any(not math.isfinite(c) for paar in punkte for c in paar):
                return ["%s: Ein Konturpunkt ist keine endliche Zahl." % marke]
            if polygon_selbstschnitt(punkte):
                fehler.append("%s: Die Kontur schneidet sich selbst." % marke)
            _art, kleinste = _kontur_masse(kontur)
            if kleinste < MIN_MASS_MM:
                fehler.append("%s: Eine Kante der Kontur ist kürzer als %s mm." % (marke, mm_text(MIN_MASS_MM)))
        else:
            fehler.append("%s: Unbekannte Kontur „%s“. Erlaubt sind Rechteck, Kreis und geschlossenes Vieleck." % (marke, typ))
    except (TypeError, ValueError):
        fehler.append("%s: Die Maße der Kontur sind keine Zahlen." % marke)
    return fehler


def _v_uv(x, y) -> None:
    for name, wert in (("Position", x), ("Position", y)):
        zahl = float(wert)
        if not math.isfinite(zahl):
            raise ValueError(name)


def feature_pruefen(feature, marke: str) -> list[str]:
    if not isinstance(feature, dict):
        return ["%s: ungültiges Format." % marke]
    if feature.get("aktiv") is False:
        return []
    op = feature.get("operation")
    fehler = []
    if op not in ("hinzufuegen", "ausschneiden"):
        fehler.append("%s: Unbekannte Operation „%s“. Erlaubt sind Hinzufügen und Ausschneiden." % (marke, op))
    try:
        tiefe = float(feature.get("tiefe_mm") if feature.get("tiefe_mm") is not None else 0)
    except (TypeError, ValueError):
        fehler.append("%s: Tiefe bzw. Höhe ist keine Zahl." % marke)
        tiefe = 0.0
    if not math.isfinite(tiefe) or tiefe < 0:
        fehler.append("%s: Tiefe bzw. Höhe darf nicht negativ sein." % marke)
    elif op == "hinzufuegen" and tiefe < MIN_MASS_MM:
        fehler.append("%s: Die Höhe muss mindestens %s mm sein." % (marke, mm_text(MIN_MASS_MM)))
    elif op == "ausschneiden" and 0 < tiefe < MIN_MASS_MM:
        fehler.append("%s: Die Tiefe muss 0 (durchgehend) oder mindestens %s mm sein." % (marke, mm_text(MIN_MASS_MM)))
    fehler.extend(ebene_pruefen(feature.get("ebene"), marke))
    fehler.extend(kontur_pruefen(feature.get("kontur"), marke))
    return fehler


def features_pruefen(features, name: str) -> list[str]:
    if not features:
        return []
    if not isinstance(features, list):
        return ["%s: Die Flächen-Operationen haben ein ungültiges Format." % name]
    if len(features) > MAX_FEATURES:
        return ["%s: Zu viele Flächen-Operationen (höchstens %d)." % (name, MAX_FEATURES)]
    fehler = []
    for i, feature in enumerate(features, 1):
        fehler.extend(feature_pruefen(feature, "%s, Fläche %d" % (name, i)))
    return fehler
