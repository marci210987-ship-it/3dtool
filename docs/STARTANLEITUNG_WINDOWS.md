# Startanleitung für den lokalen Praxistest (Windows)

Diese Anleitung beschreibt den einfachen Start der aktuellen **Phase-2-Version** (`feature/phase-2-central-editor-and-kernel`) auf deinem Windows-PC.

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

## 4. Kurzer Leitfaden für deinen Praxistest (Phase 2)

1. Wähle auf der Startseite **„Eigene Teile zeichnen“**.
2. Teste oben in der Werkzeugleiste **„Vollbild“**, um die maximale Zeichenfläche zu nutzen.
3. Erstelle in der grünen Leiste **„Schnell einfügen (Maße in mm)“** eine **Platte / Quader** (z. B. `100 × 60 × 6 mm`).
4. Wähle in derselben Leiste **„Bohrung (Loch)“** mit `Ø 12` und **„Mittig auf Grundform“** → `+ Hinzufügen`.
5. Füge eine weitere Bohrung `Ø 5` über **„Über Randabstände“** (z. B. `10 mm von rechts`, `10 mm von unten`) hinzu.
6. Klicke im Zeichenblatt auf das Breitenmaß `100` und ändere es auf `140` + **Enter** → prüfe, ob die mittige und die randgebundene Bohrung automatisch korrekt mitwandern und die **3D-Ansicht** sich automatisch aktualisiert.
7. Klicke auf **„Weiter zur Konstruktion“ → „Alle Teile berechnen“** und prüfe die erzeugten **STL-, 3MF-, STEP- und FCStd-Dateien**.

---

## 5. Stand der Phase-2-Anforderungen

- **Vollständig umgesetzt & getestet:**
  - Eigenteil-Editor als zentrale Oberfläche (Grundkörper per Maß, Bohrungen mittig oder per Randabstand ohne Koordinatenrechnen, direkte Durchmesser-Eingabe, Vollbild-Zeichenfläche, automatische Live-3D-Vorschau, mitwandernde Elemente bei Maßänderung).
  - `CadKernel`-Schnittstelle sowie **3MF-** und **STEP-Export** zusätzlich zu STL/FCStd.
  - Alle `146` Python-/FreeCAD-Tests, `110` Vitest-Tests, Produktionsbuild und Live-Playwright-UI-Test bestanden.
- **Noch offen (bewusst für spätere Phasen / Hardware):**
  - Eingebetteter CAD-Kern (`build123d`) ohne externes FreeCAD (erfordert Paketierung/Abstimmung).
  - Interaktives 3D-Flächen-Picking direkt im 3D-Viewport (Phase 3/4).
  - Nativer Windows-Tauri-Desktop-Build auf diesem PC (`cargo` / Rust fehlt lokal).
