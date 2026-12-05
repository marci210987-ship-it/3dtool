# -*- coding: utf-8 -*-
"""Reiner Python-3MF-Exporter und -Validator (Millimeter-Einheit, Bambu-Studio-kompatibel)."""

from __future__ import annotations

import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

_NS_MODEL = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
_CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
"""
_RELS = """<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2015/02/3dmodel"/>
</Relationships>
"""


def _koordinate(wert: float) -> str:
    """Koordinate mit 1 nm Auflösung (6 Nachkommastellen, ohne überflüssige Nullen)."""
    text = ("%.6f" % float(wert)).rstrip("0").rstrip(".")
    return "0" if text in ("", "-0") else text


def schreibe_3mf(
    pfad: str | Path,
    teile: list[tuple[str, list[tuple[float, float, float]], list[tuple[int, int, int]]]],
) -> Path:
    """Schreibt eine 3MF-Datei mit unit='millimeter'. teile: [(name, vertices, triangles)]."""
    ziel = Path(pfad)
    ziel.parent.mkdir(parents=True, exist_ok=True)
    model = ET.Element("model", {"unit": "millimeter", "xml:lang": "de-DE", "xmlns": _NS_MODEL})
    ET.SubElement(model, "metadata", {"name": "Application"}).text = "CAD Studio"
    resources = ET.SubElement(model, "resources")
    build = ET.SubElement(model, "build")

    for obj_id, (name, punkte, dreiecke) in enumerate(teile, 1):
        obj = ET.SubElement(resources, "object", {"id": str(obj_id), "type": "model", "name": str(name)})
        mesh = ET.SubElement(obj, "mesh")
        verts_el = ET.SubElement(mesh, "vertices")
        for x, y, z in punkte:
            ET.SubElement(verts_el, "vertex", {"x": _koordinate(x), "y": _koordinate(y), "z": _koordinate(z)})
        tris_el = ET.SubElement(mesh, "triangles")
        for a, b, c in dreiecke:
            ET.SubElement(tris_el, "triangle", {"v1": str(a), "v2": str(b), "v3": str(c)})
        ET.SubElement(build, "item", {"objectid": str(obj_id)})

    xml_bytes = b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(model, encoding="utf-8")
    with zipfile.ZipFile(ziel, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", _CONTENT_TYPES.encode("utf-8"))
        zf.writestr("_rels/.rels", _RELS.encode("utf-8"))
        zf.writestr("3D/3dmodel.model", xml_bytes)
    return ziel


def pruefe_3mf(pfad: str | Path) -> dict:
    """Prüft, ob eine 3MF-Datei gültig, in Millimetern und nicht leer ist."""
    p = Path(pfad)
    if not p.is_file():
        return {"ok": False, "fehler": "3MF-Datei fehlt."}
    try:
        with zipfile.ZipFile(p, "r") as zf:
            names = set(zf.namelist())
            if "3D/3dmodel.model" not in names or "[Content_Types].xml" not in names:
                return {"ok": False, "fehler": "3MF-Archiv ist unvollständig."}
            root = ET.fromstring(zf.read("3D/3dmodel.model"))
    except Exception as exc:
        return {"ok": False, "fehler": f"3MF nicht lesbar: {exc}"}
    unit = root.attrib.get("unit")
    if unit != "millimeter":
        return {"ok": False, "fehler": f"Unerwartete 3MF-Einheit: {unit}"}
    ns = {"m": _NS_MODEL}
    verts = root.findall(".//m:vertex", ns)
    tris = root.findall(".//m:triangle", ns)
    if not verts or len(tris) < 4:
        return {"ok": False, "fehler": "3MF enthält keine gültige Geometrie."}
    return {"ok": True, "unit": unit, "punkte": len(verts), "dreiecke": len(tris)}
