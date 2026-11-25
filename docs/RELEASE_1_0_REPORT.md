# Release-Bericht: CAD Studio 1.0

**Branch:** `feature/cad-studio-1.0`  
**Datum:** 25. November 2026  
**Status:** Softwareseitig abgenommen (alle automatisierten Python-/FreeCAD-, Vitest-, Build- und Playwright-E2E-Tests bestanden)

---

## 1. Funktionsumfang CAD Studio 1.0

1. **Bildschirmfüllende CAD-Workbench (`ui/src/zeichenblatt.tsx`, `ui/src/styles.css`):**
   - `100vh`-Arbeitsbereich ohne Seiten-Scrollen (`1920×1080` und `1280×720`), umschaltbar zwischen **2D**, **Geteilt (2D + 3D)** und **3D**.
   - Stabile 2D-CAD-Kamera mit Mausrad-Zoom, Pan und **Einpassen**; `Zahlfeld`-Dezimaleingabe (`12,5` / `12.5`) ohne Springen.
2. **Grundkörper & Transformationen (`ui/src/grundkoerper.tsx`, `sidecar/fc_worker.py`):**
   - Direkt per Maß anlegen: **Platte / Quader**, **Zylinder**, **Rohr / Ring**, **Kugel**, **Kegel / Kegelstumpf**, **Ellipse**, **Vieleck**, **Langloch**, **Text** (5×7-Pixelschrift) sowie **SVG/DXF-Import**.
   - Einheitliches Skalieren (`skalierenForm`, `×1,5` / `×0,5`), Verschieben, Drehen, Spiegeln und gleichmäßiges Verteilen (`gruppeVerteilen`).
3. **Boolesche Operationen, Bohrungen & Lochkreise (`ui/src/lochkreis_panel.tsx`):**
   - Explizite Körper-Operationen: **+ Material hinzufügen (`vereinigen`)**, **− Material wegschneiden (`abziehen`)**, **∩ Schnittmenge (`schnittmenge`)**.
   - Vereinheitlichtes **Bohrungswerkzeug**: Durchgang, Sackloch, Senkung, Schraubenlöcher (M3/M4/M5), mittig, über Randabstände (`randabstand`), radial sowie auf Seitenflächen (`vorne`, `hinten`, `links`, `rechts`).
   - Eigenständiges **Lochkreis-Werkzeug** mit automatischer Mittelpunktsübernahme und Live-Bohrungswarnungen (`bohrungsWarnungen`).
4. **Parametrische Maße, Kanten & 3D-Druck-Exporte (`sidecar/cad_kernel/`):**
   - Dauerhafte Skizzenbedingungen (`mittig`, `abstand`, `randabstand`, `gleich`, `parallel`), direkte Maßbearbeitung am Objekt, Fasen/Rundungen oben & Elefantenfuß-Fase unten.
   - Live-3D-Vorschau aus echter FreeCAD-Geometrie inkl. Schnittebene, Messwerkzeug und Druckausrichtungs-Bewertung.
   - Validierte Exporte: **STL** (FreeCAD-Mesh + unabhängiger Python-`stlcheck`), **3MF** (`unit="millimeter"`), **STEP** und **FCStd**; direktes Speichern (`💾 Speichern`) in der Workbench sowie optionales **„In Bambu Studio öffnen“** (`open_bambu`).
5. **Erhaltene Spezialgeneratoren:**
   - **Schubladen-Konfigurator** (`hausraster 0.2-qs1`), **Ersatzteile** (8 Teile), **Kabelmanagement** (5 Teile) und **Elektronikgehäuse** bleiben vollständig funktionsfähig.

---

## 2. Automatisierte Testergebnisse (nach dem letzten Code-Edit)

| Testsuite | Befehl | Ergebnis |
| :--- | :--- | :--- |
| **Python + FreeCAD 1.1.4** | `python.exe -m unittest discover -s tests -p "test_*.py" -v` | **148 bestanden**, 1 plattformbedingt übersprungen (`test_registry_auf_dieser_vm_nicht_ausgefuehrt`), **0 Fehler** (`176.7 s`) |
| **Frontend Unit & UI (Vitest)** | `npm.cmd test` | **18 Testdateien, 114 Tests bestanden**, **0 Fehler** (`11.25 s`) |
| **TypeScript & Production Build** | `npm.cmd run build` (`tsc --noEmit && vite build`) | **Erfolgreich** (`1.33 s`, `three`-Chunk `498.22 kB`) |
| **Playwright E2E (inkl. FreeCAD 1.1.4)** | `npx.cmd playwright test --timeout=90000` | **29 / 29 Tests bestanden**, **0 Fehler** (`1.6 m`) |

---

## 3. Visuelle UX-Prüfung (Screenshots)

- [Startseite (1920×1080)](screenshots/v1-startseite.png)
- [CAD-Workbench Geteilt 2D + 3D (1920×1080)](screenshots/v1-workbench-split.png)
- [CAD-Workbench Kompakt (1280×720)](screenshots/v1-workbench-1280x720.png)

---

## 4. Start unter Windows

1. Voraussetzung: **FreeCAD 1.1.x** installiert (Standardpfad `C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe` wird automatisch erkannt) sowie Python + Node.js.
2. Doppelklick auf [CAD-Studio-Starten.bat](../CAD-Studio-Starten.bat) (startet Sidecar und Oberfläche automatisch und beendet Hintergrundprozesse beim Schließen sauber; Details in [STARTANLEITUNG_WINDOWS.md](STARTANLEITUNG_WINDOWS.md)).

---

## 5. Nicht ausgeführte Prüfungen & bekannte Einschränkungen

- **Nativer Tauri-Desktop-Build (`cargo` / MSVC):** Auf diesem Rechner sind Rust/Cargo und MSVC-Build-Tools nicht installiert → **nicht ausgeführt**.
- **Physischer Testdruck auf Bambu Lab P2S:** Maßhaltigkeit am realen Druckbett/Filament steht noch aus → **nicht ausgeführt**.
- Weitere Details siehe [KNOWN_ISSUES.md](KNOWN_ISSUES.md).
