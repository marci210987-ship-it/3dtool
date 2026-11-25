# Abschlussbericht Phase 1: Stabilisierung und technische Konsolidierung

**Branch:** `feature/phase-1-stabilization`  
**Datum:** 25. November 2026  
**Basis-Version:** `0.6.0` (Commit `d48a2f7`)

---

## 1. Durchgeführte Maßnahmen

### 1.1 Git-Branch & Technische Baseline
- Separater Entwicklungsbranch `feature/phase-1-stabilization` angelegt.
- Bestandsaufnahme als technische Baseline unter [docs/PROJECT_AUDIT.md](PROJECT_AUDIT.md) dokumentiert.
- Roadmap ([docs/ROADMAP.md](ROADMAP.md)) und Architektur-Dokumentation ([docs/ARCHITECTURE.md](ARCHITECTURE.md)) erstellt.

### 1.2 Worker-Lifecycle, ResourceWarnings & Fehlerbehandlung
- **`FreeCADSession` (`sidecar/engine.py`):**
  - Context-Manager (`__enter__`/`__exit__`) ergänzt.
  - Deterministisches Schließen aller Ressourcen in `close()` (`datei`, `sock`, `proc.stdin`/`stdout`/`stderr`, Thread-Join auf `_reader_thread`, Entfernen des `portfile`, gestuftes `wait` → `terminate` → `kill`).
  - Aufräumen bereits bei Fehlern während `start()`.
  - Saubere Fehlerbehandlung in `request()` für `TimeoutError`, `OSError`, unerwartetes Verbindungsende und ungültiges JSON inklusive Anhängen der letzten Worker-Logzeilen.
  - `vorschau_bauen()` fängt Startfehler von `FreeCADSession` sauber ab und liefert ein strukturiertes Fehlerobjekt statt einer unbehandelten Exception.
- **FreeCAD-Worker (`sidecar/fc_worker.py`):**
  - `_neu_laden()` nutzt nun konsistent `_genaue_bbox(shape)` (`optimalBoundingBox()`) statt `shape.BoundBox`.
  - `serve()` schließt `mit_datei`, `conn` und `sock` sauber im `finally`-Block.
- **Frontend-API & 3D-Ansicht (`ui/src/api.ts`, `ui/src/ansicht3d.tsx`):**
  - `api()` erneuert bei `HTTP 403` (z. B. nach Sidecar-Neustart) einmalig das Sitzungstoken und liest strukturierte `fehler`-Texte aus der HTTP-Antwort.
  - `ansicht3d.tsx` unterscheidet im Fehlerfall zwischen Netzwerkausfall (`TypeError`) und konkreten Backend-Fehlermeldungen.

### 1.3 UI-Modularisierung, Build-Optimierung & Responsives Layout
- **Modularisierung (`ui/src/App.tsx`):**
  - Datenmodell-/Mapping-Helfer und Typen (`Plan`, `Ergebnis`, `BEREICHE`, `anProjekt`, `boxVonServer`, etc.) nach `ui/src/projekt_mapper.ts` ausgelagert.
  - Ansichten `Start`, `Einstellungen` und `ErgebnisAnsicht` nach `ui/src/start_ansichten.tsx` ausgelagert.
- **Vite Code-Splitting (`vite.config.ts`):**
  - `three` wird in einen eigenen Chunk (`three-*.js`, `498,22 kB`) ausgelagert; der Hauptchunk (`index-*.js`) sinkt von `811,57 kB` auf `313,32 kB`. Keine Chunk-Größenwarnung mehr beim Produktionsbuild.
- **Responsives Layout (`ui/src/styles.css`, `ui/src/ansicht3d.tsx`):**
  - `main` nutzt `max-width: min(1680px, 100%); margin: 0 auto;` statt starrer `1180px` Begrenzung – bessere Flächenausnutzung bei `1920×1080`, `2560×1440` und maximierten Fenstern.
  - `.editor` und `.zeichnen` verwenden flexible `minmax(...)`-Spalten; neuer Breakpoint `@media (max-width: 1120px)` verhindert ein Zusammenquetschen der Zeichenfläche bei `1280×720` / schmaleren Fenstern.
  - `.buehne` nutzt `min-height: clamp(320px, 44vh, 560px)` und `ansicht3d.tsx` übernimmt die tatsächliche Containerhöhe dynamisch im `ResizeObserver`.

### 1.4 Geometrische Genauigkeit & Regressionstests
- Neue Python-Tests in `tests/test_phase1_regression.py` (5 Tests):
  - `ResourceWarning`-Freiheit bei fehlerhaftem Worker-Start und regulärer FreeCAD-Sitzung.
  - Klare Fehlermeldung bei `request()` ohne aktive Sitzung und bei Worker-Startfehler in `vorschau_bauen()`.
  - Geometrische Verifikation: `80 × 80 × 8 mm` Platte mit per Skizzenbedingung `mittig` platzierter Mittelbohrung (`r = 5 mm`) und 6er-Lochkreis (`R = 25 mm`, `60°`-Abstand, `r = 3 mm`). Bestätigt exakte Übereinstimmung zwischen `vorschau_bauen` und `generiere`-Export, analytischem Soll-Volumen sowie wiederholbarer parametrischer Höhenänderung (`8 mm → 14 mm`).
- Neue Frontend-Tests in `ui/src/phase1_regression.test.ts` (3 Tests):
  - Exakte mittige Bohrungsplatzierung per `ausrichten()`.
  - Exakte Winkelabstände im `kreismuster()` (`60°` Vollkreis, `60°` auf `180°`-Bogen).
  - Einmalige Token-Erneuerung bei `HTTP 403` in `api()`.

---

## 2. Prüfergebnisse (25.11.2026)

| Prüfung | Ergebnis | Details |
|---|---|---|
| `npm.cmd test` (Vitest) | **Bestanden** | **15 Testdateien, 109 Tests bestanden** (inkl. 3 neuer Phase-1-Tests). |
| `npm.cmd run build` (`tsc --noEmit && vite build`) | **Bestanden** | Keine Typfehler; Chunks `313,32 kB` (`index`) und `498,22 kB` (`three`). |
| `python.exe -m unittest discover -s tests -p "test_*.py"` (mit FreeCAD 1.1.4) | **Bestanden** | **142 Tests in 168,94 s ausgeführt** (141 bestanden, 1 übersprungen wie im Basisstand). **Keine `ResourceWarning`s mehr.** |
| Tauri / Rust (`cargo check` / Desktop-Start) | **Nicht ausgeführt** | `cargo` (Rust-Toolchain) ist auf diesem System nicht installiert. |
| Playwright E2E / Live-Browser-Klicktest | **Nicht ausgeführt** | In dieser Phase nicht ausgeführt; Unit- und Integrationsprüfungen decken API, Geometrie und UI-Komponenten ab. |

---

## 3. Offene Punkte & Umgebungsvoraussetzungen (Windows / Tauri)

- **Rust / Tauri-Build:** Für lokale Desktop-Builds (`cargo tauri build` / `cargo check`) werden Rust (`rustup` / `cargo`), das MSVC-Build-Toolset und WebView2 benötigt.
- **Python / PowerShell:** Auf Windows mit restriktiver PowerShell-ExecutionPolicy muss `npm.cmd` statt `npm` genutzt werden; für lokale Python-Läufe empfiehlt sich das eingebettete Python (`scripts/python_einbetten.py`) oder `C:\Program Files\FreeCAD 1.1\bin\python.exe`.
- **Nächste Schritte:** Nach Freigabe dieses Berichts folgt **Phase 2** (Kapselung hinter `cad_kernel` und Integration eines eingebetteten OCCT-Kerns wie `build123d` ohne externe FreeCAD-Pflicht).
