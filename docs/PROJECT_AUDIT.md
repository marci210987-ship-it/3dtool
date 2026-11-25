# Projekt-Audit: CAD Studio (`3dtool`)

**Stand:** 25. November 2026  
**Repository:** `https://github.com/marci210987-ship-it/3dtool.git` (Branch: `main`, Commit `d48a2f7`, Version `0.6.0`)  
**Zielsetzung:** Bestandsaufnahme des bestehenden 3D-CAD-Projekts als Grundlage für die Weiterentwicklung zu einem stabilen, intuitiven und maßgenauen Konstruktionsprogramm für den 3D-Druck (einfacher bedienbar als FreeCAD, Fokus auf Hobbyanwender).

---

## 1. Aktueller Projektstand

CAD Studio `0.6.0` ist eine funktionsfähige Windows-Desktop-Anwendung (Tauri 2 + React/TypeScript + Python-Sidecar), die für geometrische Berechnungen und Exporte einen extern installierten **FreeCAD 1.1.x (`FreeCADCmd.exe`)**-Prozess steuert. Das Projekt ist primär auf den Bambu Lab P2S (Bauraum `256 × 256 × 256 mm`) und das Gridfinity-kompatible System **Hausraster 0.2-qs1** (`42 mm` Raster, `7 mm` Höhenstufe) ausgerichtet.

### Funktionsübersicht nach Reifegrad

| Bereich | Status | Bewertung |
|---|---|---|
| **Schubladen-Konfigurator** | **Funktionierend** | Rasterplanung (`hausraster_plan`), Grundplatten, Boxen, Bestecksortierer, Verbinder, Rastclip, Auto-Bestückung (`autofill.py`), Stückliste (JSON/CSV) & Montageplan (SVG/HTML/PNG/PDF). Geometrisch mit FreeCAD getestet. |
| **Eigene Teile zeichnen** | **Funktionierend (2.5D)** | Rechteck (mit Eckenradius/Drehung), Kreis, Polygon (mit Eckenradius), 5×7-Pixelschrift, Löcher/Taschen, Senkungen/Gegenbohrungen/Sechskant, Keil/Rampe, Schräge (Loft), Seitenlöcher, Drehprofil, SVG/DXF-Import, Muster/Spiegeln, gerichtete Skizzenbedingungen. |
| **Ersatzteil-Generator** | **Funktionierend** | 8 parametrische Generatoren (Kabelclip, Distanzhülse, Unterlegscheibe, Wandhaken, Möbelfuß, Drehknopf inkl. D-Welle, Stopfen, Winkel). |
| **Kabelmanagement** | **Funktionierend** | 5 Systemteile (Kanal + Deckel, 90°-Ecke, Endkappe, Wandhalter, Auslass), automatische Teilung ≤ 250 mm und geometrische Passungsprüfung (`passung_geometrisch`). |
| **Elektronikgehäuse** | **Funktionierend** | Korpus, Schraub-/Schiebedeckel, Stützen (Pi 4, Pi 5, Arduino Uno R3, eigene), Wandöffnungen, Lüftungsschlitze, Wandlaschen, geometrische Passungs- und Fluchtungsprüfung. |
| **3D-Ansicht (`ansicht3d.tsx`)** | **Unvollständig für CAD** | Three.js-Vorschau mit OrbitControls, Blick-Presets, Schnittebene, Punkt-zu-Punkt-Messung (inkl. Vertex-Fang) und Druckausrichtungs-Tabelle. Keine interaktive 3D-Bearbeitung, kein Flächen-/Kanten-Picking für Operationen, keine Baugruppen-Lagedarstellung (Teile liegen nur entlang X nebeneinander). |
| **Parametrische FCStd-Bearbeitung** | **Unvollständig** | `HIER_MASSE_AENDERN`-Spreadsheet wird geschrieben, die Körper sind aber statische `Part::Feature`-Shapes. Änderungen in FreeCAD aktualisieren die Geometrie nicht live (erfordert manuelles Makro). |
| **Skizzenbedingungen (`bedingungen.py`)** | **Unvollständig** | Nur gerichtete (azyklische) Regeln (`mittig`, `abstand`, `gleich`, `parallel`) für Rechtecke und Kreise. Kein allgemeiner 2D-Constraint-Solver. |
| **3D-CAD-Kernfunktionen** | **Fehlend / Platzhalter** | Kein parametrischer Feature-Baum (History), keine Skizzen auf Körperflächen, keine 3D-Skizzen, keine freien Booleans zwischen beliebigen 3D-Körpern, keine Gewinde, keine System-Schriftarten, kein 3MF-/STEP-Export in der UI. |
| **Windows-Desktop-Praxistest** | **Ausstehend** | CI baut MSI/NSIS, aber Start auf realer Endnutzer-Hardware und gedruckte Passungsprüfungen (1,0 mm / 0,20 mm Spiel) stehen laut `TESTBERICHT.md` noch aus. |

### Prüfergebnis auf dieser Maschine (25.11.2026)

- **Vitest (`npm test`)**: **14 Testdateien, 106 Tests bestanden** (Exit-Code 0).
- **TypeScript & Vite Build (`npm run build`)**: **`tsc --noEmit` und `vite build` ohne Fehler bestanden** (Hinweis: JS-Hauptchunk `811,57 kB` > 500 kB Limit).
- **Python + FreeCAD 1.1.4 Testsuite (`unittest discover -s tests -p "test_*.py"`)**: **137 Tests in 158,09 s ausgeführt, alle bestanden (1 übersprungen)** (mit `C:\Program Files\FreeCAD 1.1\bin\python.exe` und `FREECADCMD="C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe"`).
- **Tauri / Rust (`cargo`)**: Auf diesem System ist kein `cargo` installiert; `src-tauri` konnte lokal nicht kompiliert werden.

---

## 2. Verwendete Technologien

| Schicht | Technologie / Bibliothek | Details |
|---|---|---|
| **Desktop-Shell** | Tauri 2 (`src-tauri/src/lib.rs`) | Rust 2021, `rfd 0.15` (native Datei-Dialoge), `serde` / `serde_json`. Startet den Python-Sidecar ohne Konsolenfenster (`KEIN_FENSTER`) und generiert ein Session-Token. |
| **Frontend-UI** | React 18.3.1, TypeScript 5.6.3, Vite 5.4.10 | Eigene CSS-Basis (`ui/src/styles.css`), kein UI-Framework. |
| **3D-Viewport** | Three.js 0.169.0 | `WebGLRenderer`, `PerspectiveCamera`, `OrbitControls`, `Raycaster`, `EdgesGeometry`, `ClippingPlanes`. |
| **Lokaler Dienst (Sidecar)** | Python 3.11+ / 3.12 (embeddable) | `ThreadingHTTPServer` auf `127.0.0.1:47321`, Origin-Whitelist, `X-CADStudio-Token`-Auth, In-Memory-Vorschau-Cache (`OrderedDict`, max. 24 Einträge). |
| **Geometrie- & CAD-Kern** | FreeCAD 1.1.x (`FreeCADCmd.exe`) | OpenCASCADE (OCCT) über `Part` und `MeshPart`. Kommunikation über lokalen TCP-Socket mit JSON-Lines (`sidecar/fc_worker.py`). |
| **Raster-Bibliothek** | Hausraster `0.2-qs1` (`geometry/hausraster/src`) | Reine Python-Konstanten/-Planung + FreeCAD-Geometrie-Skripte. |
| **Tests** | Vitest 2.1.4, Testing Library, jsdom, Python `unittest`, Playwright 1.65.0 | E2E-Tests liegen unter `tests/e2e/` (in diesem Audit nicht ausgeführt). |

---

## 3. Analyse der technischen Kernbereiche

### 3.1 Koordinatensysteme und Maßeinheiten
- **Einheit**: Durchgängig **Millimeter (mm)**; Winkel in **Grad**; Volumen in **mm³** (Anzeige in **cm³**).
- **Modellkoordinaten (Sidecar & FreeCAD)**: Rechtshändiges System, **+X rechts, +Y nach hinten, +Z nach oben** (Druckbett bei `Z = 0`).
- **2D-Zeichenblatt (`zeichenblatt.tsx`)**: SVG-Koordinatensystem (Y nach unten) wird über `H - p.y` in Modell-Y (nach hinten) umgerechnet (`welt()`).
- **3D-Ansicht (`ansicht3d.tsx`)**: Three.js nutzt Y-oben; daher wird `gruppe.rotation.x = -Math.PI / 2` gesetzt, um Modell-Z auf Szene-Y zu mappen. Die Umrechnung `szeneZuModell()` in `schnitt.ts` berücksichtigt dies sowie den X-Versatz `versaetze()`.

### 3.2 Genauigkeit der Positionierung von Objekten und Bohrungen
- **2D-Zeichenblatt**: Rasterfang (`0.1, 0.5, 1, 5, 10 mm`) und Punkt-/Mittenfang (`einrasten()` mit Schwelle `max(raster, W / 55)`), Koordinaten auf `0,001 mm` gerundet (`bereinigen()`). Direkte numerische Eingabe per Klick auf Maßzahlen oder Seitenpanel ist möglich.
- **Bohrungen & Baugruppen**:
  - Bei `Eigenteil` werden Löcher als Subtraktionskörper (`cut`) an exakten `(x, y)`-Mittelpunkten mit Radius `r` erzeugt.
  - Bei `Gehaeuse` und `Kabel` wird die geometrische Fluchtung und Passung (`passung_geometrisch`, `gehaeuse_geom.passung`) direkt an den erzeugten B-Rep-Körpern per `common()` (Schnittvolumen `< 0,05 mm³`) und Spaltmessung (`optimalBoundingBox()`, Toleranz `±0,08 mm`) verifiziert.
- **Schwachstelle**: `FreeCAD`s Standard-`BoundBox` war bei gekrümmten Flächen bis zu ~1 mm ungenau; `fc_worker.py` nutzt daher `_genaue_bbox()` (`optimalBoundingBox()`). In `_neu_laden()` (`fc_worker.py:124`) wird jedoch weiterhin `shape.BoundBox` verwendet.

### 3.3 Parametrische Bearbeitungsmöglichkeiten, Skizzen, Extrusionen & Booleans
- **Skizzen & Extrusionen**: Reine 2D-XY-Skizzen mit anschließender Z-Extrusion (`_eigen_shape`), optional gestuft über `z_mm`/`h_mm`, verjüngt über `makeOffset2D` + `Part.makeLoft` (`schraege_mm`), als Keil (`keil_mm`) oder rotationssymmetrisch (`revolve`).
- **Boolesche Operationen**: Fest verdrahtete Pipeline in `_eigen_shape()`:
  1. Alle additiven Formen per `fuse()` vereinigen.
  2. Alle Löcher und Senkungen per `cut()` abziehen + `removeSplitter()`.
  3. Formkanten (`_form_kanten`) und globale Ober-/Unterkanten (`_kante_bearbeiten`) fasen/runden.
  4. Seitenlöcher per `cut()` abziehen + `removeSplitter()`.
  - *Problem*: Benutzer können keine eigene Reihenfolge (z. B. Fase vor Loch, oder Boolean zwischen zwei separaten Körpern) definieren.
- **Skizzenbedingungen (`bedingungen.py`)**: Nur gerichtete Abhängigkeitskette ohne Zyklen. Wenn Form B von A abhängt, folgt B zwar A, aber es gibt keine bidirektionalen Gleichungen oder geometrischen Constraints (Tangente, Senkrecht, Punkt-auf-Kante).

### 3.4 3D-Ansicht, Kamerasteuerung & UI/Layout
- **Kamera**: `OrbitControls` mit Damping, automatisches Framing auf die Bounding-Box bei Geometrie-Update, 4 Blickwinkel (`Schräg`, `Vorne`, `Oben`, `Seite`).
- **Messen & Schnitt**: Schnittebene (`X`, `Y`, `Z` + Seite wechseln) über `ClippingPlanes`; Punkt-zu-Punkt-Messung per Raycaster auf dem Dreiecksnetz (mit 2 mm Vertex-Fang).
- **Responsives Layout (`styles.css`)**: Basiert auf Desktop-Grids (`240px 1fr 250px` im Editor, `210px 1fr 290px` im Zeichenblatt) mit nur **einem** Media-Query (`@media (max-width: 900px)`). Auf schmaleren Desktop-Fenstern (900–1200 px) entsteht starker Platzmangel; die 3D-Bühne hat eine fest codierte Höhe von `380 px`.

### 3.5 Projektverwaltung, Datenspeicherung & STL-Export
- **Projektformat**: Lokale `.cadstudio.json` (`format: "cadstudio.projekt"`, `version: 1`), verwaltet über `layout.py` und `server.py`. Ungespeicherte Änderungen werden per `localStorage` (`useSicherung`) mit 1 s Debounce lokal zwischengespeichert.
- **STL-Export & Validität**:
  - `hausraster_fcstd.export_stl()` nutzt `MeshPart.meshFromShape(LinearDeflection=0.08, AngularDeflection=0.174)`.
  - Doppelte Prüfung: (1) FreeCAD `Mesh`-Check (`isSolid`, `hasNonManifolds`, `hasSelfIntersections`) in `fc_worker.py` und (2) unabhängige Python-Prüfung (`sidecar/stlcheck.py`) auf geschlossene Kanten (jede Kante exakt 2× in Gegenrichtung), Volumen `> 1,0 mm³`, ZMin bei `0` und Bounding-Box-Abweichung `≤ 0,75 mm`.
  - FCStd-Dateien werden in demselben Lauf geschrieben und direkt wieder geöffnet (`_neu_laden`), um Lesbarkeit und gültige Solids zu garantieren.

---

## 4. Festgestellte Fehler & Risiken

1. **Unclosed File Handles (`ResourceWarning`) in `FreeCADSession` (`sidecar/engine.py:116-196`)**:
   - Bei nahezu jedem Testlauf mit `FreeCADCmd` meldet Python `ResourceWarning: unclosed file <_io.BufferedReader>`. Ursache ist `self.proc.stdout` (gelesen im Daemon-Thread) bzw. fehlendes explizites Schließen von Pipes und fehlender Context-Manager (`__enter__`/`__exit__`).
2. **Inkonsistente Bounding-Box in `_neu_laden` (`sidecar/fc_worker.py:124`)**:
   - `_solid_info` verwendet `_genaue_bbox(shape)` (`optimalBoundingBox()`), `_neu_laden` dagegen weiterhin `shape.BoundBox` (bekannt dafür, bei gekrümmten Flächen bis zu ~1 mm zu groß zu sein).
3. **Unkritisch im Betrieb, aber relevant für Sandbox/CI**:
   - In streng abgeschotteten Umgebungen ohne Loopback-Freigabe schlägt `tests.test_server` fehl (`Direct IP access is not allowed`), und `FreeCADCmd.exe` initialisiert ohne Schreib-/Systemzugriff nicht (`Unknown runtime error occurred while initializing FreeCAD`).
4. **Überhänge in Kabelmanagement-Teilen (bekannt aus `TESTBERICHT.md`)**:
   - Kabelkanal (`2770 mm²`), 90°-Ecke (`2037 mm²`) und Kabelauslass (`1068 mm²`) besitzen konstruktionsbedingt große waagerechte Überhänge zwischen Buchse und Kanalboden.
5. **Großer JS-Bundle-Chunk (`811,57 kB`)**:
   - `vite build` warnt wegen fehlendem Code-Splitting (Three.js wird direkt ins Hauptbundle gebündelt).
6. **Abhängigkeit von Windows-Ausführungsrichtlinien / System-Python**:
   - In PowerShell mit restriktiver ExecutionPolicy ist `npm` blockiert (`npm.ps1`), während `npm.cmd` funktioniert; `python` verweist unter Windows teils auf den Store-Alias. Der Tauri-Installer umgeht dies durch eingebettetes Python 3.12 (`scripts/python_einbetten.py`).

---

## 5. Architekturprobleme & Technische Schulden

1. **Externe Prozess-Architektur mit FreeCADCmd**:
   - CAD Studio hat keinen eingebetteten CAD-Kern. Jeder Nutzer muss FreeCAD 1.1.x separat installieren. Die Kommunikation über stdin-Bootstrap + Portfile + TCP-Socket + JSON-Lines verursacht Latenz, Prozess-Overhead (158 s für die Testsuite) und erschwert interaktive 3D-Operationen (z. B. Live-Dragging von Fasen oder Extrusionen).
   - Die Vorschau-Sitzung (`_VORSCHAU` in `sidecar/engine.py`) nutzt ein einzelnes globales Lock; gleichzeitige Vorschau-Anfragen serialisieren hart.
2. **Duplizierte Geschäfts- und Validierungslogik (TypeScript ↔ Python)**:
   - Form-Bounding-Boxen, Höhenberechnungen, Skizzenbedingungen und Parameter-Validierungen sind sowohl in `ui/src/zeichnen.ts` / `bedingungen.ts` / `ersatzteile.tsx` / `kabel.tsx` / `gehaeuse.tsx` als auch in `sidecar/eigenteil.py` / `bedingungen.py` / `ersatzteil.py` / `kabel.py` / `gehaeuse.py` implementiert. Jede Regeländerung muss doppelt gepflegt werden.
3. **Monolithische Frontend-Komponenten**:
   - `ui/src/App.tsx` (1.310 Zeilen) und `ui/src/zeichenblatt.tsx` (1.513 Zeilen) vermischen State-Management, API-Orchestrierung, Undo/Redo-Verlauf, SVG-Interaktion und UI-Rendering.
4. **Fragile topologische Referenzierung im CAD-Kern**:
   - `_kante_bearbeiten` und `_form_kanten` (`sidecar/fc_worker.py:167-194, 416-451`) suchen Kanten heuristisch über Z-Koordinaten und 2D-Konturabstand (`< 0.02 mm`). Bei komplexeren Bauteilen oder gestapelten Features führt dies leicht zu "Keine Kante gefunden" oder OCCT-Fillet-Fehlern.
5. **Fehlender Feature-Baum (Parametric History)**:
   - `Eigenteil` speichert nur eine flache Liste von Formen (`formen[]`) und globale Parameter (`kante_oben_mm`, `seitenloecher[]`). Ein echtes konstruktives Arbeiten mit aufeinander aufbauenden Schritten (Skizze → Extrusion → Fläche wählen → Bohrung/Tasche → Fase) ist mit diesem Datenmodell nicht abbildbar.

---

## 6. Fehlende Kernfunktionen für ein echtes 3D-Druck-CAD

Damit das Programm Hobbyanwendern eine echte, deutlich einfachere Alternative zu FreeCAD bietet, fehlen aktuell folgende Kernfunktionen:

1. **Echter parametrischer Feature-Baum (Model Tree)** mit nachträglicher Bearbeitbarkeit einzelner Schritte (Skizze, Extrusion, Tasche, Bohrung, Fase/Rundung, Muster, Spiegelung).
2. **Skizzieren auf beliebigen Körperflächen & Bezugsebenen** (nicht nur XY-Bodenebene), inkl. automatischer Übernahme von Kanten-Referenzen.
3. **Bidirektionaler 2D-Skizzen-Constraint-Solver** (Abstände, Durchmesser/Radien, Horizontal/Vertikal, Parallel/Senkrecht, Koinzident, Tangential, Symmetrie) mit Freiheitsgrad-Anzeige.
4. **Interaktive 3D-Selektion & Direkte Manipulation** im Three.js-Viewport (Flächen/Kanten direkt anklicken für Extrusion, Tasche, Fase, Rundung, Bohrung; Ziehen von Maßen/Pfeilen).
5. **Freie Boolesche Operationen & Mehrkörper-Baugruppen** (Körper vereinen, abziehen, schneiden; Teile in echter Einbaulage relativ zueinander positionieren inkl. Schnitt-/Spiel-Prüfung).
6. **3D-Druck-spezifische Standard-Features**:
   - Normgewinde (metrisch M2–M12, z. B. für gedruckte Schrauben/Deckel) & vordefinierte Wärmeeinsatz-/Muttern-Taschen.
   - **3MF-Export** (Standardformat für Bambu Studio / PrusaSlicer mit exakten mm-Einheiten, Mehrteil-Baugruppen und Metadaten) sowie **STEP-Export** für den Austausch.
   - Automatische bzw. per Klick ausführbare Druckausrichtung (nicht nur Hinweis).
7. **System-Schriftarten** (TTF/OTF-Textextrusion statt nur 5×7-Pixelschrift).

---

## 7. Empfehlungen für einen zuverlässigen CAD-Kern

| Option | Vorteile | Nachteile | Bewertung |
|---|---|---|---|
| **Option A: `build123d` (Python + OCP/OpenCASCADE) im Sidecar** *(Empfohlen)* | Volle OCCT-B-Rep-Präzision (Fillets, Chamfers, Booleans, Lofts, Gewinde, STEP/STL/3MF); **direkt im Python-Sidecar eingebettet** (keine externe FreeCAD-Installation für Endnutzer nötig!); moderne, topologie-freundliche Selektions-API; Apache-2.0 (`build123d`) / LGPL (`OCP`). | Erfordert Bündelung von `OCP`/`build123d`-Wheels im Installer (höhere Installer-Größe, ca. +80–120 MB). | **Beste Balance** aus CAD-Qualität, einfacher Installation und nahtloser Integration in die bestehende Python-Architektur. |
| **Option B: FreeCADCmd 1.1.x beibehalten & härten** | Bereits integriert, 137 Tests grün, keine OCCT-Binaries im eigenen Installer. | Nutzer muss FreeCAD 1.1.x manuell installieren; langsamer IPC-Subprozess; fragile Kanten-Selektion. | Nur sinnvoll als Übergangslösung bis zur Migration auf Option A. |
| **Option C: `manifold-3d` (WASM) + OCCT-Backend** | Extrem schnelle, garantiert mannigfaltige Booleans direkt im Browser/Tauri-Frontend (0 ms IPC-Latenz für Vorschau). | Mesh-basiert: keine echten analytischen Fasen/Verrundungen und kein STEP-Export. | Gut als optionaler Turbo für reine Mesh-Vorschauen, ersetzt aber keinen B-Rep-Kern. |

**Konkrete Empfehlung:** Schrittweise Migration des CAD-Kerns auf **`build123d` (OpenCASCADE)** direkt im Python-Sidecar, gekapselt hinter einem klaren internen CAD-Adapter-Interface (`cad_kernel`), sodass bestehende Generatoren (`hausraster`, `ersatzteil`, `kabel`, `gehaeuse`) zunächst weiterlaufen und Modul für Modul portiert werden können.

---

## 8. Priorisierter Entwicklungsplan & Akzeptanzkriterien

### Phase 1: Stabilisierung, Code-Hygiene & Architektur-Vorbereitung
**Ziele:** Bestehende Fehler beheben, Testbarkeit erhöhen, Frontend entzerren und IPC absichern.
- `FreeCADSession` (`sidecar/engine.py`) mit Context-Manager und sauberem Schließen aller Pipes/Sockets versehen (`ResourceWarning` = 0).
- `_neu_laden` (`sidecar/fc_worker.py`) auf `_genaue_bbox()` umstellen.
- Frontend-Refactoring: `App.tsx` und `zeichenblatt.tsx` in modulare Hooks/Komponenten aufteilen; Three.js per `manualChunks` / Lazy-Loading trennen (Chunk < 500 kB).
- Responsives Layout in `styles.css` um Zwischen-Breakpoints (z. B. 1200 px / flexible Viewport-Höhe) erweitern.

**Akzeptanzkriterien Phase 1:**
1. `python -m unittest discover -s tests` läuft **ohne `ResourceWarning`** und mit 100 % bestandenen Tests durch.
2. `npm test` und `npm run build` laufen fehlerfrei; kein JS-Chunk überschreitet `500 kB`.
3. Alle bestehenden UI-Komponenten rendern bei `1280×720`, `1024×768` und `800×600` ohne horizontales Überlaufen oder abgeschnittene Bedienelemente (geprüft per Playwright-Viewport-Tests).

### Phase 2: Eingebetteter B-Rep-CAD-Kern (`build123d`) & 3D-Druck-Exporte
**Ziele:** Unabhängigkeit von externer FreeCAD-Installation, robuste Geometrie-Operationen, moderne Exportformate.
- Abstraktionsschicht `sidecar/cad_kernel/` definieren und `build123d` (OCCT) als eingebetteten Kern integrieren (inkl. Paketierung für Windows-Installer).
- Migration von `eigenteil`, `ersatzteil`, `kabel`, `gehaeuse` auf den eingebetteten Kern; Beseitigung der heuristischen Kanten-Suche durch explizite topologische Selektoren.
- **3MF-Export** (inkl. mm-Einheiten und Mehrteil-Gruppierung) und **STEP-Export** in Sidecar und UI ergänzen.
- Optionale automatische Ausrichtung auf die beste Drucklage („Auf beste Fläche legen“) direkt beim Export.

**Akzeptanzkriterien Phase 2:**
1. Die Anwendung startet und exportiert **ohne vorinstalliertes FreeCAD** auf einem sauberen Windows-System.
2. Alle geometrischen Volumens-, Maß-, Passungs- und Wasserdichtigkeitstests (analog `test_eigenteil`, `test_erweitert`, `test_ersatzteil`, `test_kabel`, `test_gehaeuse`) bestehen auf dem neuen Kern mit `< 0,05 mm` Maßabweichung und `0` offenen/nicht-mannigfaltigen Kanten.
3. Exportierte `.3mf`- und `.step`-Dateien lassen sich fehlerfrei validieren (gültige XML/Mesh-Struktur im 3MF-Archiv mit `unit="millimeter"`, gültiger STEP-Header & Volumenkörper).
4. Durchschnittliche Vorschau-Neuberechnung für ein Standard-Bauteil dauert `< 500 ms` (ohne Prozess-Neustart).

### Phase 3: Parametrischer Feature-Baum & Echter 2D-Skizzierer
**Ziele:** Vom reinen 2.5D-Formeneditor zum intuitiven parametrischen Konstruktionsprogramm.
- Einführung eines **Feature-Baums** im Projektformat (`version: 2` mit Abwärtskompatibilität für `version: 1`): Skizze, Extrusion (Hinzufügen/Abziehen), Rotation, Fase/Rundung, Bohrung/Senkung, Muster, Spiegelung.
- **Skizzieren auf Körperflächen und Hauptebenen** (XY, XZ, YZ sowie ebene Solid-Flächen).
- **Bidirektionaler 2D-Constraint-Solver** für Maße, Abstände, Parallel/Senkrecht, Horizontal/Vertikal, Gleich, Koinzident, Tangential – mit eindeutiger Anzeige von Freiheitsgraden (unter-/voll-/überbestimmt).
- Single-Source-of-Truth: Validierungs- und Constraint-Berechnung zentralisiert (kein Drift zwischen TS und Python).

**Akzeptanzkriterien Phase 3:**
1. Ein Bauteil aus mindestens 4 aufeinander aufbauenden Features (z. B. Grundkörper → Skizze auf Seitenfläche → Tasche → Kantenverrundung) lässt sich erstellen; eine nachträgliche Maßänderung in Feature 1 aktualisiert Features 2–4 korrekt ohne Verlust der Topologie.
2. Der 2D-Constraint-Solver löst rechteckige, kreisförmige und polygonale Skizzen mit mindestens 10 gemischten Bedingungen deterministisch in `< 50 ms` und erkennt Überbestimmung/Widersprüche eindeutig.
3. Bestehende `.cadstudio.json` (Version 1) lassen sich weiterhin verlustfrei öffnen und exportieren.

### Phase 4: Interaktive 3D-Ansicht & Direkte Manipulation
**Ziele:** Konstruieren direkt am 3D-Modell (deutlich intuitiver als FreeCAD).
- **Flächen- und Kanten-Picking** im Three.js-Viewport (Zuordnung von Dreiecks-IDs zu B-Rep-Flächen/-Kanten-IDs aus dem Sidecar).
- Kontextbezogene Aktionen direkt auf der gewählten 3D-Fläche/Kante („Skizze auf Fläche“, „Extrudieren/Drücken-Ziehen“, „Fase/Rundung an Kante“, „Bohrung setzen“).
- **Baugruppen-Ansicht**: Mehrteilige Projekte (z. B. Gehäuse + Deckel, Kabelkanal + Ecke) wahlweise in **Einbaulage** (mit Kollisions-/Spaltprüfung) oder in **Drucklage** anzeigen.

**Akzeptanzkriterien Phase 4:**
1. Klick auf eine Kante oder Fläche im 3D-Viewport selektiert stabil die zugehörige B-Rep-Referenz im Sidecar (auch bei gedrehter Kamera und aktiver Schnittebene).
2. Fasen/Rundungen und Flächen-Skizzen lassen sich vollständig über Mausklick im 3D-Viewport anlegen und parametrisch ändern.
3. Die Baugruppen-Ansicht zeigt montierte Teile an ihrer exakten Soll-Position; Überlappungen (`> 0,05 mm³`) werden visuell hervorgehoben.

### Phase 5: 3D-Druck-Praxisfeatures & Release-Qualitätssicherung
**Ziele:** Verlässliche Druckergebnisse für Hobbyanwender und geprüfte Windows-Auslieferung.
- **Normteil- & Gewindebibliothek**: Metrische ISO-Gewinde (modelliert, mit einstellbarem Druckspiel), Wärmeeinsatz-Taschen (z. B. M3–M5 Ruthex/CNC Kitchen), Schraubenkopf-Senkungen.
- **System-Schriftarten** (TTF/OTF-Import oder gebündelte Open-Source-Schriften für saubere erhabene/vertiefte Beschriftungen).
- **Vollständige Windows-Hardware-Abnahme**: Automatisierter E2E-Test des gebauten Installers (NSIS/MSI), Start ohne Admin-Rechte, reale Druck- und Passungstests (Bambu Lab P2S, PLA/PETG) zur Kalibrierung der Standard-Toleranzen.

**Akzeptanzkriterien Phase 5:**
1. Modellierte M4/M6-Gewinde und Wärmeeinsatz-Taschen erzeugen gültige, wasserdichte B-Rep-Körper und druckbare STL/3MF-Dateien.
2. Der Windows-Installer installiert sich sauber auf einem frischen Windows-11-System ohne manuelle Nachinstallation von Python oder FreeCAD und besteht alle E2E-Workflows.
3. Dokumentierte Realdruck-Verifikation der Standard-Passungsspiele (`0,20 mm` Verbinder/Deckel, `1,0 mm` Schublade) liegt vor.
