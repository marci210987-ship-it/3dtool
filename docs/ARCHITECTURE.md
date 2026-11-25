# Architektur: CAD Studio

**Stand:** CAD Studio 1.1 (`feature/cad-studio-1.1-ux`)

---

## 1. Systemüberblick

CAD Studio ist eine lokale Desktop-Anwendung ohne Cloud-Abhängigkeit. Sie besteht aus vier Schichten:

```
┌────────────────────────────────────────────────────────────────┐
│ Desktop-Shell: Tauri 2 (src-tauri/src/lib.rs)                  │
│ - Startet Python-Sidecar (127.0.0.1:47321) mit Session-Token   │
│ - Native Datei-Dialoge (rfd)                                   │
└───────────────────────────────┬────────────────────────────────┘
                                │ HTTP + JSON (X-CADStudio-Token)
┌───────────────────────────────▼────────────────────────────────┐
│ Frontend: React 18 + TypeScript + Three.js (ui/src/)           │
│ - App.tsx, projekt_mapper.ts, start_ansichten.tsx              │
│ - CAD-Workbench (zeichenblatt.tsx, grundkoerper.tsx,           │
│   lochkreis_panel.tsx, zeichnen.ts, bedingungen.tsx, felder.tsx)│
│ - 3D-Vorschau, Schnitt & Messen (ansicht3d.tsx, schnitt.ts)    │
│ - Spezial-Module (editor, ersatzteile, kabel, gehaeuse)        │
└───────────────────────────────┬────────────────────────────────┘
                                │ HTTP POST /api, GET /api/job, /datei
┌───────────────────────────────▼────────────────────────────────┐
│ Lokaler Dienst: Python-Sidecar (sidecar/server.py, engine.py)  │
│ - Origin-Whitelist & Token-Schutz, open_bambu                  │
│ - CadKernel-Schnittstelle & 3MF-Exporter (sidecar/cad_kernel/) │
│ - Planung (layout.py, autofill.py), Validierung (eigenteil.py) │
│ - Vorschau-Cache (OrderedDict) & unabhängige STL-Prüfung       │
└───────────────────────────────┬────────────────────────────────┘
                                │ TCP-Socket (127.0.0.1, JSON-Lines)
┌───────────────────────────────▼────────────────────────────────┐
│ CAD-Worker: FreeCADCmd 1.1.x (sidecar/fc_worker.py)            │
│ - OpenCASCADE (Part) & MeshPart über FreeCADCmd                │
│ - Grundkörper (Quader, Zylinder, Ring, Kugel, Kegel, Ellipse), │
│   Boolesche Ops (fuse/cut/common), Seitenbohrungen             │
│ - Hausraster 0.2-qs1 (geometry/hausraster/src)                 │
│ - B-Rep-Erzeugung, Tessellation, STL-, 3MF-, STEP- & FCStd-Exp.│
└────────────────────────────────────────────────────────────────┘
```

## 2. Koordinatensysteme und Einheiten

- **Einheit:** Durchgängig Millimeter (`mm`), Winkel in Grad (`°`), Volumen in `mm³`.
- **Modellkoordinaten (Sidecar & FreeCAD):** Rechtshändig, `+X` rechts, `+Y` nach hinten, `+Z` nach oben. Druckfertige Bauteile liegen mit `ZMin = 0` auf dem Druckbett.
- **2D-Zeichenblatt (`ui/src/zeichenblatt.tsx`):** SVG-Y (nach unten) wird beim Einlesen über `H - p.y` in Modell-Y (nach hinten) umgerechnet.
- **3D-Ansicht (`ui/src/ansicht3d.tsx`):** Die Modellgruppe ist um `-90°` um X rotiert (`gruppe.rotation.x = -Math.PI / 2`), sodass Modell-Z in Three.js nach oben (`+Y`) zeigt. Mehrere Körper werden zur Inspektion über `versaetze()` entlang X nebeneinander gelegt.

## 3. Verbindliche Quelle für Geometrie & Validierung

- **Geometrische Wahrheit (B-Rep, Volumen, Bounding-Box):** Liegt im Python-Sidecar bzw. `FreeCADCmd` (`fc_worker.py` mit `optimalBoundingBox()`).
- **Vorschau vs. Export:** Sowohl die 3D-Vorschau (`vorschau_bauen` → `vorschau_netze`) als auch der finale Export (`generiere` → `baue_teil`) verwenden dieselbe `_shapes_fuer()`-Pipeline im Worker.
- **Export-Freigabe:** Ein Export gilt nur dann als erfolgreich (`ok: true`), wenn:
  1. die Solid-Prüfung (`isValid()`, genau 1 Solid, Volumen `> 1 mm³`, Bauraum `≤ 256 mm`) besteht,
  2. die FreeCAD-Mesh-Prüfung (`isSolid`, keine Nicht-Mannigfaltigkeiten, keine Selbstschnitte) besteht,
  3. die unabhängige Python-STL-Prüfung (`sidecar/stlcheck.py`) geschlossene, konsistent orientierte Dreiecke bestätigt,
  4. die geschriebene `.FCStd`-Datei in derselben Sitzung wieder geladen und als gültiger Körper verifiziert wird.

## 4. Fehlerbehandlung & Lifecycle

- **`FreeCADSession` (`sidecar/engine.py`):** Implementiert `__enter__`/`__exit__`, überwacht den Subprozess, liest Logs über einen Daemon-Thread und schließt in `close()` deterministisch Socket, `makefile`-Stream, Prozess-Pipes (`stdin`, `stdout`, `stderr`) sowie das temporäre Portfile. Bei Timeout oder unerwartetem Verbindungsabbruch werden strukturierte deutsche Fehlermeldungen inklusive der letzten Worker-Logzeilen zurückgegeben.
- **Frontend-API (`ui/src/api.ts`):** Erneuert bei `HTTP 403` (z. B. nach Sidecar-Neustart) einmalig das Sitzungstoken und extrahiert strukturierte Server-Fehlermeldungen.
