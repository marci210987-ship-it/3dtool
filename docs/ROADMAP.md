# Roadmap: CAD Studio

**Ziel:** Entwicklung von CAD Studio zu einem eigenständigen, stabilen und intuitiven parametrischen 3D-CAD-Programm für den privaten 3D-Druck. CAD Studio kombiniert die einfache, einsteigerfreundliche Bedienbarkeit von **Tinkercad** mit der **geometrischen Genauigkeit parametrischer CAD-Systeme** – ausdrücklich ohne die komplizierte Benutzerführung von FreeCAD.

---

## Verbindliche Bedien- und UX-Prinzipien (umgesetzt in CAD Studio 1.0)

- **Grundkörper direkt über Maße erstellen:** Platte/Quader, Zylinder, Rohr/Ring, Kugel, Kegel/Kegelstumpf, Ellipse sofort über Maße anlegen.
- **Flächen- und Seitenbohrungen:** Bohrungen (Durchgang, Sackloch, Senkung, Schraube M3/M4/M5) auf der Oberseite oder an Seitenflächen (`vorne`, `hinten`, `links`, `rechts`) platzieren.
- **Automatische Zentrierung & Randabstände:** Elemente mit einem Klick mittig oder über Randabstände (`randabstand`) positionieren; Maße bleiben bei Änderungen konsistent verknüpft.
- **Einfache Mustermasken:** Lochkreise (`LochkreisPanel`), Rastermuster und gleichmäßiges Verteilen (`gruppeVerteilen`).
- **Automatische Fangpunkte, Live-3D-Vorschau, Undo/Redo, Exportprüfung:** Durchgängig integriert.

---

## Abgeschlossene Meilensteine

- **Phase 1 (`feature/phase-1-stabilization`):** `FreeCADSession`-Lifecycle-Bereinigung, Fehlerbehandlung, `App.tsx`-Modularisierung, Vite Code-Splitting, geometrische Regressionstests.
- **Phase 2 (`feature/phase-2-central-editor-and-kernel`):** Eigenteil-Editor als zentrale Konstruktionsoberfläche, `randabstand`-Bedingung, `CadKernel`-Protokoll, nativer **3MF**- und **STEP**-Export.
- **Phase 2.1 (`feature/phase-2-1-cad-workbench`):** Bildschirmfüllende `100vh`-CAD-Workbench (`2D` / `Geteilt` / `3D`), feste CAD-Kamera mit `Einpassen`, `LochkreisPanel`, `BohrungPanel`, `Zahlfeld`-Dezimaleingabe, Startseiten-Fokus auf den CAD-Editor, Windows-Startskript (`CAD-Studio-Starten.bat`).
- **CAD Studio 1.0 (`feature/cad-studio-1.0`):** `Kugel`, `Kegel / Kegelstumpf`, `Ellipse`, `skalierenForm`, Boolesche Operationen (`vereinigen`, `abziehen`, `schnittmenge`), vereinheitlichtes `BohrungPanel`, `gruppeVerteilen`, Workbench-Speichern, `open_bambu`, 3D-Flächen-/Kantenauswahl, Feature-Reihenfolge & Shortcuts.
- **CAD Studio 1.1 (`feature/cad-studio-1.1-ux`):** Höhen-Fix für mehrere Körper (`h_mm`/`z_mm`), Hell-/Dunkel-/System-Designsystem, verstellbare/einklappbare Leisten & 2D/3D-Splitter ohne horizontales Scrollen, 3D-Hover-Highlight & Ansichtenwürfel, Lochkreis-Livevorschau & -Bearbeitung, Feature-Umbenennung, überarbeitete Startseite & Exportdialog.
- **CAD Studio 1.2 (`feature/cad-studio-1.2-ui`):** Professionelles UI-Redesign mit 3D-Standardansicht, `>= 90%` 3D-Canvas-Höhe, SVG-Icon-Leiste, echtem grafischem Ansichtenwürfel, durchgängigem Dark Mode auf beiden Arbeitsflächen, Abmessungen/Position oben im Inspector, Statusleiste und modalem Recovery-Dialog.

## Perspektive nach 1.0 (Optional / Zukünftig)

- **Eingebetteter CAD-Kern ohne externes FreeCAD:** Optionales `build123d` / OCP-Backend hinter `CadKernel`.
- **Interaktives 3D-Flächen- & Kanten-Picking direkt im Three.js-Viewport.**
- **System-Schriftarten (TTF/OTF-Extrusion)** zusätzlich zur 5×7-Pixelschrift.
- **Code-signierter Windows-Installer (Tauri/NSIS/MSI)** und physische Testdruck-Verifikation auf dem Bambu Lab P2S.
