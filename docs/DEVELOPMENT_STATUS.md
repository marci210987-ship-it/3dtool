# Entwicklungsstatus – CAD Studio 1.0

**Aktiver Branch:** `feature/cad-studio-1.0`  
**Letzte Aktualisierung:** 25. November 2026

## Aktuelles Arbeitspaket
- **AP1:** Entwicklungsplan, Dokumentation und Branch-Setup (abgeschlossen).
- **Nächster Schritt:** **AP2** – Erweiterte Grundkörper (`Kugel`, `Kegel / Kegelstumpf`, `Ellipse`), einheitliche Skalierung und zugehörige Geometrie-/Unit-Tests.

## Fertiggestellte Funktionen (Baseline Phase 2.1)
- Bildschirmfüllende CAD-Workbench ohne vertikales Seiten-Scrollen (`2D` / `Geteilt` / `3D`, feste CAD-Kamera mit Zoom/Pan/`Einpassen`).
- Grundkörper per Maß (`Platte/Quader`, `Zylinder`, `Rohr/Ring`), `Bohrung` (mittig, Randabstand, radial), `Lochkreis` (mit automatischer Mittelpunktsübernahme).
- Rechteck, Kreis, Langloch, Vieleck (mit Eckenradius, Punkteditor), Text (5×7-Pixelschrift), SVG/DXF-Import, Keil, Schräge, Fasen/Rundungen, Seitenlöcher, Drehprofil.
- Dauerhafte Skizzenbedingungen (`mittig`, `abstand`, `randabstand`, `gleich`, `parallel`), Live-Bohrungswarnungen, Muster/Spiegeln/Ausrichten.
- Exporte: STL (mit doppelter Mesh-Prüfung), 3MF (`unit="millimeter"`), STEP, FCStd.
- Spezialgeneratoren: Schubladen-Konfigurator (`hausraster 0.2-qs1`), Ersatzteile (8 Teile), Kabelmanagement (5 Systemteile), Elektronikgehäuse.

## Offene Aufgaben bis 1.0
- **AP2:** Grundkörper `Kugel`, `Kegel / Kegelstumpf`, `Ellipse`, Skalieren-Werkzeug.
- **AP3:** Einheitliche Boolesche Operationen (`Vereinigen`, `Abziehen`, `Schnittmenge`), vereinheitlichtes Bohrungswerkzeug (Durchgang, Sackloch, Senkung, Schraubenloch, Seitenflächen), gleichmäßiges Verteilen, Konstruktionshistorie-Ansicht.
- **AP4:** Direkte Projektverwaltung in der Workbench (Neu, Öffnen, Speichern, Speichern unter), Tastenkürzel (`Strg+S`, `Strg+D`, `F`), optionales Öffnen in Bambu Studio.
- **AP5:** Vollständige 10-Objekte-Abnahme-Testsuite (inkl. Fehler-/Resilienztests) + visuelle Screenshot-UX-Prüfung (`1920×1080` und `1280×720`).
- **AP6:** Abschließende Gesamtabnahme & `docs/RELEASE_1_0_REPORT.md`.

## Technische Entscheidungen
- **CAD-Kern:** FreeCAD 1.1.4 (`FreeCADCmd.exe` + OCCT) wird beibehalten; es bietet bereits vollständige B-Rep-Geometrie, Fillets, Chamfers, Lofts, Booleans, STEP- und STL-Export sowie 146 bestandene Python-/FreeCAD-Tests. Eine Migration auf `build123d` ist aktuell nicht erforderlich und würde ohne Paket-Installation keine Vorteile bringen.
- **3MF-Export:** Reiner Python-Exporter (`sidecar/cad_kernel/threemf.py`) ohne zusätzliche Abhängigkeiten.
