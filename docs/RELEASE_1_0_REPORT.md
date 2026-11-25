# Release-Bericht: CAD Studio 1.0

**Branch:** `feature/cad-studio-1.0`  
**Datum:** 25. November 2026  
**Status:** Softwareseitig abgenommen (alle automatisierten Python-/FreeCAD-, Vitest-, Build- und Playwright-E2E-Tests bestanden)

---

## 1. Soll-Ist-Abgleich (Gesamtentwicklungsauftrag 1.0)

| Anforderungsbereich | Klassifizierung | Ist-Stand / Nachweis |
| :--- | :--- | :--- |
| **Bildschirmfüllende CAD-Workbench (`2D` / `Geteilt` / `3D`)** | **Vollständig umgesetzt und getestet** | `100vh`-Layout ohne Seiten-Scrollen bei `1920×1080` & `1280×720`, feste CAD-Kamera mit Zoom/Pan/`Einpassen`, `Zahlfeld`-Dezimaleingabe ([zeichenblatt.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/zeichenblatt.tsx), [felder.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/felder.tsx)). |
| **Grundkörper direkt über Maße & Transformationen** | **Vollständig umgesetzt und getestet** | Platte/Quader, Zylinder, Rohr/Ring, Kugel, Kegel/Kegelstumpf, Ellipse, Vieleck, Langloch, Text (5×7-Pixelschrift), SVG/DXF-Import, Skalieren (`skalierenForm`, `×1,5` / `×0,5`) ([grundkoerper.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/grundkoerper.tsx), [test_ap2_primitives.py](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/tests/test_ap2_primitives.py)). |
| **Boolesche Operationen & vereinheitlichtes Bohrungswerkzeug** | **Vollständig umgesetzt und getestet** | `vereinigen` (`Part.fuse`), `abziehen` (`Part.cut`), `schnittmenge` (`Part.common`); Durchgang, Sackloch, Senkung, Schraubenlöcher (M3/M4/M5), mittig, Randabstand, radial, Seitenflächen (`vorne`, `hinten`, `links`, `rechts`) ([lochkreis_panel.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/lochkreis_panel.tsx), [fc_worker.py](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/sidecar/fc_worker.py)). |
| **Direkte 3D-Flächen- & Kantenauswahl** | **Vollständig umgesetzt und getestet** | Klick auf 3D-Modell in [ansicht3d.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/ansicht3d.tsx) erkennt Fläche (`oben`, `vorne`, `hinten`, `links`, `rechts`) inkl. Modellkoordinate und öffnet das Bohrungswerkzeug; „Kante wählen“ / Shift+Klick öffnet die Kantenbearbeitung (oben/unten). |
| **Parametrischer Feature-Baum & Skizzenbedingungen** | **Teilweise umgesetzt** | Feature-Liste mit Abhängigkeits-Badge (`🔗`), Reihenfolge-Steuerung (`↑` / `↓`), direktes Editieren/Löschen jeder Form, permanente Bedingungen (`mittig`, `abstand`, `randabstand`, `gleich`, `parallel`), Live-Maßbearbeitung; *offen:* separates Unterdrücken einzelner Features im Worker sowie parametrische Multi-Sketch-Ebenen. |
| **Fangpunkte (Grid, Ecken, Kanten, Mittelpunkte)** | **Vollständig umgesetzt und getestet** | `fangpunkteVon()`, `einrasten()`, `verschiebenMitFang()` auf allen 9 Box-Punkten, Polygon-Ecken, gedrehten Rechteck-Ecken plus visuelle `fangLinien` ([zeichnen.ts](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/zeichnen.ts)). |
| **Musterwerkzeuge (Linear, Kreisförmig, Verteilen)** | **Vollständig umgesetzt und getestet** | `LochkreisPanel` (mit automatischer Mittelpunktsübernahme), lineares Raster (`gitter` / `reihe`), `gruppeVerteilen`, Spiegeln ([lochkreis_panel.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/lochkreis_panel.tsx), [zeichenblatt.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/zeichenblatt.tsx)). |
| **Autosave & Projektwiederherstellung** | **Vollständig umgesetzt und getestet** | Automatische lokale Wiederherstellungskopie bei jeder Änderung ([sicherung.ts](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/sicherung.ts)) + „Wiederherstellen“-Dialog, Zuletzt-geöffnet-Liste, direktes `💾 Speichern` in der Workbench (`workbench-speichern`). |
| **Undo / Redo & Tastenkürzel** | **Vollständig umgesetzt und getestet** | Vollständiger Undo/Redo-Verlauf (`Rückgängig`/`Wiederholen`, `Strg+Z`/`Strg+Y`), `Strg+S` (Speichern), `Strg+D` (Duplizieren), `F` (Einpassen), `Entf` (Löschen), `Esc` (Abbrechen). |
| **Exporte & Bambu-Studio-Integration** | **Vollständig umgesetzt und getestet** | Validierte Exporte für **STL**, **3MF** (`unit="millimeter"`), **STEP**, **FCStd** inkl. `stlcheck` und optionalem `open_bambu` („In Bambu Studio öffnen“). |
| **Spezialgeneratoren** | **Vollständig umgesetzt und getestet** | Schubladen-Konfigurator (`hausraster 0.2-qs1`), Ersatzteile, Kabelmanagement, Elektronikgehäuse vollständig erhalten. |
| **Windows-Start & Installation (Browser/Sidecar)** | **Vollständig umgesetzt und getestet** | Ein-Klick-Start via [CAD-Studio-Starten.bat](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/CAD-Studio-Starten.bat) inkl. FreeCAD-1.1.4-Erkennung und Prozess-Cleanup ([STARTANLEITUNG_WINDOWS.md](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/STARTANLEITUNG_WINDOWS.md)). |
| **Nativer Tauri-Desktop-Installer (`cargo` / MSI / Setup.exe)** | **Technisch blockiert** | Auf diesem Rechner sind `cargo` (Rust) und MSVC-Build-Tools nicht installiert (`nicht ausgeführt`). |
| **Physischer Testdruck auf Bambu Lab P2S** | **Nicht umgesetzt** | Hardware-Drucktest steht zur persönlichen Produktabnahme noch aus (`nicht ausgeführt`). |

---

## 2. Prüfung der Playwright-Testanpassungen

Ein vollständiger Abgleich (`git diff feature/phase-2-1-cad-workbench -- tests/e2e/`) bestätigt, dass bei allen Anpassungen **keine ursprünglichen funktionalen Prüfungen entfernt oder abgeschwächt** wurden. Es wurden ausschließlich geänderte UI-Selektoren aus Phase 2.1 / AP5 nachgezogen (`neues-bauteil`, `header .marke`, `weiter-export`, `teil-hoehe`, `form-x`, `<details>`-Aufklappen, `blattKoordinaten`-Seitenverhältnis für nicht-quadratische SVGs, `Tab` bei `Zahlfeld`) und neue E2E-Tests ergänzt.

---

## 3. Automatisierte Testergebnisse (nach dem letzten Code-Edit)

| Testsuite | Befehl | Ergebnis |
| :--- | :--- | :--- |
| **Frontend Unit & UI (Vitest)** | `npm.cmd test` | **18 Testdateien, 114 Tests bestanden**, **0 Fehler** (`10.35 s`) |
| **TypeScript & Production Build** | `npm.cmd run build` (`tsc --noEmit && vite build`) | **Erfolgreich** (`1.34 s`, `three`-Chunk `498.23 kB`) |
| **Playwright E2E (inkl. FreeCAD 1.1.4)** | `npx.cmd playwright test --timeout=90000` | **30 / 30 Tests bestanden**, **0 Fehler** (`1.6 m`) |
| **Python + FreeCAD 1.1.4** | `python.exe -m unittest discover -s tests -p "test_*.py" -v` | **148 bestanden**, 1 plattformbedingt übersprungen (`test_registry_auf_dieser_vm_nicht_ausgefuehrt`), **0 Fehler** (`176.7 s`, unveränderter Python-Stand) |

---

## 4. Visuelle UX-Prüfung (Screenshots)

- [Startseite (1920×1080)](screenshots/v1-startseite.png)
- [CAD-Workbench Geteilt 2D + 3D (1920×1080)](screenshots/v1-workbench-split.png)
- [CAD-Workbench Kompakt (1280×720)](screenshots/v1-workbench-1280x720.png)

---

## 5. Start unter Windows

1. Voraussetzung: **FreeCAD 1.1.x** (`C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe` wird automatisch erkannt), Python und Node.js.
2. Doppelklick auf [CAD-Studio-Starten.bat](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/CAD-Studio-Starten.bat) (Details in [STARTANLEITUNG_WINDOWS.md](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/docs/STARTANLEITUNG_WINDOWS.md)).
