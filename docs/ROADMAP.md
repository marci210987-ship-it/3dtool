# Roadmap: CAD Studio

**Ziel:** Entwicklung von CAD Studio zu einem eigenständigen, stabilen und intuitiven parametrischen 3D-CAD-Programm für den privaten 3D-Druck (einfacher bedienbar als FreeCAD, maßgenau, Fokus auf funktionale Bauteile).

---

## Phase 1: Stabilisierung und technische Konsolidierung *(Aktuell)*
- Separater Entwicklungsbranch `feature/phase-1-stabilization`.
- Bereinigung des `FreeCADSession`-Lifecycles (`ResourceWarning`-Freiheit, sauberes Schließen von Pipes/Sockets, Context-Manager, klare Fehlerbehandlung bei Timeouts und Verbindungsabbrüchen).
- Resiliente Frontend-API (`api.ts` mit automatischer Token-Erneuerung bei HTTP 403 und strukturierten Fehlertexten).
- Modulare Entzerrung von `App.tsx` (`projekt_mapper.ts`, `start_ansichten.tsx`), Vite Code-Splitting (`three`-Chunk < 500 kB) und responsives Layout für `1280×720`, `1920×1080`, `2560×1440` sowie maximierte Fenster.
- Verifikation der geometrischen Genauigkeit (mittige Bohrungen, Kreismuster, Vorschau vs. Export, parametrische Wiederholbarkeit) und neue Regressionstests.

## Phase 2: Eingebetteter B-Rep-CAD-Kern & 3D-Druck-Exporte
- Kapselung der Geometrieerzeugung hinter einer internen `cad_kernel`-Schnittstelle.
- Integration von **`build123d` (OpenCASCADE / OCP)** direkt im Python-Sidecar, sodass Endnutzer kein externes FreeCAD mehr installieren müssen.
- Schrittweise Migration der bestehenden Generatoren (`eigenteil`, `ersatzteil`, `kabel`, `gehaeuse`, `hausraster`) auf topologische Selektoren statt heuristischer Kanten-Suche.
- Ergänzung von **3MF-Export** (inkl. mm-Metadaten für Bambu Studio) und **STEP-Export** sowie optionaler automatischer Druckausrichtung beim Export.

## Phase 3: Parametrischer Feature-Baum & 2D-Constraint-Solver
- Einführung eines echten parametrischen Feature-Baums (Skizze, Extrusion, Tasche, Bohrung, Fase/Rundung, Muster, Spiegelung) mit Abwärtskompatibilität für `version: 1`-Projekte.
- Skizzieren auf beliebigen ebenen Körperflächen und Hauptebenen (XY, XZ, YZ).
- Bidirektionaler 2D-Constraint-Solver (Maße, Abstände, Parallel/Senkrecht, Horizontal/Vertikal, Koinzident, Tangential, Symmetrie) mit Freiheitsgrad-Anzeige.
- Single-Source-of-Truth für Validierungs- und Constraint-Logik.

## Phase 4: Interaktive 3D-Ansicht & Direkte Manipulation
- Flächen- und Kanten-Picking im Three.js-Viewport (B-Rep-ID-Mapping).
- Direkte Kontext-Aktionen am 3D-Modell (Fläche anklicken → Skizze/Extrusion/Bohrung; Kante anklicken → Fase/Rundung).
- Baugruppen-Ansicht in echter Einbaulage (mit visueller Kollisions- und Spaltprüfung) neben der Drucklage-Ansicht.

## Phase 5: 3D-Druck-Praxisfeatures & Windows-Abnahme
- Normteil- und Gewindebibliothek (modellierte metrische Gewinde mit Druckspiel, Wärmeeinsatz-Taschen, Senkungen).
- System-Schriftarten (TTF/OTF-Extrusion).
- Code-signierter Windows-Installer, E2E-Abnahme auf realer Windows-11-Hardware und physische Druck-/Passungstests auf dem Bambu Lab P2S.
