# Release-Bericht – CAD Studio 1.4.1 (Stabilisierung der 3D-Arbeitsfläche)

**Branch:** `fix/cad-studio-1.4.1-stabilization` (abgezweigt von `feature/cad-studio-1.4-unified-workspace`, noch nicht in `main` gemergt)  
**Datum:** 25. November 2026

## 1. Festgestellte Fehlerursachen

1. **XYZ-Verschiebewerkzeug außerhalb des ausgewählten Körpers (`ui/src/ansicht3d.tsx`):**
   - `gesamtBox.getCenter(new THREE.Vector3())` liefert bereits Weltkoordinaten `(x, y_oben, z_hinten)` (da `auswahlGruppe` mit `rotation.x = -Math.PI / 2` in der Szene hängt).
   - Die frühere Zuweisung `s.transformAnker.position.set(boxMitte.x, boxMitte.z, -boxMitte.y)` transformierte die Koordinaten ein zweites Mal und platzierte das Gizmo deutlich unterhalb/außerhalb des gewählten Körpers.
   - Zusätzlich führte `transformAnker.rotation.x = -Math.PI / 2` bei `drehen` über Euler-Winkel (`rotation.z`) zu Gimbal-Lock-Sprüngen, und ein fehlender `gizmoWarAktivRef`-Schutz erlaubte es dem `pointerup`-Handler, nach einem Gizmo-Klick unbeabsichtigt eine neue Formauswahl/Deselektion auszulösen.
2. **Versetzte/veraltete blaue Auswahlgeometrie („zusätzlicher Körper“):**
   - Während des Ziehens verschob `objectChange` die gesamte `auswahlGruppe` über `auswahlGruppe.position.set(dx, dz, -dy)`. Beim Beenden (`dragging-changed = false`) wurde `auswahlGruppe.position` nicht sofort zurückgesetzt, sodass die Auswahlhülle bis zum nächsten Neuaufbau (oder bei `dx=0`) versetzt stehen blieb und neben dem FreeCAD-Netz den Eindruck eines zusätzlichen Körpers erzeugte.
   - Beim Verschieben einer einzelnen `Form` innerhalb eines global gedrehten `Eigenteil` (`teil.drehung !== 0`) wurde der Welt-Versatz `(dx, dy)` in `zieleVerschieben` (`ui/src/zeichenblatt.tsx`) noch nicht in das lokale Bauteilsystem zurückgedreht.
3. **Verbliebene Layout-Abschneidungen bei kleineren Viewports / Skalierung / gespeicherten Breiten:**
   - Bei Auflösungen wie `1280×720` bzw. `1920×1080` unter `125 %` / `150 %` Skalierung und gespeicherten großen Seitenleistenbreiten (`cadstudio_ui_links=340`, `cadstudio_ui_rechts=480`) konnten die ~20 Toolbar-Schaltflächen mehrzeilig umbrechen oder `header`-Texte / breite `<select>`-Elemente die Breite drücken, sodass rechtsseitige oder untere Elemente durch `overflow: hidden` abgeschnitten wurden.

## 2. Umgesetzte Korrekturen

- **`ui/src/ansicht3d.tsx`:**
  - `s.transformAnker.position.copy(boxMitte)` setzt den Transformationsursprung exakt mittig in Weltkoordinaten des ausgewählten Körpers bzw. der Mehrfachauswahl.
  - In `verschieben` bleibt `transformAnker.rotation.set(-Math.PI / 2, 0, 0)` stabil auf den CAD-Weltachsen; in `drehen` berechnet `weltYGrad(dragStartQuat, transformAnker.quaternion)` den Drehwinkel gimbal-lock-frei über Quaternionen.
  - `auswahlGruppe.position.set(0, 0, 0)` und `auswahlGruppe.rotation.set(-Math.PI / 2, 0, 0)` + `updateMatrixWorld(true)` werden beim Drag-Ende sowie bei jedem Neuaufbau zurückgesetzt.
  - `gizmoWarAktivRef` verhindert versehentliches Auswählen/Abwählen direkt nach einer Gizmo-Interaktion; der FreeCAD-Vorschau-Debounce wurde auf `350 ms` verkürzt.
  - Für automatisierte Prüfungen werden `dataset.auswahlBox`, `dataset.gizmoPos`, `dataset.gizmoPx`, `dataset.netzAnzahl` und `dataset.netzBox` auf `ansicht3d-buehne` bereitgestellt.
- **`ui/src/zeichenblatt.tsx` & `ui/src/styles.css`:**
  - `zieleVerschieben` dreht Welt-Deltas `(dx, dy)` bei gedrehtem übergeordneten `Eigenteil` exakt um `-teil.drehung` ins lokale Koordinatensystem.
  - Automatisches **`Mehr ▾`-Menü** (`toolbar-mehr-knopf` / `toolbar-mehr-menu`) über `ResizeObserver` ab `< 1360 px` Werkzeugleistenbreite, damit `Exportieren` immer sichtbar bleibt und kein mehrzeiliger Toolbar-Stau entsteht.
  - Durchgängiges `100dvh` / `max-width: 100vw`, `header`-Umbruchschutz mit Ellipsis auf dem Untertitel, `clamp(...)`-Begrenzung für `.workbench-links` (`22vw`) und `.workbench-rechts` (`27vw`) mit `min-width: 0; max-width: 100%` auf allen inneren Formularen, intern vertikalem Scrollen und dauerhaft sichtbarer `.workbench-statusleiste`.

## 3. Verbindlicher Regressionstest & Visuelle Abnahme

Neu erstellt: [`tests/e2e/cad_studio_1_4_1_stabilization.spec.ts`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/tests/e2e/cad_studio_1_4_1_stabilization.spec.ts)

- **12-Schritte-Maus-Regression:** Quader `80×60×10 mm` -> Duplizieren -> echte Maus-Ziehbewegungen auf dem roten X-Pfeil und grünen Y-Pfeil der `TransformControls` -> Wechsel zwischen beiden Körpern -> mehrfaches grafisches & numerisches Verschieben -> `pruefeSynchronisation` (Gizmo-Mitte = Auswahl-Mitte ±0,5 mm, Auswahl-Box innerhalb FreeCAD-Netz-Box, `netzAnzahl` ohne Geisterkörper) -> Kamera drehen/zoomen -> Undo/Redo -> Speichern, Wiederöffnen (`start-oeffnen`) und FreeCAD-Export (`3MF` & `STL`).
- **Bauteil mit Bohrung, parametrischer Verknüpfung, globalem Versatz & Layout-Matrix:** Simuliert übergroße gespeicherte Seitenleistenbreiten (`340` / `480`) und prüft `1280×720`, `1366×768`, `1920×1080` (`100 %`, `125 %`, `150 %` Zoom) sowie `2560×1440` inklusive `Mehr ▾`-Menü und ohne horizontales/vertikales Überlaufen.
- **Visuell geprüfte Screenshots:**
  - `docs/screenshots/v1_4_1-nach-maus-drag-und-wechsel.png` – Quader 1 & 2 gleichzeitig sichtbar, Auswahlgeometrie deckungsgleich, XYZ-Pfeile mittig im ausgewählten Körper, alle Leisten vollständig sichtbar.
  - `docs/screenshots/v1_4_1-mehrteil-bohrung-1280x720.png` – `E1` & `E2` mit Bohrungen bei `1280×720` mit `Mehr ▾`-Menü, ohne abgeschnittene Elemente.

## 4. Verifikationsergebnisse (nach dem letzten Code-Edit)

| Prüfung | Ergebnis |
| :--- | :--- |
| TypeScript & Produktionsbuild (`tsc --noEmit && vite build`) | **Bestanden** (`0` Fehler, `68` Module in `1.41s`) |
| Vitest (`npm.cmd test`) | **19/19 Dateien**, **117/117 Tests bestanden** |
| Playwright E2E (`npx.cmd playwright test --timeout=90000 --reporter=line` mit `FreeCADCmd.exe`) | **42/42 Tests bestanden** (`2.9m`), inkl. `cad_studio_1_4_1_stabilization.spec.ts` |
| Python / FreeCAD (`python.exe -m unittest discover -s tests -p "test_*.py" -v`) | **153 Tests ausgeführt: 152 bestanden, 1 übersprungen** (`test_registry_auf_dieser_vm_nicht_ausgefuehrt`, Windows-Lauf) |

## 5. Bekannte Einschränkungen & nicht ausgeführte Prüfungen

- **Nicht ausgeführt:** Native Tauri-Desktop-Bundle-Erstellung (`cargo build` / MSVC) und physischer 3D-Testdruck auf dem Bambu Lab P2S.
- **Plattform-Skip:** `test_registry_auf_dieser_vm_nicht_ausgefuehrt` in `tests/test_detect.py` wird auf dem Windows-Testlauf planmäßig übersprungen.
- **Hinweis zur E2E-Testisolation:** `playwright.config.ts` verwendet die isolierten Ports `1429` / `47329` mit `reuseExistingServer: false`.
