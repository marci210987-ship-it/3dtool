# Abschlussbericht Phase 2: Zentraler Eigenteil-Editor, Randabstände, CAD-Kern-Abstraktion & 3MF/STEP-Export

**Branch:** `feature/phase-2-central-editor-and-kernel`  
**Datum:** 25. November 2026  
**Basis:** `feature/phase-1-stabilization`

---

## 1. Durchgeführte Maßnahmen

### 1.1 Eigenteil-Editor als zentrale Konstruktionsoberfläche (Tinkercad-Prinzip)
- **Schnell-Einfügen per Maß (`ui/src/grundkoerper.tsx`):**
  - Direkt oberhalb der Zeichenfläche lassen sich Grundkörper (**Platte / Quader**, **Zylinder / Scheibe**, **Rohr / Ring** inkl. automatischer Zentrierung) sowie **Bohrungen (Ø mm)** ohne manuelles Koordinatenrechnen direkt über ihre Abmessungen hinzufügen.
  - Bohrungen können beim Erstellen sofort **mittig auf die Grundform** oder über **Randabstände** (`von links` / `von rechts` / `Mitte X`, `von unten` / `von oben` / `Mitte Y`) platziert werden.
- **Dauerhafte Randabstands- & Zentrierungsbedingungen (`sidecar/bedingungen.py`, `ui/src/bedingungen.tsx`):**
  - Neuer Bedingungstyp `randabstand` (ergänzend zu `mittig`, `abstand`, `gleich`, `parallel`) in Python und TypeScript.
  - Im Eigenschaften-Panel der gewählten Form (`ui/src/zeichenblatt.tsx`) stehen **Durchmesser Ø (mm)** direkt für Kreise sowie **„Dauerhaft mittig“** und **„Randabstand setzen“** bereit.
  - Bei nachträglichen Maßänderungen an der Bezugsform (z. B. Breite `100 → 140 mm` direkt auf dem Maß im Zeichenblatt) wandern mittige und randgebundene Bohrungen automatisch mit – sowohl in der 2D-Zeichenfläche als auch in der 3D-Vorschau und beim Export.
- **Vollbild-Zeichenfläche (`ui/src/zeichenblatt.tsx`, `ui/src/styles.css`):**
  - Neuer Umschalter **„Vollbild“ / „Normalansicht“** (`data-testid="vollbild-an"`); die Zeichenfläche nutzt im Vollbild bis zu `78vh` Höhe und die volle verfügbare Fensterbreite (`max-width: 100%`).

### 1.2 CAD-Kern-Abstraktion & 3MF-/STEP-Export
- **`sidecar/cad_kernel/`:**
  - `CadKernel`-Protokoll (`sidecar/cad_kernel/base.py`) als saubere Schnittstelle für austauschbare CAD-Kerne definiert.
  - Reiner Python-3MF-Exporter und -Validator (`sidecar/cad_kernel/threemf.py`: `schreibe_3mf`, `pruefe_3mf`) mit `unit="millimeter"` und vollständiger 3MF-Paketstruktur (`[Content_Types].xml`, `_rels/.rels`, `3D/3dmodel.model`).
- **Worker, Server & UI (`sidecar/fc_worker.py`, `sidecar/server.py`, `ui/src/start_ansichten.tsx`):**
  - Jeder erfolgreiche Export erzeugt nun zusätzlich zur `.stl`- und `.FCStd`-Datei auch eine validierte `.3mf`-Datei (Bambu Studio) und eine `.step`-Datei.
  - Alle vier Formate (`STL`, `3MF`, `STEP`, `FCStd`) werden über `/datei` ausgeliefert und in `ErgebnisAnsicht` verlinkt.
- *Hinweis zur `build123d`-Option:* `build123d` ist auf dem Zielsystem nicht vorinstalliert (`build123d: False`) und wurde gemäß Regel („keine systemweiten Installationen ohne Rückfrage / keine unnötigen neuen Abhängigkeiten“) nicht nachinstalliert; die neue `CadKernel`-Schnittstelle bereitet einen späteren Austausch sauber vor.

---

## 2. Praktische UI- & Test-Verifikation (25.11.2026)

| Prüfung | Ergebnis | Details |
|---|---|---|
| **Live-UI-Konstruktion via Playwright (`tests/e2e/phase2_konstruktion.spec.ts`)** | **Bestanden (5,5 s / 8,6 s gesamt)** | Echter Chromium-Lauf (1920×1080) gegen Vite + Python-Sidecar + FreeCAD 1.1.4: Vollbild aktiviert → Platte `100×60×6 mm` per Maß erstellt → mittige Bohrung `Ø 12 mm` gesetzt → Eckbohrung `Ø 5 mm` per Randabstand (`10 mm` rechts/unten) gesetzt → Breite auf `140 mm` geändert → automatische 3D-Vorschau (`aktuell`, `140 × 60 × 6 mm`) → Export mit `STL`, `3MF`, `STEP` und `FCStd`. |
| **Vitest (`npm.cmd test`)** | **Bestanden** | **16 Testdateien, 110 Tests bestanden** (inkl. `ui/src/phase2_ux.test.tsx`). |
| **TypeScript & Build (`npm.cmd run build`)** | **Bestanden** | `tsc --noEmit` und `vite build` ohne Fehler (`index`: `322,19 kB`, `three`: `498,22 kB`). |
| **Python + FreeCAD 1.1.4 (`unittest discover -s tests -p "test_*.py"`)** | **Bestanden** | **146 Tests in 176,38 s ausgeführt** (145 bestanden, 1 übersprungen wie im Basisstand, **0 `ResourceWarning`s**), inkl. `tests/test_phase2_ux_and_export.py`. |
| **Rust / Tauri-Desktop-Start** | **Nicht ausgeführt** | `cargo` auf diesem System nicht installiert. |

---

## 3. Nächste Schritte (Phase 3 / Ausblick)
- Einführung eines parametrischen Feature-Baums (auf Basis der jetzt verankerten UX-Prinzipien) sowie 3D-Flächen-Picking im Three.js-Viewport (Phase 3/4).
- Optional: Entscheidung, ob `build123d` als eingebetteter Python-Kern (ohne externes FreeCAD) in einer Folgephase gebündelt werden soll.
