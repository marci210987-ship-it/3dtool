# -*- coding: utf-8 -*-
"""Geometrische Testmatrix der Sackloch-Prüfung (Prüfcode seit 0.9.4-beta.8 abgeschaltet, aber erhalten und hier weiter getestet) (läuft nativ in FreeCADCmd, Gruppe NATIVE_MODULES).

Jeder Fall wird auf drei Wegen bewertet:
  1. erwartet: aus der Konstruktion des Falls (z. B. „Tasche unter dem Lochboden“ = Durchbruch),
  2. Orakel: unabhängiges Punktraster mit `isInside` am fertigen Körper (Boden-Raster und Spaltenfolge Material → Leerraum
     an der Lochwand, ohne Boolesche Operationen und ohne `_sack_pruefen`),
  3. Prüfung: `fc_worker._sack_pruefen` (das produktive Verfahren).
Alle drei müssen übereinstimmen. Zusätzlich dieselben Fälle gedreht und ins Negative verschoben, als STEP und als STL
(Netz → Volumenkörper) neu eingelesen. Ergebnisse und Zeiten gehen nach `BETA7_QA_OUTPUT/sackloch-matrix-native.json`.
"""

import json
import math
import os
import tempfile
import time
import unittest
from pathlib import Path

try:
    import FreeCAD as App
    import Part

    MIT_FREECAD = True
except ImportError:
    MIT_FREECAD = False

V = App.Vector if MIT_FREECAD else None


def cyl(x, y, z, r, laenge, richtung=(0, 0, 1)):
    return Part.makeCylinder(r, laenge, V(x, y, z), V(*richtung))


def box(b, t, h, x=0.0, y=0.0, z=0.0):
    return Part.makeBox(b, t, h, V(x, y, z))


def fall_loch(x=20.0, y=15.0, z0=3.0, r=1.25, laenge=8.0):
    """Lochwerkzeug und Achse (Lochboden → Öffnung) in +Z."""
    return cyl(x, y, z0, r, laenge), [[x, y, z0], [x, y, z0 + laenge]], (x, y, z0, r, laenge)


def orakel(F, achse, r, laenge):
    """Unabhängiges Raster: Boden intakt und Wandspalten ohne Hinterschnitt. True = Sackloch intakt."""
    boden = V(*achse[0])
    aus = V(*achse[1]) - boden
    aus.normalize()
    # zwei zur Achse senkrechte Einheitsvektoren
    hilf = V(1, 0, 0) if abs(aus.x) < 0.9 else V(0, 1, 0)
    e1 = aus.cross(hilf)
    e1.normalize()
    e2 = aus.cross(e1)
    e2.normalize()

    def innen(p):
        return F.isInside(p, 1e-9, False)

    # Boden: Scheibenraster dicht unter der Bodenfläche
    for rr in (0.0, 0.35 * r, 0.7 * r, 0.97 * r):
        for k in range(0, 1 if rr == 0.0 else 16):
            w = 2 * math.pi * k / 16
            p = boden - aus * 1e-4 + e1 * (rr * math.cos(w)) + e2 * (rr * math.sin(w))
            if not innen(p):
                return False
    # Wand: je Winkel von unten nach oben Material*, danach nur noch Leerraum
    for k in range(16):
        w = 2 * math.pi * k / 16
        rad = r + 3e-5
        leer_gesehen = False
        for i in range(0, 81):
            s = 1e-4 + (laenge - 1e-4) * i / 80.0
            p = boden + aus * s + e1 * (rad * math.cos(w)) + e2 * (rad * math.sin(w))
            m = innen(p)
            if i == 0 and not m:
                return False
            if not m:
                leer_gesehen = True
            elif leer_gesehen:
                return False
    return True


def transformieren(F, T, achse, plc):
    F2, T2 = F.copy(), T.copy()
    F2.Placement = plc.multiply(F2.Placement)
    T2.Placement = plc.multiply(T2.Placement)
    a2 = [list(plc.multVec(V(*p))) for p in achse]
    return F2, T2, a2


def stl_solid(F):
    import Mesh
    import MeshPart

    from sidecar.fc_worker import _mesh_stl_zu_solid
    import base64

    m = MeshPart.meshFromShape(Shape=F, LinearDeflection=0.001, AngularDeflection=0.05)
    fd, name = tempfile.mkstemp(suffix=".stl")
    os.close(fd)
    try:
        m.write(name)
        raw = Path(name).read_bytes()
    finally:
        os.unlink(name)
    return _mesh_stl_zu_solid({"stl_b64": base64.b64encode(raw).decode("ascii")}, App, Part, Mesh)


def faelle():
    """(Name, Körper F nach allen Operationen, Werkzeug T, Achse, r, Länge, erwartet intakt)."""
    liste = []
    basis = lambda: box(40, 30, 8)  # noqa: E731
    T, ax, (x, y, z0, r, L) = fall_loch()

    def add(name, F, erwartet, T=T, ax=ax, r=r, L=L):
        liste.append((name, F, T, ax, r, L, erwartet))

    # --- gültig -------------------------------------------------------------------------------------------------
    add("Normales Sackloch", basis().cut(T), True)
    add("Konzentrische Senkung (vor/nach gleich)", basis().cut(cyl(x, y, 7.0, 2.5, 2)).cut(T), True)
    add("Versetzte Senkung", basis().cut(cyl(x + 1.2, y - 0.4, 6.5, 2.2, 3)).cut(T), True)
    add("Planschnitt der Oberseite", basis().cut(box(44, 34, 2, -2, -2, 6.5)).cut(T), True)
    add("Lokale flache Bearbeitung am Eintritt", basis().cut(box(9, 4, 1.5, x - 4.5, y - 2, 6.5)).cut(T), True)
    add("Stufe neben dem Loch (offene Tasche, Boden höher als Lochboden)", basis().cut(box(8, 30, 3, 20, 0, 5)).cut(T), True)
    pts = [V(0, 0, 0), V(30, 0, 0), V(30, 0, 70), V(0, 0, 8)]
    rampe = Part.Face(Part.makePolygon(pts + pts[:1])).extrude(V(0, 20, 0))
    tr, axr, _ = fall_loch(15, 10, 30, 1.0, 20)
    add("Steile Eintrittsfläche (Rampe 64 %)", rampe.cut(tr), True, tr, axr, 1.0, 20)
    # gekrümmte Eintrittsflächen
    zyl = cyl(0, 0, 0, 12, 40, (1, 0, 0))
    tz, axz, _ = fall_loch(20, 0, 6, 1.25, 10)
    add("Gekrümmte Eintrittsfläche (Zylinder)", zyl.cut(tz), True, tz, axz, 1.25, 10)
    kugel = Part.makeSphere(12)
    tk, axk, _ = fall_loch(0, 0, 6, 1.0, 10)
    add("Gekrümmte Eintrittsfläche (Kugel)", kugel.cut(tk), True, tk, axk, 1.0, 10)
    # dünne Böden
    for dick in (0.05, 0.003, 0.0005):
        td, axd, _ = fall_loch(20, 15, dick, 1.25, 9.0 - dick)
        add("Dünner Boden %s mm" % dick, basis().cut(td), True, td, axd, 1.25, 9.0 - dick)
    # Nachbarn
    add("Tasche knapp neben der Wand (0,02 mm)", basis().cut(box(6, 6, 4, x + r + 0.02, y - 3, 0)).cut(T), True)
    add("Innerer Hohlraum mit 0,05 mm Wand", basis().cut(box(3, 3, 3, x + r + 0.05, y - 1.5, 3.5)).cut(T), True)
    add("Nachbarbohrung tangential", basis().cut(cyl(x + 2 * r, y, 3, r, 8)).cut(T), True)
    # klein / groß
    tkl, axkl, _ = fall_loch(0.25, 0.25, 0.1, 0.03, 0.3)
    add("Sehr kleines Teil (0,5 × 0,5 × 0,3 mm)", box(0.5, 0.5, 0.3).cut(tkl), True, tkl, axkl, 0.03, 0.3)
    tgr, axgr, _ = fall_loch(150, 125, 119.9433, 0.0285, 1.0567)
    add("Großes Teil, Ø 0,057 mm", box(300, 250, 120).cut(tgr), True, tgr, axgr, 0.0285, 1.0567)

    # --- ungültig -----------------------------------------------------------------------------------------------
    add("Tasche unter dem Loch, versetzt", basis().cut(box(4, 5, 4, x + 0.5, y - 2, 0)).cut(T), False)
    add("Gegenbohrung von unten, koaxial (B6-03)", basis().cut(cyl(x, y, 0, 3.2, 3.5)).cut(T), False)
    add("Gegenbohrung von unten, exzentrisch", basis().cut(cyl(x + 1.5, y, 0, 2, 4)).cut(T), False)
    add("Innerer Hohlraum an der Wand, Hinterschnitt", basis().cut(box(3, 3, 2, x + r - 0.5, y - 1.5, 3.5)).cut(T), False)
    add("Querbohrung durch die Wand", basis().cut(cyl(x, 0, 4.5, 0.8, 16, (0, 1, 0))).cut(T), False)
    add("Nachbarloch von unten, überlappt die Wand", basis().cut(cyl(x + 1.8, y, 0, 1.0, 5)).cut(T), False)
    add("Mehrere Ausschnitte unter dem Boden (Vereinigung)", basis().cut(box(2.2, 4, 4, x - 1.3, y - 2, 0)).cut(box(2.2, 4, 4, x - 0.1, y - 2, 0)).cut(T), False)
    ty, axy, _ = fall_loch(0.8, 15, 3, 1.25, 8)
    add("Loch ragt über die Kante (Überhang)", basis().cut(ty), False, ty, axy, 1.25, 8)
    tg, axg, _ = fall_loch(20, 15, 0, 1.25, 11)
    add("Tiefe gleich Materialdicke", basis().cut(tg), False, tg, axg, 1.25, 11)
    tg2, axg2, _ = fall_loch(20, 15, -1.5, 1.25, 12.5)
    add("Tiefe größer als Materialdicke", basis().cut(tg2), False, tg2, axg2, 1.25, 12.5)
    return liste


@unittest.skipUnless(MIT_FREECAD, "läuft nativ in FreeCADCmd")
class SacklochMatrix(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from sidecar import fc_worker

        cls.w = fc_worker
        cls.zeilen = []

    @classmethod
    def tearDownClass(cls):
        ziel = os.environ.get("BETA7_QA_OUTPUT")
        if ziel and cls.zeilen:
            Path(ziel).mkdir(parents=True, exist_ok=True)
            (Path(ziel) / "sackloch-matrix-native.json").write_text(json.dumps(cls.zeilen, ensure_ascii=False, indent=1), encoding="utf-8")

    def _bewerten(self, variante, name, F, T, achse, r, L, erwartet):
        t0 = time.perf_counter()
        grund = self.w._sack_pruefen(F, T, achse, netz=(variante == "STL-Import"))
        dauer = time.perf_counter() - t0
        pruefung = grund is None
        okorakel = orakel(F, achse, r, L)
        self.zeilen.append({"variante": variante, "fall": name, "erwartet_intakt": erwartet, "pruefung_intakt": pruefung,
                            "orakel_intakt": okorakel, "dauer_s": round(dauer, 4), "volumen_mm3": F.Volume})
        self.assertEqual(okorakel, erwartet, "%s [%s]: Orakel %s ≠ erwartet %s" % (name, variante, okorakel, erwartet))
        self.assertEqual(pruefung, erwartet, "%s [%s]: Prüfung %s ≠ erwartet %s" % (name, variante, pruefung, erwartet))

    def test_matrix_gerade(self):
        for name, F, T, ax, r, L, erwartet in faelle():
            self._bewerten("gerade", name, F, T, ax, r, L, erwartet)

    def test_matrix_gedreht_und_verschoben(self):
        plc = App.Placement(V(-13.0, 7.5, -21.0), App.Rotation(V(1, 2, 0.5), 37))
        for name, F, T, ax, r, L, erwartet in faelle():
            if "Großes Teil" in name:
                continue
            F2, T2, a2 = transformieren(F, T, ax, plc)
            self._bewerten("gedreht+negatives Z", name, F2, T2, a2, r, L, erwartet)

    def test_matrix_step_neu_eingelesen(self):
        with tempfile.TemporaryDirectory() as tmp:
            for i, (name, F, T, ax, r, L, erwartet) in enumerate(faelle()):
                if "Großes Teil" in name:
                    continue
                pfad = str(Path(tmp) / ("f%d.step" % i))
                F.exportStep(pfad)
                F2 = Part.read(pfad)
                self._bewerten("STEP-Import", name, F2, T, ax, r, L, erwartet)

    def test_matrix_stl_netz_als_volumenkoerper(self):
        # Netze nähern Rundungen an: nur Fälle mit großen Wandabständen und Böden ≥ 0,05 mm, Werkzeug mit passender Näherung
        for name, F, T, ax, r, L, erwartet in faelle():
            if any(k in name for k in ("Großes Teil", "Sehr kleines", "Dünner Boden 0.003", "Dünner Boden 0.0005", "0,02 mm", "0,05 mm Wand", "tangential", "Kugel", "Zylinder")):
                continue
            F2 = stl_solid(F)
            self._bewerten("STL-Import", name, F2, T, ax, r, L, erwartet)


if __name__ == "__main__":
    unittest.main()
