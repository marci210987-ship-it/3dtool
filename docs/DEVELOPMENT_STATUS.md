# Entwicklungsstatus – CAD Studio 1.0

**Aktiver Branch:** `feature/cad-studio-1.0`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Arbeitspakete (AP1–AP6)
- **AP1:** Branch-Setup (`feature/cad-studio-1.0`), technische Baseline und Status-Dokumentation (`DEVELOPMENT_STATUS.md`, `KNOWN_ISSUES.md`).
- **AP2:** Erweiterte Grundkörper (`Kugel`, `Kegel / Kegelstumpf`, `Ellipse`), einheitliche Skalierung (`skalierenForm`) sowie zugehörige Python-/FreeCAD- und Vitest-Tests (`tests/test_ap2_primitives.py`, `ui/src/ap2_primitives.test.ts`).
- **AP3:** Einheitliche Boolesche Operationen (`vereinigen`, `abziehen`, `schnittmenge`), erweitertes `BohrungPanel` (Durchgang, Sackloch, Senkung, Schraubenloch M3/M4/M5, Seitenflächen `vorne`/`hinten`/`links`/`rechts`), gleichmäßiges Verteilen (`gruppeVerteilen`) und kompakte Konstruktionshistorie.
- **AP4:** Direkte Projektverwaltung (`💾 Speichern`) und Tastenkürzel in der CAD-Workbench sowie optionaler `open_bambu`-Endpunkt („In Bambu Studio öffnen“) in den Export-Ergebnissen.
- **AP5:** 10-Objekte-E2E-Abnahmesuite (`tests/e2e/cad_studio_1_0_abnahme.spec.ts`), visuelle Screenshot-Prüfung (`1920×1080` und `1280×720`) sowie Fix der 2D-SVG-Maske (`y={cam.y0}`) und kompakter 1280×720-Darstellung.
- **AP6:** Vollständige Gesamtabnahme aller automatisierten Testsuiten (Python/FreeCAD, Vitest, TypeScript/Vite Build, 29 Playwright-E2E-Tests) und Release-1.0-Dokumentation (`docs/RELEASE_1_0_REPORT.md`).

## Technische Entscheidungen
- **CAD-Kern:** FreeCAD 1.1.4 (`FreeCADCmd.exe` + OpenCASCADE) über `CadKernel`-Protokoll (`sidecar/cad_kernel/base.py`); bietet B-Rep-Geometrie, Fillets, Chamfers, Booleans (`Part.fuse`, `Part.cut`, `Part.common`), STEP-, STL- und FCStd-Export.
- **3MF-Export:** Reiner Python-Exporter (`sidecar/cad_kernel/threemf.py`) mit `unit="millimeter"` ohne zusätzliche Abhängigkeiten.
- **Desktop-Start unter Windows:** Da auf diesem Rechner kein Rust/MSVC (`cargo`) installiert ist, startet [CAD-Studio-Starten.bat](../CAD-Studio-Starten.bat) den Python-Sidecar und die Weboberfläche zuverlässig mit sauberem Prozess-Cleanup.
