"""Independent geometry checks. Run in FreeCADCmd from the repository root."""
import json
import math
import os
from pathlib import Path

import FreeCAD as App
import Part

from sidecar.eigenteil import Eigenteil, eigenteil_pruefen
from sidecar.fc_worker import FormFehler, _form_koerper, _formen_abziehen
from sidecar.flaeche import kontur_pruefen


def cut_cases():
    results = []
    for b, t, h in [(2, 2, 2), (100, 100, 10), (250, 250, 250)]:
        base = Part.makeBox(b, t, h)
        for edge in (0.05, 0.051):
            for name, xyz, penetration in [
                ("innen", (1, 1, h - edge), edge),
                ("Teilüberlappung", (1, 1, h - 0.001), 0.001),
                ("Flächenkontakt", (1, 1, h), 0),
                ("Kantenkontakt", (b, 1, h), 0),
                ("Punktkontakt", (b, t, h), 0),
                ("getrennt", (1, 1, h + 0.001), 0),
            ]:
                tool = Part.makeBox(edge, edge, edge, App.Vector(*xyz))
                expected = edge * edge * penetration
                try:
                    result = _formen_abziehen(base, [(tool, False, {"typ": "rechteck", "_nr": 2})])
                except FormFehler as exc:
                    assert expected == 0 and "berührt den Körper nicht" in str(exc), (name, expected, str(exc))
                    actual = 0.0
                else:
                    assert expected > 0 and result.isValid() and len(result.Solids) == 1, name
                    actual = base.Volume - result.Volume
                    assert math.isclose(actual, expected, abs_tol=1e-8), (name, expected, actual)
                results.append({"grundkoerper_mm3": b*t*h, "kante_mm": edge, "fall": name,
                                "soll_mm3": expected, "ist_mm3": actual})
    return results


def diameter_cases():
    results = []
    for d in (0.049, 0.05, 0.051):
        r = d / 2
        for name, form in {
            "Zylinder": {"typ": "kreis", "r": r, "h_mm": 5},
            "Kugel": {"typ": "kugel", "r": r},
            "Kegel unten": {"typ": "kegel", "r": r, "r2": 0, "h_mm": 5},
            "Kegel oben": {"typ": "kegel", "r": 3, "r2": r, "h_mm": 5},
            "Ellipse X": {"typ": "ellipse", "rx": r, "ry": 2, "h_mm": 5},
            "Ellipse Y": {"typ": "ellipse", "rx": 2, "ry": r, "h_mm": 5},
            "Bohrung": {"typ": "kreis", "r": r, "loch": True},
        }.items():
            base = [{"typ": "rechteck", "x": 0, "y": 0, "b": 10, "t": 10, "loch": False}] if name == "Bohrung" else []
            solid = {"x": 5, "y": 5, "loch": False, **form}
            project_part = Eigenteil(id="E1", name=name, hoehe_mm=5, formen=base + [solid])
            errors = eigenteil_pruefen(project_part)
            if name != "Kegel oben":
                assert bool(errors) == (d < 0.05), (name, d, errors)
            row = {"form": name, "mass_mm": d, "fehler": errors}
            if not errors:
                shape = _form_koerper(solid, 0, 5, 0)
                assert shape.isValid() and len(shape.Solids) == 1, (name, d)
                box = shape.optimalBoundingBox()
                if name == "Kegel oben":
                    top = [edge for edge in shape.Edges if abs(edge.BoundBox.ZMin - 5) < 1e-8]
                    actual = top[0].Length / math.pi
                elif name == "Ellipse Y":
                    actual = box.YLength
                else:
                    actual = box.XLength
                assert math.isclose(actual, d, abs_tol=1e-7), (name, actual, d)
                row["native_mm"] = actual
                if name == "Bohrung":
                    base_shape = Part.makeBox(10, 10, 5)
                    cut = _formen_abziehen(base_shape, [(shape, False, solid)])
                    assert math.isclose(base_shape.Volume - cut.Volume, math.pi * r*r * 5, abs_tol=1e-8)
            results.append(row)
        errors = kontur_pruefen({"typ": "rechteck", "x": 0, "y": 0, "b": d, "t": 2}, "Kontur")
        assert bool(errors) == (d < 0.05)
        if errors:
            assert "0,05 mm" in errors[0] and "0.1 mm" not in errors[0]
        results.append({"form": "Flächenkontur", "mass_mm": d, "fehler": errors})
    return results


if __name__ == "__main__":
    target = Path(os.environ["CADSTUDIO_QA_OUTPUT"]) / "beta2-native.json"
    result = {"ausschnitte": cut_cases(), "grenzwerte": diameter_cases()}
    target.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
