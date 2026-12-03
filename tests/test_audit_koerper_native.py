# -*- coding: utf-8 -*-
"""Funktionsaudit beta.10: Grundformen × Bohrungsarten × Lage, nativ in FreeCADCmd (Gruppe NATIVE_MODULES).

Der Sollkörper entsteht unabhängig vom Produkt mit FreeCAD-Primitiven (makeBox, makeCylinder, makeCone, makeSphere, Ellipse, Polygon)
und Booleschen Operationen; verglichen werden das STEP-Volumen (1e-4 mm³), Gültigkeit, ein Solid und Materialproben (`isInside`) an der
Bohrungsachse: Öffnung oben, Lochboden an der richtigen Stelle, Restmaterial darunter, Material neben dem Loch. Ein Volumen allein
genügt nicht, daher die Proben. Kontexte: lokal angehoben, global verschoben, Z-gedreht.
"""

import math
import tempfile
import unittest
from pathlib import Path

try:
    import FreeCAD as App
    import Part

    MIT_FREECAD = True
except ImportError:
    MIT_FREECAD = False

V = App.Vector if MIT_FREECAD else None
R = 1.25  # Bohrung Ø 2,5 mm


def koerper(form):
    """Unabhängiger Sollkörper einer Materialform (FreeCAD-Primitive)."""
    z, h = form.get("z_mm", 0.0), form.get("h_mm")
    t = form["typ"]
    if t == "rechteck":
        return Part.makeBox(form["b"], form["t"], h, V(form["x"], form["y"], z))
    if t == "kreis":
        return Part.makeCylinder(form["r"], h, V(form["x"], form["y"], z))
    if t == "kegel":
        return Part.makeCone(form["r"], form["r2"], h, V(form["x"], form["y"], z))
    if t == "kugel":
        return Part.makeSphere(form["r"], V(form["x"], form["y"], z + form["r"]))
    if t == "ellipse":
        kontur = Part.Ellipse(V(form["x"], form["y"], 0), form["rx"], form["ry"]).toShape()
        return Part.Face(Part.Wire(kontur)).extrude(V(0, 0, h)).translated(V(0, 0, z))
    if t == "polygon":
        pts = [V(p[0], p[1], 0) for p in form["punkte"]]
        return Part.Face(Part.makePolygon(pts + pts[:1])).extrude(V(0, 0, h)).translated(V(0, 0, z))
    raise ValueError(t)


def oberkante(form):
    return form.get("z_mm", 0.0) + (2 * form["r"] if form["typ"] == "kugel" else form["h_mm"])


def mitte(form):
    if form["typ"] == "rechteck":
        return form["x"] + form["b"] / 2, form["y"] + form["t"] / 2
    if form["typ"] == "polygon":
        xs, ys = [p[0] for p in form["punkte"]], [p[1] for p in form["punkte"]]
        return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    return form["x"], form["y"]


FORMEN = {
    "rechteck": {"typ": "rechteck", "x": 5, "y": 8, "b": 30, "t": 20, "h_mm": 8, "loch": False},
    "kreis": {"typ": "kreis", "x": 20, "y": 20, "r": 12, "h_mm": 8, "loch": False},
    "ellipse": {"typ": "ellipse", "x": 25, "y": 18, "rx": 14, "ry": 9, "h_mm": 8, "loch": False},
    "kegel": {"typ": "kegel", "x": 20, "y": 20, "r": 14, "r2": 6, "h_mm": 8, "loch": False},
    "kugel": {"typ": "kugel", "x": 20, "y": 20, "r": 10, "loch": False},
    "polygon": {"typ": "polygon", "punkte": [[0, 0], [30, 0], [30, 14], [14, 14], [14, 24], [0, 24]], "h_mm": 8, "loch": False},
}


@unittest.skipUnless(MIT_FREECAD, "läuft nativ in FreeCADCmd")
class KoerperAudit(unittest.TestCase):
    def _export(self, formen, hoehe=8.0, **teil):
        from sidecar.engine import generiere
        from sidecar.layout import Projekt

        projekt = {"format": "cadstudio.projekt", "version": 2, "name": "Audit", "nur_eigene": True,
                   "eigene": [{"id": "E1", "name": "Teil", "hoehe_mm": hoehe, "boden_mm": 0, "anzahl": 1, "formen": formen, **teil}]}
        with tempfile.TemporaryDirectory() as tmp:
            res = generiere(Projekt.from_dict(projekt), Path(tmp) / "export")
            self.assertTrue(res["ok"], res.get("fehler"))
            d = res["teile"][0]["dateien"][0]
            shape = Part.read(d["step"])
            self.assertTrue(shape.isValid() and len(shape.Solids) == 1)
            return shape, d

    def _soll(self, material, werkzeuge):
        k = None
        for f in material:
            kf = koerper(f)
            k = kf if k is None else k.fuse(kf)
        for w in werkzeuge:
            k = k.cut(w)
        return k

    def test_jede_grundform_mit_durchgangs_und_sackloch_in_drei_lagen(self):
        for name, basis in FORMEN.items():
            for z in (0.0, 2.5):
                form = dict(basis, **({"z_mm": z} if z else {}))
                top = oberkante(form)
                cx, cy = mitte(form)
                # Bohrung neben der Mitte (bei Kegel/Kugel/Ellipse liegt der Punkt sicher im Körper); Polygon: im breiten Teil
                x, y = (cx + 3.0, cy) if name != "polygon" else (22.0, 7.0)
                tiefe = 2.6
                sack = {"typ": "kreis", "x": x, "y": y, "r": R, "loch": True, "sackloch": True, "z_mm": round(top - tiefe, 9), "h_mm": tiefe + 1.0}
                durch = {"typ": "kreis", "x": x + 6.0, "y": y, "r": R, "loch": True}
                if name == "polygon":
                    durch["x"], durch["y"] = 8.0, 7.0
                if name == "kugel":
                    durch["x"], durch["y"] = cx - 3.0, cy
                shape, _ = self._export([form, sack, durch], hoehe=8.0)
                z0 = form.get("z_mm", 0.0)
                tool_sack = Part.makeCylinder(R, tiefe + 1.0, V(x, y, top - tiefe))
                tool_durch = Part.makeCylinder(R, 40.0, V(durch["x"], durch["y"], -5.0))
                soll = self._soll([form], [tool_sack, tool_durch])
                self.assertAlmostEqual(shape.Volume, soll.Volume, delta=max(1e-4, 1e-6 * soll.Volume), msg="%s z=%s" % (name, z))  # relativ 1e-6: STEP-Rundung an Kegelflächen
                # Der Export legt den Körper auf den Nullpunkt: Verschiebung aus den Hüllen (Volumen stimmt bereits überein)
                sb, qb = shape.BoundBox, soll.BoundBox
                off = V(sb.XMin - qb.XMin, sb.YMin - qb.YMin, sb.ZMin - qb.ZMin)

                def innen(px, py, pz):
                    return shape.isInside(V(px, py, pz) + off, 1e-9, False)

                # Materialproben: Sackloch offen oben, geschlossen darunter; Durchgang offen
                if name != "kugel":  # an der Kugel liegt der Pol nur in der Mitte
                    self.assertFalse(innen(x, y, top - tiefe + 0.01), "%s: Lochboden zu hoch" % name)
                    self.assertTrue(innen(x, y, top - tiefe - 0.01), "%s: Restboden fehlt" % name)
                    self.assertTrue(innen(x + R + 0.05, y, top - tiefe / 2), "%s: Wand neben dem Loch" % name)
                self.assertFalse(innen(durch["x"], durch["y"], z0 + 1.0), "%s: Durchgang geschlossen" % name)

    def test_kontexte_global_verschoben_und_gedreht_aendern_nichts_am_ergebnis(self):
        form = dict(FORMEN["ellipse"], z_mm=2.5)
        top = oberkante(form)
        sack = {"typ": "kreis", "x": 28.0, "y": 18.0, "r": R, "loch": True, "sackloch": True, "z_mm": round(top - 3.1, 9), "h_mm": 4.1}
        ref, _ = self._export([form, sack])
        for kontext in ({"x_mm": 30.0, "y_mm": -12.0, "z_mm": 4.0}, {"drehung": 37.0},
                        {"dreh3d": {"schritte": [{"art": "euler", "x": 15, "y": -20, "z": 55, "drehpunkt": "mitte"}]}}):
            shape, _ = self._export([form, sack], **kontext)
            self.assertAlmostEqual(shape.Volume, ref.Volume, delta=1e-6, msg=str(kontext))
            self.assertEqual(len(shape.Solids), 1)

    def test_gestapelte_formen_loch_in_der_oberen_form_bis_zum_restboden(self):
        unten = dict(FORMEN["rechteck"], b=60, t=40, h_mm=6)
        oben = dict(FORMEN["kreis"], x=30, y=20, r=9, z_mm=6, h_mm=7)
        tiefe = 3.3
        sack = {"typ": "kreis", "x": 30, "y": 20, "r": R, "loch": True, "sackloch": True, "z_mm": round(13 - tiefe, 9), "h_mm": tiefe + 1}
        shape, _ = self._export([unten, oben, sack])
        soll = self._soll([unten, oben], [Part.makeCylinder(R, tiefe + 1, V(30, 20, 13 - tiefe))])
        self.assertAlmostEqual(shape.Volume, soll.Volume, delta=1e-4)
        sb, qb = shape.BoundBox, soll.BoundBox
        off = V(sb.XMin - qb.XMin, sb.YMin - qb.YMin, sb.ZMin - qb.ZMin)
        self.assertTrue(shape.isInside(V(30, 20, 13 - tiefe - 0.01) + off, 1e-9, False))
        self.assertFalse(shape.isInside(V(30, 20, 13 - tiefe + 0.01) + off, 1e-9, False))

    def test_text_gravur_in_angehobener_platte_tiefe_von_der_oberkante(self):
        # Text ist eine Pixelschrift: geprüft wird nur, dass die Gravur im Material liegt (Volumenabnahme) und der Körper gültig bleibt
        platte = {"typ": "rechteck", "x": 0, "y": 0, "b": 40, "t": 20, "h_mm": 4, "z_mm": 2.0, "loch": False}
        ohne, _ = self._export([platte])
        gravur = {"typ": "text", "x": 3, "y": 5, "text": "A1", "schrift_mm": 8, "loch": True, "z_mm": 5.4, "h_mm": 1.6}
        shape, _ = self._export([platte, gravur])
        self.assertLess(shape.Volume, ohne.Volume - 1.0)
        self.assertEqual(len(shape.Solids), 1)


if __name__ == "__main__":
    unittest.main()
