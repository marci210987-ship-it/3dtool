# Entwicklungsstatus – CAD Studio 1.1

**Aktiver Branch:** `feature/cad-studio-1.1-ux`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Arbeitspakete (CAD Studio 1.1: AP1–AP10)
- **AP1:** Höhen-Bug beim Schnell-Einfügen behoben (`h_mm` & `z_mm` für alle Grundkörper in `ui/src/grundkoerper.tsx`), Regressionstests (`ui/src/ap1_hoehe.test.tsx`, `tests/test_ap1_stabilitaet.py`).
- **AP2:** Einheitliches Desktop-CAD-Designsystem (`15px`, Hell-/Dunkel-/System-Theme mit Persistenz `cadstudio_theme`), kompakte Status-Leiste im Header.
- **AP3:** Einklappbare und per Maus verstellbare linke Werkzeug- und rechte Eigenschaftenleiste (Breiten gespeichert), verschiebbarer 2D/3D-Splitter, responsive Formulargrids ohne horizontales Scrollen, vollflächige 3D-Bühne.
- **AP4:** 3D-Flächen-Hover-Hervorhebung, Ansichtenwürfel (`Schräg`, `Oben`, `Vorne`, `Hinten`, `Links`, `Rechts`), 3D-Bohrvorschau, schärfere Kantenlinien.
- **AP5:** Lochkreis-Livevorschau (gestrichelter Teilkreis in 2D), Erklärdiagramm, Überlappungs-/Überstandswarnung, nachträgliche Bearbeitung bestehender Lochkreise (`lochkreis_id`), `Abbrechen`-Knöpfe.
- **AP6:** Manuelles Umbenennen von Formen (`form-name`), Reihenfolge-Steuerung (`↑`/`↓`), Abhängigkeits-Badges (`🔗`).
- **AP7:** Startseite klar in CAD-Editor, Zuletzt geöffnete Projekte und Spezialgeneratoren gegliedert; kompakte Wiederherstellungsleiste.
- **AP8:** Moderner Exportdialog mit 3D-Exportvorschau, eingeklappten Technik-Details und prominenter „In Bambu Studio öffnen“-Schaltfläche.
- **AP9/AP10:** Vollständige automatisierte QA (`116` Vitest-Tests, `150` Python/FreeCAD-Tests + `1` übersprungen, `32` Playwright-Tests inkl. Layout-/Theme-Matrix) und `docs/RELEASE_1_1_REPORT.md`.
