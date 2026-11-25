# Roadmap: CAD Studio

**Ziel:** Entwicklung von CAD Studio zu einem eigenständigen, stabilen und intuitiven parametrischen 3D-CAD-Programm für den privaten 3D-Druck. CAD Studio kombiniert die einfache, einsteigerfreundliche Bedienbarkeit von **Tinkercad** mit der **geometrischen Genauigkeit parametrischer CAD-Systeme** – ausdrücklich ohne die komplizierte Benutzerführung von FreeCAD.

Ein Anfänger ohne CAD-Vorkenntnisse soll innerhalb weniger Minuten ein maßgenaues, druckbares Bauteil erstellen können. Die Benutzeroberfläche wird konsequent aus Sicht eines Anwenders gestaltet, der ein Bauteil herstellen möchte – nicht aus Sicht eines CAD-Entwicklers.

---

## Verbindliche Bedien- und UX-Prinzipien (für alle Phasen)

- **Grundkörper direkt über Maße erstellen:** Quader, Zylinder, Rohr etc. sofort mit Breite, Tiefe, Höhe, Durchmesser anlegen.
- **Flächen anklicken:** Auf jeder ebenen Bauteilfläche direkt Bohrungen, Taschen oder weitere Körper platzieren.
- **Automatische Zentrierung:** Elemente mit einem Klick mittig auf einer Fläche oder Kante ausrichten.
- **Positionierung über Randabstände:** Abstände zu Bauteilkanten statt abstrakter Weltkoordinaten eingeben.
- **Einfache Mustermasken:** Lineare und kreisförmige Muster (z. B. Lochkreis, Raster) über klare, kompakte Eingabemasken.
- **Automatische Fangpunkte:** Spürbares Einrasten an Mittelpunkten, Kanten und Ecken.
- **Maße jederzeit nachträglich ändern:** Alle Abmessungen bleiben editierbar und aktualisieren das Modell konsistent.
- **Direktes Verschieben, Drehen und Duplizieren:** Unmittelbare Manipulation im Arbeitsbereich ohne tiefe Menüs.
- **Verständliche deutsche Sprache:** Klare deutsche Werkzeugnamen, Meldungen und Hilfetexte ohne CAD-Jargon.
- **Live-Vorschau:** Jede Änderung zeigt unmittelbar ihre geometrische Auswirkung.
- **Undo und Redo:** Durchgängiges Rückgängig/Wiederholen über alle Arbeitsschritte.
- **Automatische geometrische Prüfung vor dem Export:** Wasserdichtigkeit, Bauraum und Maßhaltigkeit werden vorab geprüft.
- **Minimale Klickzahl:** Alltägliche Konstruktionsaufgaben (Platte, Bohrung, Ausschnitt, Fase) mit möglichst wenigen Klicks.
- **Progressive Disclosure:** Erweiterte Einstellungen nur bei Bedarf einblenden; Standardansicht bleibt aufgeräumt.

---

## Phase 1: Stabilisierung und technische Konsolidierung *(Aktuell)*
- Separater Entwicklungsbranch `feature/phase-1-stabilization`.
- Bereinigung des `FreeCADSession`-Lifecycles (`ResourceWarning`-Freiheit, sauberes Schließen von Pipes/Sockets, Context-Manager, klare, verständliche deutsche Fehlermeldungen bei Timeouts und Verbindungsabbrüchen).
- Resiliente Frontend-API (`api.ts` mit automatischer Token-Erneuerung bei HTTP 403 und strukturierten Fehlertexten).
- Modulare Entzerrung von `App.tsx` (`projekt_mapper.ts`, `start_ansichten.tsx`), Vite Code-Splitting (`three`-Chunk < 500 kB) und responsives Layout für `1280×720`, `1920×1080`, `2560×1440` sowie maximierte Fenster, damit Zeichenfläche und 3D-Vorschau optimal nutzbar sind.
- Verifikation der geometrischen Genauigkeit (mittige Bohrungen, Kreismuster, Vorschau vs. Export, parametrische Wiederholbarkeit, vorhandene Fangpunkte, Undo/Redo und automatische Exportprüfung) sowie neue Regressionstests.
- *Abgrenzung:* Neue interaktive 3D-Konstruktionswerkzeuge (z. B. Flächen-Picking, Randabstands-Bemaßung auf 3D-Flächen) werden bewusst nicht vorgezogen, sondern folgen sauber auf der stabilisierten Basis in den Phasen 2–4.

## Phase 2: Eingebetteter B-Rep-CAD-Kern & 3D-Druck-Exporte
- Kapselung der Geometrieerzeugung hinter einer internen `cad_kernel`-Schnittstelle.
- Integration von **`build123d` (OpenCASCADE / OCP)** direkt im Python-Sidecar, sodass Endnutzer kein externes FreeCAD mehr installieren müssen (schnellere Live-Vorschau, geringere Einstiegshürde).
- Schrittweise Migration der bestehenden Generatoren (`eigenteil`, `ersatzteil`, `kabel`, `gehaeuse`, `hausraster`) auf topologische Selektoren statt heuristischer Kanten-Suche.
- Ergänzung von **3MF-Export** (inkl. mm-Metadaten für Bambu Studio) und **STEP-Export** sowie optionaler automatischer Druckausrichtung beim Export („Mit einem Klick druckfertig ausrichten“).

## Phase 3: Parametrischer Feature-Baum & Einsteigerfreundlicher Skizzierer
- Einführung eines leicht verständlichen parametrischen Feature-Baums (Grundkörper, Skizze, Extrusion, Tasche, Bohrung, Fase/Rundung, Muster, Spiegelung) mit nachträglicher Maßänderung und Abwärtskompatibilität für `version: 1`-Projekte.
- Positionierung über **Randabstände** und **automatische Zentrierung** als Standard-Workflow neben absoluten Koordinaten.
- Einfache Eingabemasken für **lineare und kreisförmige Muster** sowie direktes Verschieben, Drehen und Duplizieren.
- Bidirektionaler 2D-Constraint-Solver im Hintergrund, ohne den Anwender mit komplexen Gleichungssystemen zu belasten; erweiterte Parameter bleiben standardmäßig eingeklappt.

## Phase 4: Interaktive 3D-Ansicht & Direkte Manipulation (Tinkercad-Workflow)
- **Flächen anklicken** im Three.js-Viewport (B-Rep-ID-Mapping): Direktes Aufsetzen von Bohrungen, Taschen, Grundkörpern oder Skizzen auf beliebige ebene Flächen.
- **Kanten anklicken** für Fasen und Rundungen; direktes Verschieben, Drehen, Duplizieren und Ziehen von Maßen mit automatischen Fangpunkten (Mittelpunkte, Kanten, Ecken).
- Baugruppen-Ansicht in echter Einbaulage (mit visueller Kollisions- und Spaltprüfung) neben der Drucklage-Ansicht.

## Phase 5: 3D-Druck-Praxisfeatures & Windows-Abnahme
- Normteil- und Gewindebibliothek (modellierte metrische Gewinde mit Druckspiel, Wärmeeinsatz-Taschen, Senkungen) mit wenigen Klicks auswählbar.
- System-Schriftarten (TTF/OTF-Extrusion) für einfache Bauteil-Beschriftungen.
- Code-signierter Windows-Installer, E2E-Abnahme auf realer Windows-11-Hardware und physische Druck-/Passungstests auf dem Bambu Lab P2S.
