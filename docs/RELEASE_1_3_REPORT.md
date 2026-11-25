# Release-Bericht – CAD Studio 1.3 (`feature/cad-studio-1.3-interaction`)

**Datum:** 25. November 2026  
**Branch:** `feature/cad-studio-1.3-interaction` (auf Basis von `feature/cad-studio-1.2-ui`, **kein Merge in `main`**)

---

## 1. Fehlerursachen & Umgesetzte Verbesserungen

### 1.1 Saubere Trennung von Auswahl und Werkzeugmodi
- **Ursache des gemeldeten Fehlers:** In `ui/src/zeichenblatt.tsx` war `onFlaecheKlick` von `Ansicht3D` bedingungslos mit `setWerkzeug("bohrung")` verdrahtet, und `ui/src/ansicht3d.tsx` löste `onFlaecheKlick` bei jedem Mausklick auf ein 3D-Mesh aus – unabhängig vom aktiven Werkzeug. Zudem startete der Editor mit `"rechteck"` statt `"wahl"`.
- **Behebung:**
  - Standardwerkzeug auf `"wahl"` (`Auswählen`) umgestellt.
  - Expliziter `interaktionModus` (`"auswahl" | "verschieben" | "drehen" | "flaeche" | "kante"`) zwischen `Zeichnen` und `Ansicht3D`.
  - Flächenwahl für Bohrungen (`interaktionModus === "flaeche"`) wird **ausschließlich** bei ausdrücklich aktiviertem Bohrungswerkzeug ausgelöst.
  - Im Auswahl-, Verschiebe- und Drehmodus wählt ein Klick auf ein 3D-Objekt über parametrische Form-Proxies (`formGruppe`) direkt den angeklickten Grundkörper (`Quader 1`, `Quader 2`, …) und hebt ihn mit einer cyanfarbenen Kontur (`auswahlGruppe`) eindeutig hervor.
  - Ein Klick auf die freie Arbeitsfläche hebt die Auswahl auf; `Escape` beendet das aktive Werkzeug und wechselt zurück in den Auswahlmodus.

### 1.2 Grafisches 3D-Verschiebe- & Drehwerkzeug (`TransformControls`)
- **3D-Achsen-Gizmo:** Integration von `THREE.TransformControls` (`three/examples/jsm/controls/TransformControls.js`) im lokalen Modellkoordinatensystem (`X`: Rot, `Y`: Grün, `Z`: Blau) inklusive XY-, XZ- und YZ-Ebenengriffen.
- **Interaktion & Undo:** Deaktivierung von `OrbitControls` während des Ziehens, Live-Positionsanzeige (`transformInfo`) im 3D-Overlay, Berücksichtigung von `Einrasten` und `Raster` (`0.1`–`10 mm`), Aktualisierung der parametrischen Modelldaten (`formVerschieben3D` / `formDrehen`) als ein einzelner Undo-Schritt nach Abschluss des Ziehens.
- **Workaround für `three@0.169.0`:** In `TransformControls.dispose()` ruft Three.js `0.169.0` fälschlich `this.traverse(...)` auf der `Controls`-Klasse statt auf `getHelper()` auf; beim Cleanup werden deshalb `detach()`, `disconnect()` und die Geometrie-/Material-Freigabe direkt auf `transformHelper` ausgeführt.
- **Drehen & Duplizieren:**
  - Z-Achsen-Drehung für `rechteck` (ohne Keil), `ellipse` und `polygon` (grafisch + numerisch + Schnellbuttons `−90°`, `+90°`, `+45°`, `+15°`). Rotationssymmetrische Körper (`kreis`, `kugel`, `kegel`) zeigen einen klaren Hinweis, dass Kippungen um X/Y vom parametrischen Modell nicht unterstützt werden.
  - **Duplizieren (`Strg+D` / Toolbar):** Kopiert den ausgewählten Körper samt Maßen und Eigenschaften, vergibt einen eindeutigen Namen, wählt die Kopie automatisch aus und aktiviert unmittelbar das Verschiebewerkzeug.
  - **Tastenkürzel (`V`, `G`, `R`, `Strg+D`, `Entf`, `Escape`):** Werden bei Fokus in Eingabe-, Text- oder Auswahlfeldern zuverlässig ignoriert.

### 1.3 Intuitive Körperausrichtung & Stapeln
- Neue Inspector-Sektion **Ausrichten & Stapeln** (`koerper-ausrichten`) mit wählbarem Bezugskörper, optionalem Abstand (mm) und Umschalter **Parametrisch verknüpfen**:
  - `Mittig X/Y`, `Aufsetzen (Z)` (auf die Oberkante des Bezugskörpers), `Links`, `Rechts`, `Vorne`, `Hinten`, `Rechts daneben`, `Dahinter`.

### 1.4 Objektstruktur, Eigenschaftenleiste & Optischer Feinschliff
- **Objektstruktur (`formliste`):** Unterschiedliche SVG-Symbole je Körpertyp (`Quader`, `Zylinder`, `Bohrung`, `Lochkreis`, `Langloch`, `Kugel`, `Kegel`, `Ellipse`, `Vieleck`, `Text`), automatische Namen (`Quader 1`, `Quader 2`, `Bohrung (Kreis) 1`), Doppelklick-Umbenennen (`form-umbenennen-*`), Rechtsklick-Kontextmenü (`baum-kontext`) für Bearbeiten/Verschieben/Duplizieren/Umbenennen/Löschen; `Import & eigene Vorlagen` kompakt eingeklappt.
- **Eigenschaftenleiste:** Einheitliche `(mm)`-Beschriftungen (`Breite (mm)`, `Tiefe (mm)`, `Höhe (mm)`, `X (mm)`, `Y (mm)`, `Z (mm)`), kein Abschneiden am rechten Fensterrand (`overflow-x: hidden`), spezialisierte Werkzeuge (`Bohrung`, `Lochkreis`) blenden redundante Formulare aus.
- **Feinschliff:** `15px`-Basisschrift, `17px`-Toolbar-Icons, `104px`-Ansichtenwürfel, neutral integrierte `Schnell einfügen`-Leiste ohne großflächig grünen Hintergrund, konsistente blaue Auswahlfarbe (`#0284c7`), bereinigte Projektbezeichnungen auf der Startseite ohne rohen Pfad als Primärinfo.

---

## 2. Visuelle Abnahme (Screenshots)

| Ansicht | Datei |
|---|---|
| Zwei Quader, +80 mm X, Verschiebewerkzeug (Hell) | [v1_3-zwei-quader-verschieben-hell.png](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/screenshots/v1_3-zwei-quader-verschieben-hell.png) |
| Körper stapeln & mittig ausrichten (Dunkel) | [v1_3-stapeln-dunkel.png](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/screenshots/v1_3-stapeln-dunkel.png) |
| Aktives Bohrungswerkzeug ohne Redundanz (Dunkel) | [v1_3-bohrung-dunkel.png](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/screenshots/v1_3-bohrung-dunkel.png) |
| 1366×768 Layout, 3D-XYZ-Gizmo & Objektbaum (Hell) | [v1_3-objektbaum-eigenschaften-hell.png](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/screenshots/v1_3-objektbaum-eigenschaften-hell.png) |

---

## 3. Testergebnisse (nach der letzten Code-Änderung)

| Prüfung | Ergebnis |
|---|---|
| `npm.cmd run build` (`tsc --noEmit && vite build`) | **Bestanden** (`✓ built in 1.40s`) |
| `npm.cmd test` (Vitest) | **Bestanden** (`19` Testdateien, `117` Tests) |
| Python / FreeCAD (`unittest discover -s tests -p "test_*.py" -v`) | **Bestanden** (`150` bestanden, `1` übersprungen: `test_registry_auf_dieser_vm_nicht_ausgefuehrt`) |
| Playwright E2E (`npx.cmd playwright test --timeout=90000`) | **Bestanden** (`36/36` Tests inkl. `cad_studio_1_3_abnahme.spec.ts` mit FreeCAD) |

---

## 4. Bekannte Einschränkungen & Nicht ausgeführte Prüfungen

- **Parametrisches Drehmodell:** Das bestehende Datenmodell unterstützt Z-Achsen-Drehungen für Rechtecke (ohne Keil), Ellipsen und Vielecke; freie 3D-Kippungen um X/Y werden vom 2D-Extrusionsmodell bewusst nicht abgebildet.
- **Nicht ausgeführt:** Nativer Tauri-/Rust-Desktop-Build (`cargo`/MSVC Build Tools auf diesem System nicht installiert) und physischer Testdruck auf dem Bambu Lab P2S.
