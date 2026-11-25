# Release-Bericht – CAD Studio 1.4.2 (Mehrfachauswahl & Bauteiltransformation)

**Branch:** `fix/cad-studio-1.4.2-multi-selection` (abgezweigt von `fix/cad-studio-1.4.1-stabilization`, noch nicht in `main` gemergt)  
**Datum:** 25. November 2026

## 1. Technische Fehleranalyse & Ursachen

1. **Unvollständige Koordinatentransformation bei Mehrfachauswahl in gedrehten Bauteilen (`ui/src/zeichenblatt.tsx`):**
   - `zieleVerschieben` berücksichtigte `teil.drehung` bisher nur bei Einzelauswahl (`auswahl !== null`), nicht jedoch bei Mehrfachauswahl (`gruppeAktiv`) oder bauteilübergreifender Auswahl.
2. **Fehlende bauteilübergreifende Form-Mehrfachauswahl & hängender `fremdZiele`-Zustand (`ui/src/zeichenblatt.tsx`):**
   - `mehr` speicherte nur Indizes innerhalb des aktiven Bauteils `aktivId`. Für Szenario D (bauteilübergreifende Auswahl einzelner Grundkörper über mehrere `Eigenteil`-Objekte hinweg) wurde `fremdZiele` ergänzt und bei Klick auf Bauteilzeilen (`baum-zeile`), `alle-waehlen` und `auswahl-aufheben` sauber zurückgesetzt, sodass Bauteil- und Form-Mehrfachauswahl sich nicht gegenseitig überlagern.
3. **Sichtbarkeit einzelner Formen nicht mit der FreeCAD-Vorschau synchronisiert (`ui/src/zeichenblatt.tsx`, `ui/src/ansicht3d.tsx`):**
   - Beim Ausblenden einer einzelnen `Form` (`form.sichtbar === false`) wurden in `ansicht3d.tsx` lediglich Proxy und Auswahlhülle ausgeblendet, während `Ansicht3D` weiterhin alle Formen an FreeCAD sendete – wodurch ausgeblendete Körper im grauen Netz sichtbar blieben.
   - `Ansicht3D` erhält für die 3D-Vorschau nun ausschließlich sichtbare Formen (`formen.filter((f) => f.sichtbar !== false)`), ohne das eigentliche Datenmodell (`teile`) oder den Export zu verändern. In `teilFormWeltPunkt` wird zudem bei gedrehten Bauteilen `aussenBox` nur über sichtbare Formen berechnet.
4. **Pro-Teil-Netzdiagnose für präzise Synchronisationsprüfungen (`ui/src/ansicht3d.tsx`):**
   - `ansicht3d-buehne` protokolliert zusätzlich `dataset.netzTeile` mit den Welt-Bounding-Boxen jedes einzelnen FreeCAD-Meshes.

## 2. Abgedeckte Praxisszenarien (`tests/e2e/cad_studio_1_4_2_multi_selection.spec.ts`)

- **Szenario A – Einzelauswahl:** Quader `80×60×10 mm`, duplizieren, beide einzeln per echter `TransformControls`-Mausbewegung verschieben, Auswahl/Gizmo/Netz vergleichen.
- **Szenario B – Mehrfachauswahl:** Beide Quader gemeinsam auswählen (`alle-waehlen`), mehrfach aufeinanderfolgend entlang X und Y per Maus verschieben, Auswahl aufheben/wiederherstellen, zu Einzelauswahl wechseln und relative Abstände sowie Deckungsgleichheit prüfen.
- **Szenario C – Übergeordnetes Bauteil:** Zwei Grundkörper in `E1`, globales Verschieben (`X=15 mm`, `Y=10 mm`, `Z=5 mm`), Maus-Drag, Z-Drehung `45°`, anschließendes Auswählen und Verschieben einzelner Grundkörper innerhalb des gedrehten Bauteils.
- **Szenario D – Mehrere unabhängige Bauteile:** Zwei Bauteile `E1` und `E2`, bauteilübergreifende `Strg+Klick`-Formauswahl und gemeinsames Verschieben sowie gemeinsame Bauteilauswahl (`2 Bauteile gewählt`).
- **Szenario E – Parametrische Abhängigkeiten & Export:** Grundkörper mit mittig verknüpfter Bohrung, bauteilübergreifende/gemeinsame Verschiebung, Speichern (`workbench-speichern`), Wiederöffnen (`start-oeffnen`) und Mehrteil-Export (`gesamt-3mf`).
- **Szenario F – Sichtbarkeit:** Einzelne Formen und vollständige Bauteile aus- und einblenden mit Prüfung von `netzAnzahl`, `ansicht3d-status` und `gizmoPos`.

## 3. Visuell geprüfte Screenshots

- [`docs/screenshots/v1_4_2-szenario-a-einzel.png`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/screenshots/v1_4_2-szenario-a-einzel.png) – Einzelauswahl nach Maus-Drag
- [`docs/screenshots/v1_4_2-szenario-b-mehrfach.png`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/screenshots/v1_4_2-szenario-b-mehrfach.png) – Mehrfachauswahl (`2 Formen gewählt`) mit deckungsgleichen blauen Auswahlboxen und zentriertem XYZ-Gizmo
- [`docs/screenshots/v1_4_2-szenario-c-bauteil-gedreht.png`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/screenshots/v1_4_2-szenario-c-bauteil-gedreht.png) – Übergeordnetes Bauteil `E1` (`X=15, Y=10, Z=5, Drehung=45°`) nach Maus-Drag

## 4. Verifikationsergebnisse (nach dem letzten Code-Edit)

| Prüfung | Ergebnis |
| :--- | :--- |
| TypeScript & Produktionsbuild (`tsc --noEmit && vite build`) | **Bestanden** (`0` Fehler, `68` Module in `1.49s`) |
| Vitest (`npm.cmd test`) | **19/19 Dateien**, **117/117 Tests bestanden** |
| Playwright E2E (`npx.cmd playwright test --timeout=90000 --reporter=line` mit `FreeCADCmd.exe`) | **45/45 Tests bestanden** (`3.6m`), inkl. `cad_studio_1_4_2_multi_selection.spec.ts` |
| Python / FreeCAD (`python.exe -m unittest discover -s tests -p "test_*.py" -v`) | **153 Tests ausgeführt: 152 bestanden, 1 übersprungen** (`test_registry_auf_dieser_vm_nicht_ausgefuehrt`, Windows-Lauf) |

## 5. Bekannte Einschränkungen & nicht ausgeführte Prüfungen

- **Nicht ausgeführt:** Native Tauri-Desktop-Bundle-Erstellung (`cargo build` / MSVC) und physischer 3D-Testdruck auf dem Bambu Lab P2S.
- **Plattform-Skip:** `test_registry_auf_dieser_vm_nicht_ausgefuehrt` in `tests/test_detect.py` wird auf dem Windows-Testlauf planmäßig übersprungen.
- **Hinweis zur E2E-Testisolation:** `playwright.config.ts` verwendet die isolierten Ports `1429` / `47329` mit `reuseExistingServer: false`.
