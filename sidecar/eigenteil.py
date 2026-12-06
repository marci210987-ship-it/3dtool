# -*- coding: utf-8 -*-
"""Eigene Teile: einfache 2D-Formen, die zu einem Körper extrudiert werden.

Ein Eigenteil besteht aus Formen in Millimetern (Draufsicht, Ursprung links
vorne). Normale Formen fügen Material hinzu, Formen mit ``loch`` schneiden es
wieder weg. Der Körper wird in FreeCAD erzeugt (siehe fc_worker, Rolle
``eigen``). Dieses Modul enthält nur reine Datenlogik ohne FreeCAD.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, asdict

from sidecar.paths import HAUSRASTER_SRC  # noqa: F401  (stellt sys.path sicher)
from sidecar import drehung as dreh

# Geometrische Untergrenze für Maße (mm): FreeCAD/OpenCascade verarbeitet Details bis mindestens 0,01 mm
# zuverlässig (gültiger Körper, geschlossenes Netz, richtiges Volumen; geprüft in QA 0.9.4). 0,05 mm
# lässt Sicherheitsabstand. Das ist KEINE Druckgrenze, siehe DRUCK_MIN_MM.
MIN_MASS_MM = 0.05
# Empfehlung für den 3D-Druck: kleiner als der Düsendurchmesser lässt sich meist nicht sauber drucken.
# Nur ein Hinweis, kein Fehler (siehe kleine_details_hinweise).
DRUCK_MIN_MM = 0.4

# Kompatibilität bestehender Projekte (B3-03): Die Regel „Kegeldurchmesser 0 oder mindestens 0,05 mm“ gilt für NEUE Eingaben.
# Ein aus einer Projektdatei geladener Kegel (`Eigenteil.from_dict`) mit einem Durchmesser zwischen MIN_BESTAND_MM und
# MIN_MASS_MM wurde in früheren Betaversionen akzeptiert und exportiert. Er wird mit `bestand_mass: true` markiert, behält seine
# Geometrie und bleibt exportierbar. Unter MIN_BESTAND_MM (0,01 mm, in der Pipeline nachgewiesen verlässlich) bleibt er ungültig.
MIN_BESTAND_MM = 0.01


# Kleinste Fläche eines Vielecks (mm²): entartete (gerade) Vielecke, nicht kleine gültige Formen
MIN_FLAECHE_MM2 = (MIN_MASS_MM / 2.0) ** 2


def mm_text(wert) -> str:
    """Maß in deutscher Schreibweise ohne Rundung auf eine Stelle: 0,05 / 12,5 / 40."""
    try:
        text = ("%.4f" % float(wert)).rstrip("0").rstrip(".")
    except (TypeError, ValueError):
        return str(wert)
    return (text or "0").replace(".", ",")
MAX_FORMEN = 200
TYPEN = ("rechteck", "kreis", "kugel", "kegel", "ellipse", "polygon", "text")
SENK_ARTEN = ("keine", "senkung", "gegenbohrung", "sechskant")
SEITEN = ("vorne", "hinten", "links", "rechts")


@dataclass
class Eigenteil:
    id: str
    name: str = "Eigenes Teil"
    hoehe_mm: float = 10.0
    boden_mm: float = 0.0  # Löcher schneiden erst ab dieser Höhe; 0 = durchgehend
    anzahl: int = 1
    formen: list = field(default_factory=list)
    notiz: str = ""
    # Lage in der Schublade oder im gemeinsamen 3D-Raum (Millimeter).
    platziert: bool = False
    x_mm: float = 0.0
    y_mm: float = 0.0
    z_mm: float = 0.0
    drehung: float = 0.0  # Drehwinkel um Z in Grad
    sichtbar: bool = True
    gruppe_id: str = ""
    # Kanten: obere Außenkante als Fase oder Rundung, untere Außenkante als Fase (gegen Elefantenfuß)
    kante_oben_art: str = "keine"  # keine | fase | rund
    kante_oben_mm: float = 0.0
    kante_unten_mm: float = 0.0
    # Bohrungen und Schlitze von der Seite (Wand vorne/hinten/links/rechts)
    seitenloecher: list = field(default_factory=list)
    # Drehprofil: Punkte (Radius, Höhe), wird um die senkrechte Achse bei (dreh_x_mm, dreh_y_mm) gedreht
    profil: list = field(default_factory=list)
    dreh_x_mm: float = 0.0
    dreh_y_mm: float = 0.0
    mesh_stl: dict | None = None

    bedingungen: list = field(default_factory=list)
    skizzen: list = field(default_factory=list)
    kanten_ops: list = field(default_factory=list)
    auswertung_modus: str = ""
    # 3D-Drehung des ganzen Teils (nach allen Formen, Löchern, Seitenlöchern und Flächen-Features)
    dreh3d: dict | None = None
    # Skizzen auf ebenen Körperflächen (Hinzufügen / Ausschneiden), im Modellraum vor der Teildrehung
    flaechen_features: list = field(default_factory=list)

    @staticmethod
    def from_dict(data: dict) -> "Eigenteil":
        known = {f.name for f in Eigenteil.__dataclass_fields__.values()}  # type: ignore
        raw = {k: v for k, v in data.items() if k in known}
        from sidecar.bedingungen import KopplungsKonflikt, anwenden
        try:
            raw["formen"] = anwenden(raw.get("formen") or [], raw.get("bedingungen") or [])
        except KopplungsKonflikt:
            # Gespeicherte Bedingung widerspricht der Mindestgröße: Das Bauteil bleibt wie gespeichert ladbar und korrigierbar,
            # `eigenteil_pruefen` meldet den Konflikt und sperrt den Export (B4-04).
            raw["formen"] = list(raw.get("formen") or [])
        raw["formen"] = [dict(f) if isinstance(f, dict) else f for f in raw["formen"]]
        _bestand_markieren(raw["formen"])
        return Eigenteil(**raw)

    def to_dict(self) -> dict:
        return asdict(self)


def _bestand_markieren(formen) -> None:
    """Markiert geladene Kegel mit einem Durchmesser unter der Mindestgröße für neue Eingaben als Bestandsmaß (B3-03)."""
    for form in formen or []:
        if not isinstance(form, dict) or form.get("typ") != "kegel" or form.get("bestand_mass"):
            continue
        try:
            durchmesser = [2.0 * float(form.get("r") or 0.0), 2.0 * float(form.get("r2") or 0.0)]
        except (TypeError, ValueError):
            continue
        if any(0 < d < MIN_MASS_MM for d in durchmesser) and all(d == 0 or d >= MIN_BESTAND_MM - 1e-12 for d in durchmesser):
            form["bestand_mass"] = True


KANTEN_ARTEN = {"keine": 0, "fase": 1, "rund": 2}


def eigen_params(teil: "Eigenteil") -> dict:
    """Zahlenparameter für den FreeCAD-Worker (das Tabellenblatt kennt nur Zahlen)."""
    params = {
        "Hoehe": float(teil.hoehe_mm),
        "Boden": float(teil.boden_mm),
        "Formen": teil.formen,
        "KanteObenArt": KANTEN_ARTEN.get(teil.kante_oben_art, 0),
        "KanteObenMm": float(teil.kante_oben_mm),
        "KanteUntenMm": float(teil.kante_unten_mm),
        "Seitenloecher": teil.seitenloecher,
        "KantenOps": teil.kanten_ops,
        "AuswertungModus": teil.auswertung_modus or "legacy_global_cut",
        "Profil": teil.profil,
        "DrehX": float(teil.dreh_x_mm),
        "DrehY": float(teil.dreh_y_mm),
    }
    if teil.mesh_stl:
        params["MeshStl"] = teil.mesh_stl
    if dreh.hat_drehung(teil.dreh3d):
        params["Dreh3d"] = teil.dreh3d
    if teil.flaechen_features:
        params["FlaechenFeatures"] = teil.flaechen_features
    return params


def flaechenbezug_hinweise(params: dict) -> list[str]:
    """Meldet feste Flächenebenen beim Export und in der Vorschau."""
    bezugsformen = {
        f["fid"]
        for f in params.get("Formen") or []
        if isinstance(f, dict) and isinstance(f.get("fid"), str)
        and f.get("aktiv") is not False and not f.get("loch")
        and f.get("operation") not in ("abziehen", "schnittmenge")
        and not f.get("schraege_mm")
        and (f.get("typ") in ("kreis", "kegel", "ellipse") or f.get("typ") == "rechteck" and not f.get("keil_mm"))
    }
    feste_features = []
    for index, feature in enumerate(params.get("FlaechenFeatures") or [], 1):
        if not isinstance(feature, dict) or feature.get("aktiv") is False:
            continue
        bezug = feature.get("formbezug")
        fid = bezug.get("fid") if isinstance(bezug, dict) else None
        if not isinstance(fid, str) or fid not in bezugsformen:
            feste_features.append(feature.get("name") or "Fläche %d" % index)
    if not feste_features:
        return []
    return ["Flächenbearbeitungen bleiben fest im Bauteil (%s). Nach Änderungen an Formen Lage und Öffnung prüfen."
            % ", ".join(feste_features)]


def form_hoehen(form: dict, teil_hoehe: float) -> tuple[float, float]:
    """Starthöhe z und Höhe h einer hinzufügenden Form.

    Ohne Angabe: Start bei 0 und bis zur Teilhöhe (bei Kugel: 2 * Radius). Mit ``z_mm`` ohne ``h_mm``: ab z bis zur Teilhöhe.
    """
    z = float(form.get("z_mm") or 0.0)
    h = form.get("h_mm")
    if h not in (None, ""):
        h = float(h)
    elif form.get("typ") == "kugel":
        h = 2.0 * float(form.get("r") or 0.0)
    else:
        h = float(teil_hoehe) - z
    return z, h


def form_oberkante_roh(form: dict, teil_hoehe: float) -> float:
    """Höchster Punkt einer hinzufügenden Form vor einer 3D-Drehung (bei einem Keil die hintere, höhere Kante)."""
    z, h = form_hoehen(form, teil_hoehe)
    keil = float(form.get("keil_mm") or 0.0) if form.get("typ") == "rechteck" else 0.0
    return z + h + max(0.0, keil)


def form_huelle(form: dict, teil_hoehe: float) -> tuple[tuple, list, list, list]:
    """Umrissbox (x0, y0, z0, x1, y1, z1) der ungedrehten Form, ihre Eckpunkte, Kreisscheiben (Mittelpunkt, Radius) und Kugeln.

    Die Mitte dieser Box ist der „Körpermittelpunkt“ für die 3D-Drehung. Eckpunkte, Scheiben und Kugeln bestimmen die Box nach
    der Drehung (Rechteck, Vieleck, Text, Keil exakt; Kreis, Kegel und Kugel exakt über Scheiben bzw. Kugeln; Ellipse über 72
    Randpunkte; abgerundete Ecken konservativ).
    """
    z0, h = form_hoehen(form, teil_hoehe)
    typ = form.get("typ")
    keil = float(form.get("keil_mm") or 0.0) if typ == "rechteck" else 0.0
    z1 = z0 + h + max(0.0, keil)
    x0, y0, x1, y1 = form_bbox(form)
    box = (x0, y0, z0, x1, y1, z1)
    if typ == "kreis":
        cx, cy, r = float(form["x"]), float(form["y"]), float(form["r"])
        return box, [], [((cx, cy, z0), r), ((cx, cy, z0 + h), r)], []
    if typ == "kugel":
        cx, cy, r = float(form["x"]), float(form["y"]), float(form["r"])
        return box, [], [], [((cx, cy, z0 + r), r)]
    if typ == "kegel":
        cx, cy = float(form["x"]), float(form["y"])
        r1, r2 = float(form["r"]), max(0.0, float(form.get("r2") or 0.0))
        return box, [], [((cx, cy, z0), r1), ((cx, cy, z0 + h), r2)], []
    if typ == "ellipse":
        cx, cy, rx, ry = float(form["x"]), float(form["y"]), float(form["rx"]), float(form["ry"])
        w = math.radians(float(form.get("winkel") or 0.0))
        rand = []
        for k in range(72):
            t = 2 * math.pi * k / 72
            ex, ey = rx * math.cos(t), ry * math.sin(t)
            rand.append((cx + ex * math.cos(w) - ey * math.sin(w), cy + ex * math.sin(w) + ey * math.cos(w)))
        return box, [(px, py, zz) for px, py in rand for zz in (z0, z0 + h)], [], []
    if typ == "rechteck":
        x, y, b, t = float(form["x"]), float(form["y"]), float(form["b"]), float(form["t"])
        if keil:
            pts = [(xx, yy, zz) for xx in (x, x + b) for yy, zz in ((y, z0), (y + t, z0), (y + t, z0 + h + keil), (y, z0 + h))]
            return box, pts, [], []
        w = math.radians(float(form.get("winkel") or 0.0))
        mx, my = x + b / 2, y + t / 2
        c, s_ = math.cos(w), math.sin(w)
        flaeche = []
        for ex, ey in ((-b / 2, -t / 2), (b / 2, -t / 2), (b / 2, t / 2), (-b / 2, t / 2)):
            flaeche.append((mx + ex * c - ey * s_, my + ex * s_ + ey * c))
        return box, [(px, py, zz) for px, py in flaeche for zz in (z0, z0 + h)], [], []
    if typ == "polygon":
        return box, [(float(p[0]), float(p[1]), zz) for p in form.get("punkte") or [] for zz in (z0, z0 + h)], [], []
    return box, dreh.ecken(box), [], []  # Text


def form_box3d(form: dict, teil_hoehe: float) -> tuple:
    """Box (x0, y0, z0, x1, y1, z1) der Form nach ihrer 3D-Drehung (ohne Drehung: die Umrissbox)."""
    box, punkte, scheiben, kugeln = form_huelle(form, teil_hoehe)
    d = form.get("dreh3d")
    if not dreh.hat_drehung(d):
        return box
    return dreh.huelle_gedreht(d, punkte, dreh.box_mitte(box), scheiben, kugeln)


def form_oberkante(form: dict, teil_hoehe: float) -> float:
    """Höchster Punkt einer hinzufügenden Form, auch nach einer 3D-Drehung."""
    if dreh.hat_drehung(form.get("dreh3d")):
        return form_box3d(form, teil_hoehe)[5]
    return form_oberkante_roh(form, teil_hoehe)


def eigenteil_hoehe(teil: "Eigenteil") -> float:
    """Gesamthöhe: höchste Oberkante aller Formen, die Material hinzufügen."""
    hoechste = 0.0
    if isinstance(teil.mesh_stl, dict):
        bb = teil.mesh_stl.get("bbox_mm") or []
        sk = teil.mesh_stl.get("skala") or [1.0, 1.0, 1.0]
        if len(bb) == 6:
            hoechste = max(hoechste, round(max(MIN_MASS_MM, (float(bb[5]) - float(bb[2])) * float(sk[2])), 9))
    for form in teil.formen:
        if form.get("loch"):
            continue
        try:
            hoechste = max(hoechste, form_oberkante(form, float(teil.hoehe_mm)))
        except (TypeError, ValueError):
            continue
    for punkt in teil.profil or []:
        try:
            hoechste = max(hoechste, float(punkt[1]))
        except (TypeError, ValueError, IndexError):
            continue
    return hoechste if hoechste > 0 else float(teil.hoehe_mm)


def form_zusatz_pruefen(form: dict, marke: str, hoehe_form: float | None) -> list[str]:
    """Prüft Kante, Schräge und Keil einer Form. hoehe_form: Höhe der Form (bei Material), sonst None."""
    fehler: list[str] = []
    loch = bool(form.get("loch"))
    typ = form.get("typ")
    try:
        art = form.get("kante_art") or "keine"
        kante = float(form.get("kante_mm") or 0.0)
        schraege = float(form.get("schraege_mm") or 0.0)
        keil = float(form.get("keil_mm") or 0.0)
        x0, y0, x1, y1 = form_bbox(form)
        klein = min(x1 - x0, y1 - y0)
    except (TypeError, ValueError):
        return ["%s: Kante, Schräge oder Keil ist keine Zahl." % marke]
    if art not in KANTEN_ARTEN:
        fehler.append("%s: Unbekannte Kantenart „%s“." % (marke, art))
    if kante < 0 or schraege < 0:
        fehler.append("%s: Kante und Schräge dürfen nicht negativ sein." % marke)
    if art == "keine" and kante > 0:
        fehler.append("%s: Für die Kante ist keine Art gewählt." % marke)
    if art != "keine" and kante > 0:
        if kante > klein / 2.0 + 1e-9:
            fehler.append("%s: Kante darf höchstens die halbe kleinste Seite (%s mm) betragen." % (marke, mm_text(klein / 2.0)))
        if hoehe_form is not None and kante > hoehe_form / 2.0 + 1e-9:
            fehler.append("%s: Kante darf höchstens die halbe Höhe der Form (%s mm) betragen." % (marke, mm_text(hoehe_form / 2.0)))
        if schraege > 0:
            fehler.append("%s: Kante und Schräge lassen sich an einer Form nicht kombinieren." % marke)
        if keil != 0:
            fehler.append("%s: Kante und Keil lassen sich an einer Form nicht kombinieren." % marke)
    if schraege > 0:
        if not loch and schraege >= klein / 2.0 - 1e-9:
            fehler.append("%s: Die Schräge muss kleiner als die halbe kleinste Seite (%s mm) sein, sonst läuft die Form spitz zu." % (marke, mm_text(klein / 2.0)))
        if loch and schraege > 100:
            fehler.append("%s: Die Aufweitung des Lochs ist zu groß." % marke)
        if typ == "polygon" and not loch and schraege >= klein / 4.0:
            fehler.append("%s: Bei einem Vieleck darf die Schräge höchstens ein Viertel der kleinsten Seite (%s mm) betragen." % (marke, mm_text(klein / 4.0)))
    if keil != 0:
        if typ != "rechteck" or loch:
            fehler.append("%s: Ein Keil ist nur an einem Rechteck möglich, das Material hinzufügt." % marke)
        else:
            if schraege > 0 or float(form.get("radius") or 0.0) > 0:
                fehler.append("%s: Ein Keil lässt sich nicht mit Schräge oder Eckenradius kombinieren." % marke)
            if float(form.get("winkel") or 0.0) % 360 != 0:
                fehler.append("%s: Ein Keil lässt sich nicht drehen." % marke)
            if hoehe_form is not None and hoehe_form + keil < MIN_MASS_MM:
                fehler.append("%s: Die Höhe vorn plus Keil ist zu klein." % marke)
    return fehler


def kleine_details_hinweise(formen) -> list[str]:
    """Druckempfehlung: Formen mit Maßen unter dem Düsendurchmesser. Blockiert nichts."""
    hinweise: list[str] = []
    for nr, form in enumerate(formen or [], 1):
        if not isinstance(form, dict) or form.get("aktiv") is False or form.get("typ") == "text":
            continue
        try:
            x0, y0, x1, y1 = form_bbox(form)
            masse = [x1 - x0, y1 - y0]
            if form.get("h_mm") not in (None, ""):
                masse.append(float(form["h_mm"]))
        except (ValueError, TypeError, KeyError):
            continue
        klein = min(masse)
        if 0 < klein < DRUCK_MIN_MM - 1e-9:
            hinweise.append(
                "Form %d: Das kleinste Maß (%.2f mm) liegt unter dem Düsendurchmesser von %.1f mm. "
                "Das lässt sich konstruieren, wird aber vermutlich nicht oder ungenau gedruckt." % (nr, klein, DRUCK_MIN_MM)
            )
    return hinweise


def _zahl(wert, name: str) -> float:
    try:
        zahl = float(wert)
    except (TypeError, ValueError):
        raise ValueError("%s ist keine Zahl." % name)
    if not math.isfinite(zahl):
        raise ValueError("%s ist keine endliche Zahl." % name)
    return zahl


def form_bbox(form: dict) -> tuple[float, float, float, float]:
    """x0, y0, x1, y1 einer Form."""
    typ = form.get("typ")
    if typ == "rechteck":
        x = _zahl(form.get("x"), "x")
        y = _zahl(form.get("y"), "y")
        b = _zahl(form.get("b"), "b")
        t = _zahl(form.get("t"), "t")
        winkel = _zahl(form.get("winkel") or 0, "Drehwinkel")
        if winkel % 180 == 0:
            return x, y, x + b, y + t
        # Gedrehtes Rechteck (um seine Mitte): exakte Bounding-Box, auch mit abgerundeten Ecken
        r = _zahl(form.get("radius") or 0, "Eckenradius")
        w = math.radians(winkel)
        c, s = abs(math.cos(w)), abs(math.sin(w))
        hx = (b / 2 - r) * c + (t / 2 - r) * s + r
        hy = (b / 2 - r) * s + (t / 2 - r) * c + r
        mx, my = x + b / 2, y + t / 2
        return round(mx - hx, 6), round(my - hy, 6), round(mx + hx, 6), round(my + hy, 6)
    if typ in ("kreis", "kugel"):
        x = _zahl(form.get("x"), "x")
        y = _zahl(form.get("y"), "y")
        r = _zahl(form.get("r"), "r")
        return x - r, y - r, x + r, y + r
    if typ == "kegel":
        x = _zahl(form.get("x"), "x")
        y = _zahl(form.get("y"), "y")
        r = _zahl(form.get("r"), "r")
        r2 = _zahl(form.get("r2") or 0, "Oberer Radius")
        rm = max(r, r2)
        return x - rm, y - rm, x + rm, y + rm
    if typ == "ellipse":
        x = _zahl(form.get("x"), "x")
        y = _zahl(form.get("y"), "y")
        rx = _zahl(form.get("rx"), "rx")
        ry = _zahl(form.get("ry"), "ry")
        w = math.radians(_zahl(form.get("winkel") or 0, "Drehwinkel"))
        hx = math.hypot(rx * math.cos(w), ry * math.sin(w))
        hy = math.hypot(rx * math.sin(w), ry * math.cos(w))
        return round(x - hx, 6), round(y - hy, 6), round(x + hx, 6), round(y + hy, 6)
    if typ == "polygon":
        punkte = form.get("punkte") or []
        xs = [_zahl(p[0], "x") for p in punkte]
        ys = [_zahl(p[1], "y") for p in punkte]
        return min(xs), min(ys), max(xs), max(ys)
    if typ == "text":
        from sidecar.pixelschrift import text_groesse

        x = _zahl(form.get("x"), "x")
        y = _zahl(form.get("y"), "y")
        b, t = text_groesse(str(form.get("text") or ""), _zahl(form.get("schrift_mm"), "Schrifthöhe"))
        return x, y, x + b, y + t
    raise ValueError("Unbekannte Form „%s“." % typ)


def profil_bbox(teil: "Eigenteil") -> tuple[float, float, float, float] | None:
    """x0, y0, x1, y1 des Drehteils (None ohne Profil)."""
    if not teil.profil:
        return None
    rmax = max(float(p[0]) for p in teil.profil)
    dx, dy = float(teil.dreh_x_mm), float(teil.dreh_y_mm)
    return dx - rmax, dy - rmax, dx + rmax, dy + rmax


def _flaeche_polygon(punkte) -> float:
    s = 0.0
    n = len(punkte)
    for i in range(n):
        x1, y1 = punkte[i]
        x2, y2 = punkte[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return s / 2.0


def _strecken_schneiden(a, b, c, d) -> bool:
    def ori(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    o1, o2, o3, o4 = ori(a, b, c), ori(a, b, d), ori(c, d, a), ori(c, d, b)
    return (o1 * o2 < -1e-9) and (o3 * o4 < -1e-9)


def polygon_selbstschnitt(punkte) -> bool:
    n = len(punkte)
    for i in range(n):
        a, b = punkte[i], punkte[(i + 1) % n]
        for j in range(i + 1, n):
            if j == i or (j + 1) % n == i or (i + 1) % n == j:
                continue
            c, d = punkte[j], punkte[(j + 1) % n]
            if _strecken_schneiden(a, b, c, d):
                return True
    return False


def _senkung_pruefen(form: dict, marke: str, gesamt: float) -> list[str]:
    """Senkung, Gegenbohrung oder Sechskant-Tasche an einem runden Loch."""
    art = form.get("senk_art") or "keine"
    if art not in SENK_ARTEN:
        return ["%s: Unbekannte Senkungsart „%s“." % (marke, art)]
    if art == "keine":
        return []
    if not form.get("loch"):
        return ["%s: Senkung, Gegenbohrung und Sechskant gibt es nur an Löchern." % marke]
    try:
        d = 2 * float(form.get("r"))
        gross = _zahl(form.get("senk_d_mm"), "Senkungsdurchmesser")
        tief = _zahl(form.get("senk_t_mm") or 0, "Senkungstiefe")
    except (TypeError, ValueError) as exc:
        return ["%s: %s" % (marke, exc)]
    if form.get("senk_seite") not in (None, "oben", "unten"):
        return ["%s: Die Seite der Senkung muss oben oder unten sein." % marke]
    fehler = []
    if gross <= d + 0.2:
        fehler.append("%s: Der Durchmesser der Senkung (%s mm) muss größer als das Loch (%s mm) sein." % (marke, mm_text(gross), mm_text(d)))
        return fehler
    if art == "senkung":
        tief = (gross - d) / 2.0  # 90° Senkwinkel
    elif tief < MIN_MASS_MM:
        fehler.append("%s: Die Tiefe der Senkung ist zu klein." % marke)
    if tief >= gesamt - 0.4:
        fehler.append("%s: Die Senkung (%s mm tief) lässt kein Material von der Teilhöhe %s mm übrig." % (marke, mm_text(tief), mm_text(gesamt)))
    return fehler


def _text_pruefen(form: dict, marke: str) -> list[str]:
    from sidecar.pixelschrift import MAX_ZEICHEN, MIN_PIXEL_MM, normalisiert, unbekannte_zeichen

    text = str(form.get("text") or "")
    if not text.strip():
        return ["%s: Der Text ist leer." % marke]
    if len(normalisiert(text)) > MAX_ZEICHEN:
        return ["%s: Der Text ist zu lang (höchstens %d Zeichen)." % (marke, MAX_ZEICHEN)]
    fehler = []
    fremd = unbekannte_zeichen(text)
    if fremd:
        fehler.append("%s: Diese Zeichen gibt es in der Schrift nicht: %s" % (marke, " ".join(fremd)))
    try:
        schrift = _zahl(form.get("schrift_mm"), "Schrifthöhe")
    except ValueError as exc:
        return fehler + ["%s: %s" % (marke, exc)]
    if schrift / 7.0 < MIN_PIXEL_MM - 1e-9:
        fehler.append("%s: Die Schrift ist zu klein, mindestens %.1f mm Höhe (Pixel %.1f mm)." % (marke, MIN_PIXEL_MM * 7, MIN_PIXEL_MM))
    if form.get("kante_art") not in (None, "keine") or form.get("schraege_mm") or form.get("keil_mm"):
        fehler.append("%s: Text lässt sich nicht mit Kante, Schräge oder Keil kombinieren." % marke)
    return fehler


def _profil_pruefen(teil: "Eigenteil", name: str, bauraum_mm) -> list[str]:
    if not teil.profil:
        return []
    marke = "%s, Drehprofil" % name
    try:
        punkte = [(_zahl(p[0], "Radius"), _zahl(p[1], "Höhe")) for p in teil.profil]
        _zahl(teil.dreh_x_mm, "Mitte x")
        _zahl(teil.dreh_y_mm, "Mitte y")
    except (ValueError, TypeError, IndexError) as exc:
        return ["%s: %s" % (marke, exc)]
    if len(punkte) < 3:
        return ["%s: Das Profil braucht mindestens 3 Punkte." % marke]
    if len(punkte) > 60:
        return ["%s: Zu viele Profilpunkte (höchstens 60)." % marke]
    if any(r < 0 or z < 0 for r, z in punkte):
        return ["%s: Radius und Höhe dürfen nicht negativ sein." % marke]
    if polygon_selbstschnitt(punkte):
        return ["%s: Das Profil überschneidet sich selbst." % marke]
    if abs(_flaeche_polygon(punkte)) < MIN_FLAECHE_MM2:
        return ["%s: Das Profil hat keine Fläche." % marke]
    if max(r for r, _ in punkte) * 2 > min(bauraum_mm[0], bauraum_mm[1]) + 1e-6:
        return ["%s: Der Durchmesser passt nicht in den Bauraum." % marke]
    if max(z for _, z in punkte) > float(bauraum_mm[2]) + 1e-6:
        return ["%s: Die Höhe liegt über dem Bauraum." % marke]
    if max(r for r, _ in punkte) < MIN_MASS_MM:
        return ["%s: Das Profil ist zu schmal." % marke]
    if teil.dreh_x_mm - max(r for r, _ in punkte) < -1e-9 or teil.dreh_y_mm - max(r for r, _ in punkte) < -1e-9:
        return ["%s: Das Drehteil ragt über den Nullpunkt hinaus; Mitte x und y größer als der größte Radius wählen." % marke]
    return []


def _seitenloecher_pruefen(teil: "Eigenteil", name: str, bbox, gesamt: float) -> list[str]:
    fehler = []
    if len(teil.seitenloecher or []) > 40:
        return ["%s: Zu viele Seitenlöcher (höchstens 40)." % name]
    x0, y0, x1, y1 = bbox
    for i, s in enumerate(teil.seitenloecher or [], 1):
        marke = "%s, Seitenloch %d" % (name, i)
        try:
            seite = s.get("seite")
            art = s.get("art") or "rund"
            pos = _zahl(s.get("pos_mm"), "Position")
            z = _zahl(s.get("z_mm"), "Höhe")
            tiefe = _zahl(s.get("tiefe_mm") or 0, "Tiefe")
            if art == "rund":
                b = h = _zahl(s.get("d_mm"), "Durchmesser")
            elif art in ("schlitz", "rechteck"):
                b, h = _zahl(s.get("b_mm"), "Breite"), _zahl(s.get("h_mm"), "Höhe der Kontur")
            else:
                fehler.append("%s: Unbekannte Art „%s“." % (marke, art))
                continue
        except (ValueError, TypeError) as exc:
            fehler.append("%s: %s" % (marke, exc))
            continue
        op = s.get("operation") or "abziehen"
        if op not in ("abziehen", "aufbauen"):
            fehler.append("%s: Unbekannte Operation „%s“." % (marke, op))
            continue
        if seite not in SEITEN:
            fehler.append("%s: Unbekannte Seite „%s“." % (marke, seite))
            continue
        if b < MIN_MASS_MM or h < MIN_MASS_MM:
            fehler.append("%s: Das Maß ist kleiner als %s mm." % (marke, mm_text(MIN_MASS_MM)))
            continue
        laenge_wand = (x1 - x0) if seite in ("vorne", "hinten") else (y1 - y0)
        anfang = x0 if seite in ("vorne", "hinten") else y0
        tief_max = (y1 - y0) if seite in ("vorne", "hinten") else (x1 - x0)
        if pos - b / 2 < anfang - 1e-9 or pos + b / 2 > anfang + laenge_wand + 1e-9:
            fehler.append("%s: Die Position liegt nicht an der Wand (%s bis %s mm)." % (marke, mm_text(anfang), mm_text(anfang + laenge_wand)))
        if z - h / 2 < -1e-9 or z + h / 2 > gesamt + 1e-9:
            fehler.append("%s: Die Kontur liegt nicht innerhalb der Teilhöhe (0 bis %s mm)." % (marke, mm_text(gesamt)))
        if op == "aufbauen":
            if tiefe < MIN_MASS_MM or tiefe > 256.0:
                fehler.append("%s: Extrusionshöhe muss zwischen %s und 256 mm liegen." % (marke, mm_text(MIN_MASS_MM)))
        elif tiefe < 0 or tiefe > tief_max + 1e-9:
            fehler.append("%s: Tiefe muss zwischen 0 (durchgehend) und %s mm liegen." % (marke, mm_text(tief_max)))
    return fehler


def _form_dreh_pruefen(form: dict, marke: str) -> list[str]:
    """3D-Drehung einer Form: Format und Verträglichkeit mit anderen Optionen."""
    d = form.get("dreh3d")
    if d in (None, {}):
        return []
    # Abziehende Formen (Loch oder Operation „abziehen“) haben keine eigene Körpermitte: der Drehpunkt muss ein Punkt oder die Kante sein
    abzug = bool(form.get("loch")) or form.get("operation") == "abziehen"
    fehler = dreh.pruefen(d, marke, drehpunkt_mitte_erlaubt=not abzug)
    if not fehler and dreh.hat_drehung(d):
        if abzug and form.get("kante_art") not in (None, "keine"):
            fehler.append("%s: Fase oder Rundung am Rand eines gedrehten Lochs ist nicht möglich. Kante weglassen oder das Loch nicht drehen." % marke)
    return fehler


def _teil_dreh_pruefen(teil: "Eigenteil", name: str) -> list[str]:
    """3D-Drehung des Teils und Verträglichkeit mit Drehungen einzelner Formen."""
    fehler = dreh.pruefen(teil.dreh3d, "%s, Drehung des Teils" % name)
    if fehler:
        return fehler
    formen_gedreht = [i for i, f in enumerate(teil.formen, 1) if isinstance(f, dict) and dreh.hat_drehung(f.get("dreh3d"))]
    if formen_gedreht:
        if teil.kante_oben_art != "keine" or float(teil.kante_unten_mm or 0) > 0:
            fehler.append("%s: Die Kante des ganzen Teils (oben/unten) lässt sich nicht mit gedrehten Formen kombinieren. Die Kante je Form einstellen." % name)
        if teil.seitenloecher:
            fehler.append("%s: Seitenlöcher lassen sich nicht mit gedrehten Formen kombinieren. Das ganze Teil drehen statt einzelner Formen." % name)
    if dreh.hat_drehung(teil.dreh3d) and teil.platziert:
        fehler.append("%s: Ein gedrehtes Teil lässt sich nicht in der Schublade platzieren (die belegte Fläche ist nicht bekannt)." % name)
    return fehler


def eigenteil_pruefen(teil: Eigenteil, bauraum_mm=(256.0, 256.0, 256.0)) -> list[str]:
    """Liefert deutsche Fehlertexte. Leere Liste = in Ordnung."""
    fehler: list[str] = []
    name = teil.name or teil.id
    try:
        hoehe = float(teil.hoehe_mm)
        boden = float(teil.boden_mm)
    except (TypeError, ValueError):
        return ["%s: Höhe oder Boden ist keine Zahl." % name]
    if not (MIN_MASS_MM <= hoehe <= float(bauraum_mm[2])):
        fehler.append("%s: Höhe muss zwischen %s und %.0f mm liegen." % (name, mm_text(MIN_MASS_MM), bauraum_mm[2]))
    if boden < 0 or boden >= hoehe:
        fehler.append("%s: Boden muss kleiner als die Höhe sein." % name)
    if int(teil.anzahl) < 1:
        fehler.append("%s: Anzahl muss mindestens 1 sein." % name)
    if teil.bedingungen:
        from sidecar.bedingungen import KopplungsKonflikt, anwenden

        try:
            anwenden(teil.formen, teil.bedingungen)
        except KopplungsKonflikt as exc:
            fehler.append("%s: %s" % (name, exc))
        except ValueError:
            pass  # andere Bedingungsfehler meldet das Laden
    if not teil.formen and not teil.profil and not teil.mesh_stl:
        return fehler + ["%s: Es ist noch keine Form gezeichnet." % name]
    if isinstance(teil.mesh_stl, dict):
        bb = teil.mesh_stl.get("bbox_mm") or []
        sk = teil.mesh_stl.get("skala") or [1.0, 1.0, 1.0]
        if not teil.mesh_stl.get("stl_b64") or len(bb) != 6:
            return fehler + ["%s: Importiertes STL-Modell ist unvollständig." % name]
        try:
            b = (float(bb[3]) - float(bb[0])) * float(sk[0])
            t = (float(bb[4]) - float(bb[1])) * float(sk[1])
            h = (float(bb[5]) - float(bb[2])) * float(sk[2])
        except (TypeError, ValueError, IndexError):
            return fehler + ["%s: Ungültige Abmessungen oder Skalierung am STL-Modell." % name]
        if min(b, t, h) < MIN_MASS_MM or any(float(s) <= 0 for s in sk):
            fehler.append("%s: Das skalierte STL-Modell ist zu klein (mindestens %s mm)." % (name, mm_text(MIN_MASS_MM)))
        if b > bauraum_mm[0] + 1e-6 or t > bauraum_mm[1] + 1e-6 or h > bauraum_mm[2] + 1e-6:
            fehler.append("%s: %.1f × %.1f × %.1f mm passt nicht in den Druck-Bauraum %.0f × %.0f × %.0f mm." % (name, b, t, h, bauraum_mm[0], bauraum_mm[1], bauraum_mm[2]))
        if not teil.formen and not teil.profil and not teil.seitenloecher and not teil.kanten_ops and float(teil.kante_oben_mm) == 0 and float(teil.kante_unten_mm) == 0:
            return fehler
    if teil.kante_oben_art not in KANTEN_ARTEN:
        fehler.append("%s: Unbekannte Kantenart „%s“." % (name, teil.kante_oben_art))
    try:
        oben, unten = float(teil.kante_oben_mm), float(teil.kante_unten_mm)
    except (TypeError, ValueError):
        return fehler + ["%s: Kantenmaß ist keine Zahl." % name]
    if oben < 0 or unten < 0:
        fehler.append("%s: Kantenmaße dürfen nicht negativ sein." % name)
    if teil.kante_oben_art == "keine" and oben > 0:
        fehler.append("%s: Für die obere Kante ist keine Art gewählt." % name)
    gesamt = eigenteil_hoehe(teil)
    if oben + unten > gesamt / 2.0 + 1e-9 and (oben > 0 or unten > 0):
        fehler.append("%s: Obere und untere Kante zusammen dürfen höchstens die halbe Höhe (%s mm) betragen." % (name, mm_text(gesamt / 2.0)))
    if len(teil.formen) > MAX_FORMEN:
        return fehler + ["%s: Zu viele Formen (höchstens %d)." % (name, MAX_FORMEN)]
    additiv = 0
    x0 = y0 = math.inf
    x1 = y1 = -math.inf
    for index, form in enumerate(teil.formen, 1):
        marke = "%s, Form %d" % (name, index)
        try:
            typ = form.get("typ")
            if typ not in TYPEN:
                fehler.append("%s: unbekannte Art „%s“." % (marke, typ))
                continue
            if typ == "rechteck":
                if _zahl(form.get("b"), "Breite") < MIN_MASS_MM or _zahl(form.get("t"), "Tiefe") < MIN_MASS_MM:
                    fehler.append("%s: Rechteck ist kleiner als %s mm." % (marke, mm_text(MIN_MASS_MM)))
                    continue
                _zahl(form.get("winkel") or 0, "Drehwinkel")
                radius = _zahl(form.get("radius") or 0, "Eckenradius")
                grenze = min(_zahl(form.get("b"), "Breite"), _zahl(form.get("t"), "Tiefe")) / 2.0
                if radius < 0 or radius > grenze + 1e-9:
                    fehler.append("%s: Eckenradius muss zwischen 0 und %s mm liegen." % (marke, mm_text(grenze)))
                    continue
            elif typ == "kreis":
                if _zahl(form.get("r"), "Radius") * 2 < MIN_MASS_MM:
                    fehler.append("%s: Kreis ist kleiner als %s mm." % (marke, mm_text(MIN_MASS_MM)))
                    continue
                fehler.extend(_senkung_pruefen(form, marke, gesamt))
            elif typ == "kugel":
                if _zahl(form.get("r"), "Radius") * 2 < MIN_MASS_MM:
                    fehler.append("%s: Kugel ist kleiner als %s mm." % (marke, mm_text(MIN_MASS_MM)))
                    continue
            elif typ == "kegel":
                r1 = _zahl(form.get("r"), "Unterer Radius")
                r2 = _zahl(form.get("r2") or 0, "Oberer Radius")
                if r1 < 0 or r2 < 0 or max(r1, r2) * 2 < MIN_MASS_MM:
                    fehler.append("%s: Kegel ist kleiner als %s mm." % (marke, mm_text(MIN_MASS_MM)))
                    continue
                # Jeder Durchmesser ist entweder 0 (Spitze) oder mindestens die Mindestgröße (B2-01)
                # Bestandsprojekte (B3-03): bestehende Maße bis herunter zu MIN_BESTAND_MM bleiben gültig
                untergrenze = MIN_BESTAND_MM if form.get("bestand_mass") else MIN_MASS_MM
                for seite_kegel, radius_kegel in (("unten", r1), ("oben", r2)):
                    if 0 < radius_kegel * 2 < untergrenze - 1e-12:
                        fehler.append("%s: Der Durchmesser %s muss 0 (Spitze) oder mindestens %s mm sein." % (marke, seite_kegel, mm_text(untergrenze)))
                if any(0 < r * 2 < untergrenze - 1e-12 for r in (r1, r2)):
                    continue
            elif typ == "ellipse":
                if _zahl(form.get("rx"), "Halbachse x") * 2 < MIN_MASS_MM or _zahl(form.get("ry"), "Halbachse y") * 2 < MIN_MASS_MM:
                    fehler.append("%s: Ellipse ist kleiner als %s mm." % (marke, mm_text(MIN_MASS_MM)))
                    continue
                _zahl(form.get("winkel") or 0, "Drehwinkel")
            elif typ == "text":
                fehler.extend(_text_pruefen(form, marke))
            else:
                punkte = form.get("punkte") or []
                if len(punkte) < 3:
                    fehler.append("%s: Ein Vieleck braucht mindestens 3 Punkte." % marke)
                    continue
                koords = [(_zahl(p[0], "x"), _zahl(p[1], "y")) for p in punkte]
                if polygon_selbstschnitt(koords):
                    fehler.append("%s: Das Vieleck überschneidet sich selbst." % marke)
                    continue
                if abs(_flaeche_polygon(koords)) < MIN_FLAECHE_MM2:
                    fehler.append("%s: Das Vieleck hat keine Fläche." % marke)
                    continue
                eckenradius = _zahl(form.get("radius") or 0, "Eckenradius")
                if eckenradius < 0:
                    fehler.append("%s: Eckenradius darf nicht negativ sein." % marke)
                    continue
                if eckenradius > 0:
                    if form.get("kante_art") not in (None, "keine"):
                        fehler.append("%s: Abgerundete Ecken lassen sich nicht mit Fase oder Rundung der Kante kombinieren." % marke)
                    kuerzeste = min(math.dist(koords[i], koords[(i + 1) % len(koords)]) for i in range(len(koords)))
                    if eckenradius > kuerzeste / 2.0 + 1e-9:
                        fehler.append("%s: Eckenradius darf höchstens die halbe kürzeste Seite (%s mm) betragen." % (marke, mm_text(kuerzeste / 2.0)))
            bx0, by0, bx1, by1 = form_bbox(form)
        except (ValueError, TypeError, IndexError) as exc:
            fehler.append("%s: %s" % (marke, exc))
            continue
        try:
            z0 = float(form.get("z_mm") or 0.0)
            hh = form.get("h_mm")
            if z0 < 0:
                fehler.append("%s: Die lokale Starthöhe (Z) der Form darf nicht negativ sein; zum Verschieben des ganzen Bauteils (auch ins Negative) die Bauteilposition Z verwenden." % marke)
            elif not form.get("loch"):
                z0, hh = form_hoehen(form, hoehe)
                if hh < MIN_MASS_MM:
                    fehler.append("%s: Die Höhe der Form (%s mm) ist zu klein; Starthöhe und Höhe prüfen." % (marke, mm_text(hh)))
                elif not dreh.hat_drehung(form.get("dreh3d")) and form_oberkante(form, hoehe) > float(bauraum_mm[2]) + 1e-6:
                    fehler.append("%s: Oberkante bei %.1f mm liegt über dem Bauraum." % (marke, form_oberkante(form, hoehe)))
            elif hh not in (None, "") and float(hh) < MIN_MASS_MM:
                fehler.append("%s: Die Höhe des Lochs ist zu klein." % marke)
            fehler.extend(form_zusatz_pruefen(form, marke, hh if (not form.get("loch") and isinstance(hh, float)) else None))
        except (TypeError, ValueError):
            fehler.append("%s: Starthöhe oder Höhe ist keine Zahl." % marke)
            continue
        fehler_dreh = _form_dreh_pruefen(form, marke)
        fehler.extend(fehler_dreh)
        if not form.get("loch"):
            additiv += 1
            if dreh.hat_drehung(form.get("dreh3d")) and not fehler_dreh:
                try:
                    bx0, by0, _bz0, bx1, by1, _bz1 = form_box3d(form, hoehe)
                except (TypeError, ValueError, KeyError) as exc:
                    fehler.append("%s: %s" % (marke, exc))
                    continue
            x0, y0, x1, y1 = min(x0, bx0), min(y0, by0), max(x1, bx1), max(y1, by1)
    fehler.extend(_teil_dreh_pruefen(teil, name))
    if teil.kante_oben_art != "keine" and any(f.get("keil_mm") for f in teil.formen if isinstance(f, dict)):
        fehler.append("%s: Die obere Teilkante lässt sich nicht mit einem Keil kombinieren (die Oberseite ist schräg)." % name)
    fehler.extend(_profil_pruefen(teil, name, bauraum_mm))
    if teil.profil and not fehler:
        additiv += 1
        pb = profil_bbox(teil)
        if pb:
            x0, y0, x1, y1 = min(x0, pb[0]), min(y0, pb[1]), max(x1, pb[2]), max(y1, pb[3])
    if additiv == 0 and not fehler:
        fehler.append("%s: Es gibt nur Löcher, aber keine Form, die Material hinzufügt." % name)
    if not fehler:
        fehler.extend(_seitenloecher_pruefen(teil, name, (x0, y0, x1, y1), gesamt))
    if additiv and not fehler and not dreh.hat_drehung(teil.dreh3d):
        if (x1 - x0) > bauraum_mm[0] + 1e-6 or (y1 - y0) > bauraum_mm[1] + 1e-6:
            fehler.append(
                "%s: %.1f × %.1f mm passt nicht in den Druck-Bauraum %.0f × %.0f mm."
                % (name, x1 - x0, y1 - y0, bauraum_mm[0], bauraum_mm[1])
            )
    for k_idx, kop in enumerate(teil.kanten_ops or [], 1):
        if not isinstance(kop, dict):
            fehler.append("%s, Kantenbearbeitung %d: ungültiges Format." % (name, k_idx))
            continue
        if kop.get("aktiv", True) is False:
            continue
        art = kop.get("art")
        if art not in ("rund", "fase"):
            fehler.append("%s, Kantenbearbeitung %d: unbekannte Art „%s“." % (name, k_idx, art))
            continue
        try:
            wert = float(kop.get("wert_mm") or 0.0)
        except (TypeError, ValueError):
            fehler.append("%s, Kantenbearbeitung %d: Maß ist keine Zahl." % (name, k_idx))
            continue
        if wert <= 0:
            fehler.append("%s, Kantenbearbeitung %d: Radius bzw. Fasenmaß muss größer als 0 mm sein." % (name, k_idx))
        if not kop.get("kanten"):
            fehler.append("%s, Kantenbearbeitung %d: Keine Kante ausgewählt." % (name, k_idx))
    from sidecar.flaeche import features_pruefen

    fehler.extend(features_pruefen(teil.flaechen_features, name))
    return fehler


def eigenteil_sollgroesse(teil: Eigenteil) -> list[float] | None:
    """Außenmaß (Breite, Tiefe, Höhe) aus den hinzufügenden Formen oder einem importierten STL."""
    x0 = y0 = math.inf
    x1 = y1 = -math.inf
    if isinstance(teil.mesh_stl, dict) and len(teil.mesh_stl.get("bbox_mm") or []) == 6:
        bb = teil.mesh_stl["bbox_mm"]
        sk = teil.mesh_stl.get("skala") or [1.0, 1.0, 1.0]
        bx0, bx1 = float(bb[0]) * float(sk[0]), float(bb[3]) * float(sk[0])
        by0, by1 = float(bb[1]) * float(sk[1]), float(bb[4]) * float(sk[1])
        x0, y0 = min(x0, min(bx0, bx1)), min(y0, min(by0, by1))
        x1, y1 = max(x1, max(bx0, bx1)), max(y1, max(by0, by1))
    for form in teil.formen:
        if form.get("loch"):
            continue
        if dreh.hat_drehung(form.get("dreh3d")):
            bx0, by0, _z0, bx1, by1, _z1 = form_box3d(form, float(teil.hoehe_mm))
        else:
            bx0, by0, bx1, by1 = form_bbox(form)
        x0, y0, x1, y1 = min(x0, bx0), min(y0, by0), max(x1, bx1), max(y1, by1)
    pb = profil_bbox(teil)
    if pb:
        x0, y0, x1, y1 = min(x0, pb[0]), min(y0, pb[1]), max(x1, pb[2]), max(y1, pb[3])
    if x0 == math.inf:
        return None
    return [round(x1 - x0, 9), round(y1 - y0, 9), round(eigenteil_hoehe(teil), 9)]


def eigenteil_rechteck_mm(teil: Eigenteil) -> tuple[float, float, float, float] | None:
    """Belegte Fläche in der Schublade: x, y, Breite, Tiefe (nach Drehung). None, wenn nicht platziert."""
    if not teil.platziert:
        return None
    soll = eigenteil_sollgroesse(teil)
    if soll is None:
        return None
    breite, tiefe = soll[0], soll[1]
    if int(teil.drehung) % 180 == 90:
        breite, tiefe = tiefe, breite
    return (float(teil.x_mm), float(teil.y_mm), float(breite), float(tiefe))
