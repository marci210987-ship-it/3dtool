# Startanleitung für den lokalen Praxistest (Windows)

Diese Anleitung beschreibt den einfachen Start von **CAD Studio 1.1** (`feature/cad-studio-1.1-ux`) auf deinem Windows-PC.

---

## 1. Geprüfte Voraussetzungen auf diesem PC

| Komponente | Status | Hinweis |
|---|---|---|
| **FreeCAD 1.1.4** | **Bereit** | Gefunden unter `C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe`. |
| **Python 3.11.14** | **Bereit** | Über FreeCAD mitgeliefert (`C:\Program Files\FreeCAD 1.1\bin\python.exe`). Das Startskript nutzt dieses Python automatisch. |
| **Node.js v24.20.0 & npm-Pakete** | **Bereit** | `node_modules` ist im Projektordner installiert. |
| **Rust / `cargo` (für native Tauri-App)** | **Nicht installiert** | Für die **Browser-Version** (identische Oberfläche, 3D-Ansicht und FreeCAD-Export) nicht nötig. Für einen lokalen Desktop-Build (`cargo tauri dev/build`) müssten Rust (`rustup`) und die MSVC-Build-Tools nachinstalliert werden. |

---

## 2. Anwendung mit einem Klick starten

1. Öffne im Explorer den Projektordner:
   `C:\Users\frohn\.gemini\antigravity\scratch\3dtool`
2. Mache einen Doppelklick auf **`CAD-Studio-Starten.bat`**.
3. Das Skript:
   - prüft Python und FreeCAD 1.1.4,
   - startet den Python-Sidecar (`http://127.0.0.1:47321`) und das Frontend (`http://127.0.0.1:1420`) automatisch im Hintergrund,
   - öffnet **CAD Studio** direkt in deinem Standardbrowser.

---

## 3. Sauber beenden (keine Restprozesse)

- Wechsle zurück in das geöffnete Konsolenfenster von `CAD-Studio-Starten.bat` und drücke **[Enter]** (oder `Strg+C`).
- Das Skript beendet daraufhin automatisch sowohl das Frontend als auch den Python-Sidecar samt Kindprozessen (`taskkill /T /F`).

---

## 4. Kurzer Leitfaden für deinen Praxistest (Phase 2.1 – Flansch-Szenario)

1. Klicke auf der Startseite auf **„Neues Bauteil konstruieren“**.
2. Du siehst die neue **CAD-Workbench** ohne Seiten-Scrollen, standardmäßig in der **Geteilten Ansicht (2D + 3D)**.
3. Wähle in der grünen Leiste **„Zylinder / Kreis“** mit `Ø 90` und `H 5` → `+ Hinzufügen`.
4. Klicke links auf **`◎ Bohrung`**: `Ø 14`, **„Mittig auf Grundform“** → **„Bohrung setzen“**.
5. Klicke links auf **`◌ Lochkreis`**: `Anzahl = 10`, `Bohrungs-Ø = 12`, `Teilkreis-Ø = 65`, `Startwinkel = 0` → **„Lochkreis erzeugen“** (der Mittelpunkt `(45 / 45)` wird automatisch übernommen).
6. Prüfe links/rechts die **3D-Ansicht** (aktualisiert automatisch auf `90 × 90 × 5 mm`) und teste **„⊡ Einpassen“** sowie das Mausrad-Zoomen.
7. Klicke oben rechts auf **„Exportieren →“ → „Alle Teile berechnen“**, um **STL, 3MF, STEP und FCStd** zu erzeugen.

---

## 5. Stand der Phase-2-Anforderungen

- **Vollständig umgesetzt & getestet (CAD Studio 1.1):**
  - Eigenteil-Editor als zentrale Desktop-CAD-Workbench (Hell-/Dunkel-/System-Design, einklapp- & verstellbare Seitenleisten, verschiebbarer 2D/3D-Splitter, kein horizontales Scrollen).
  - Grundkörper per Maß (`h_mm` & `z_mm` individuell je Körper), direkte 3D-Flächen- & Kantenauswahl mit Ansichtenwürfel, Lochkreis-Livevorschau & nachträgliche Bearbeitung.
  - Validierte **3MF-**, **STL-**, **STEP-** und **FCStd-Exporte** inkl. **„In Bambu Studio öffnen“**.
  - `150` Python-/FreeCAD-Tests (`1` übersprungen), `116` Vitest-Tests, Produktionsbuild und `32/32` Playwright-Tests bestanden.
- **Noch offen / nicht lokal ausgeführt:**
  - Nativer Windows-Tauri-Desktop-Build auf diesem PC (`cargo` / Rust fehlt lokal).
  - Physischer Testdruck neuer 1.1-Konstruktionen auf dem Bambu Lab P2S.
