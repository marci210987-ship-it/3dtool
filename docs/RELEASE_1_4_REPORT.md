# Release-Bericht – CAD Studio 1.4 (Unified 3D Workspace)

**Branch:** `feature/cad-studio-1.4-unified-workspace` (abgezweigt von `feature/cad-studio-1.3-interaction`, noch nicht in `main` gemergt)  
**Datum:** 25. November 2026

## 1. Ausgangslage & Ursachenanalyse

Bei der praktischen Abnahme von CAD Studio 1.3 traten zwei Kernprobleme auf:

1. **Verwirrendes Duplizieren:** Der linke Seitenleisten-Knopf „Duplizieren“ duplizierte stets das gesamte aktive `Eigenteil` (inklusive Bohrungen), während `Strg+D` nur bei ausgewählter `Form` diese Form kopierte. Zudem wechselte die 3D-Ansicht beim Anlegen eines zweiten Bauteils zwischen den Bauteilen statt beide gleichzeitig zu zeigen.
2. **Isolierte Einzelteil-Ansicht:** `Zeichnen` reichte nur das aktuell gewählte `[teil]` an `Ansicht3D` weiter, während `ansicht3d.tsx` über eine künstliche `versaetze()`-Hilfsfunktion andere Teile verschob oder ausblendete.
3. **Viewport-Clipping bei kleineren Auflösungen:** `.app:has(.workbench-host) main` und `.workbench-host` fehlte `display: flex; flex-direction: column; min-height: 0;`, wodurch bei `1280×720` die untere Statusleiste abgeschnitten und bei schmaleren Viewports rechtsseitige Bedienelemente (`Exportieren`, `Einstellungen`, rechte Seitenleiste) eingeengt wurden.

## 2. Einheitliche 3D-Konstruktionsumgebung & Datenmodell

- **Gemeinsame 3D-Szene (`ui/src/ansicht3d.tsx`, `ui/src/zeichenblatt.tsx`):**
  - Alle sichtbaren `Eigenteil`-Objekte eines Projekts werden gleichzeitig in einer gemeinsamen Three.js-Szene mit einheitlichem Raster, gemeinsamer Kamera (`Alle einpassen` und `Auswahl einpassen` ohne ungewollten Kamera-Reset beim Auswahlwechsel) dargestellt.
  - Transformationen im 3D-Raum über `THREE.TransformControls` (`Verschieben` / `G` und `Drehen` / `R`) mit `updateMatrixWorld(true)` für Formen sowie vollständige `Eigenteil`-Objekte.
- **Erweitertes Datenmodell (abwärtskompatibel):**
  - `sidecar/eigenteil.py` & `ui/src/zeichnen.ts`: `Eigenteil` unterstützt `z_mm: float = 0.0`, `sichtbar: bool = True`, `gruppe_id: str = ""`, `drehung: float = 0.0`.
  - `sidecar/layout.py` (`auftrag_bauen` bei `nur_eigene`) hängt `global_lage` (`x_mm`, `y_mm`, `z_mm`, `drehung`) an.
  - `sidecar/fc_worker.py` (`_shapes_fuer` & `baue_alles`): Wendet globale Z-Drehung um den lokalen Mittelpunkt sowie `(x_mm, y_mm, z_mm)`-Verschiebung für die Vorschau und die kombinierte Mehrteil-3MF-Ausgabe (`projekt.3mf` / `gesamt_3mf`) an. Einzel-STLs bleiben für die Druckbett-Plausibilitätsprüfung (`stlcheck.py`) auf `ZMin == 0`.
  - `sidecar/engine.py` & `sidecar/server.py`: Reichen `gesamt_3mf` durch und registrieren die Datei in `ERLAUBTE_DATEIEN`; außerdem unterstützt `ERLAUBTE_URSPRUNGE` nun `CADSTUDIO_ALLOWED_ORIGINS` für isolierte Testports.
  - **Rückwärtskompatibilität:** Bestehende v1-Projekte ohne `z_mm`, `sichtbar`, `gruppe_id` oder `drehung` laden unverändert mit Standardwerten (abgesichert durch `tests/test_unified_3d_export.py`).

## 3. Neue & verbesserte Funktionen

- **Kontextabhängiges Duplizieren (`dupliziereKontext`, `teilDuplizieren`):**
  - Ist eine `Form` ausgewählt, dupliziert `Strg+D` bzw. der Toolbar-Knopf „Duplizieren“ nur diese Form (inklusive optionalem 10-mm-Versatz) und aktiviert sofort das Verschiebewerkzeug (`TransformControls`).
  - Ist ein `Eigenteil` ausgewählt, wird das vollständige Bauteil samt aller Formen, remappter `fid`-IDs und `bedingungen` sowie Versatz dupliziert und im Verschiebemodus ausgewählt.
  - Redundanter linker Seitenleisten-Button „Duplizieren“ wurde entfernt.
- **Mehrfachauswahl, Gruppieren & Boolesche Operationen:**
  - `Strg+Klick` / `Umschalt+Klick` (in 3D und im Objektbaum) sowie `Alle` / `Keine` für Mehrfachauswahl über Formen und Bauteile hinweg; abhängige Formen werden beim gemeinsamen Verschieben nicht doppelt transformiert.
  - Organisatorische Gruppen (`Gruppieren` / `Gruppierung aufheben`, `[G]`-Badge im Baum).
  - Vereinfachte Boolesche Operationen (`Vereinigen`, `Subtrahieren`, `Schnittmenge`) in der Mehrfachauswahl-Eigenschaftenleiste.
- **Hierarchischer Objektbaum:**
  - Einklappbare Bauteile (`E1`, `E2`, …) mit untergeordneten Formen, Augen-Symbolen (`teil-sichtbar-*`, `form-sichtbar-*`), Doppelklick-Umbenennen und Rechtsklick-Kontextmenü.
- **Mehrteil-Export (`ui/src/App.tsx`, `ui/src/start_ansichten.tsx`):**
  - Auswahlfeld `export-umfang` (`alle_sichtbaren`, `ausgewaehltes`, `ausgewaehlte`, `projekt`), Download-Link `gesamt-3mf` und direkter `bambu-oeffnen-projekt`-Start für kombinierte `projekt.3mf`.
- **Responsive Workbench-Layout (`ui/src/styles.css`):**
  - Saubere Flex-Höhenkette (`min-height: 0`), `clamp(...)`-Begrenzungen für Seitenleisten und umbruchfähiger Header; geprüft über `1280×720`, `1366×768`, `1920×1080`, `2560×1440` und Zoom `100 %`, `125 %`, `150 %`.

## 4. Visuelle Prüfungen (Screenshots)

Alle Abnahmescreenshots wurden erzeugt und visuell geprüft:

- `docs/screenshots/v1_4-szenario-a-gizmo-hell.png` – Quader-Duplikat (`Strg+D`) mit sichtbarem XYZ-Gizmo im Hell-Design
- `docs/screenshots/v1_4-mehrere-bauteile-dunkel.png` – Zwei gleichzeitig angezeigte Bauteile (`E1`, `E2`) mit globaler Lage im Dark Mode
- `docs/screenshots/v1_4-mehrfachauswahl-gruppe-hell.png` – Mehrfachauswahl mit Gruppen-Badge `[G]` und Booleschen Aktionen
- `docs/screenshots/v1_4-boolesch-subtrahieren-hell.png` – Boolesches Subtrahieren eines Zylinders vom Quader
- `docs/screenshots/v1_4-klein-1280x720-hell.png` – Kompaktansicht `1280×720` ohne abgeschnittene Toolbar-, Seitenleisten- oder Statusleistenelemente
- `docs/screenshots/v1_4-exportdialog-mehrteil.png` – Exportdialog mit `Exportumfang: Alle sichtbaren Bauteile (2)`

## 5. Verifikation & Testergebnisse (nach dem letzten Code-Edit)

| Prüfung | Umfang & Ergebnis |
| :--- | :--- |
| TypeScript & Produktionsbuild (`tsc --noEmit && vite build`) | **Bestanden** (0 Fehler, 68 Module in `1.64s`) |
| Vitest (`npm.cmd test`) | **19/19 Dateien**, **117/117 Tests bestanden** |
| Playwright E2E (`npx.cmd playwright test --timeout=90000 --reporter=line` mit `FREECADCMD` auf isolierten Ports `1429` / `47329`) | **40/40 Tests bestanden** (`2.8m`), inkl. `tests/e2e/cad_studio_1_4_abnahme.spec.ts` (Szenarien A–F + Layout-Matrix) |
| Python / FreeCAD (`python.exe -m unittest discover -s tests -p "test_*.py" -v`) | **153 Tests ausgeführt: 152 bestanden, 1 übersprungen** (`test_registry_auf_dieser_vm_nicht_ausgefuehrt`, Windows-Lauf) |

## 6. Bekannte Einschränkungen & nicht ausgeführte Prüfungen

- **Nicht ausgeführt:** Native Tauri-Desktop-Bundle-Erstellung (`cargo build` / MSVC) sowie physischer 3D-Testdruck auf dem Bambu Lab P2S.
- **Plattform-Skip:** `test_registry_auf_dieser_vm_nicht_ausgefuehrt` in `tests/test_detect.py` wird auf dem Windows-Testlauf planmäßig übersprungen.
- **Hinweis zur E2E-Testisolation:** `playwright.config.ts` nutzt die isolierten Ports `1429` / `47329` mit `reuseExistingServer: false`, damit eine parallel laufende Benutzer-Instanz auf Port `1420` / `47321` unberührt bleibt.
