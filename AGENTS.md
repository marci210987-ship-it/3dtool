# AGENTS.md – CAD Studio

Windows-Programm für eigene 3D-Druck-Entwürfe (Bambu Lab P2S, Bauraum 256 mm). Ziel: Schubladen beliebiger Maße mit Gridfinity-kompatiblen Platten und Boxen bestücken und eigene einfache Teile zeichnen; Ausgabe sind STL, FCStd, Stückliste und Montageplan. Oberfläche Deutsch, Maße in Millimeter. Details: `README.md`, `docs/BEDIENUNGSANLEITUNG.md`, `TESTBERICHT.md`.

## Verbindliche Entwicklungsregeln (vor jeder Arbeit lesen)

Anlass: Eine Rotationsfunktion wurde auf `main` (0.6.0) entwickelt, obwohl die Entwicklung längst auf 0.9.x stand. Das Ergebnis war ein Installer mit Version 0.7.0, dem 70 bis 80 Commits fehlten. Das darf nicht wieder passieren.

1. **Entwicklungsstand zuerst klären.** Vor jeder Entwicklung den aktuellsten freigegebenen Entwicklungsstand prüfen: `git fetch --all --tags`, alle Remote-Branches mit Version und Datum vergleichen (`git for-each-ref`, `package.json` je Branch, `CHANGELOG.md`, Vorsprung per `git rev-list --count`), die Basis nennen und bei Zweifel den Nutzer fragen. Den Stand im Abschnitt „Aktuelle Basis“ unten prüfen und nach jedem freigegebenen Stand aktualisieren.
2. **Niemals ungeprüft `main` als Basis verwenden.** `main` kann veraltet sein (Stand Release 0.6.0). Basis ist der Branch, den der Nutzer oder der Abschnitt „Aktuelle Basis“ nennt. Alte Rotationsbranches (`ccr-24917351-03e7um`, `codex/rotation-3d`, beide 0.7.0) sind keine Basis.
3. **Parallele Entwicklungen berücksichtigen.** Vor dem Start offene Branches und Pull Requests ansehen (andere Agenten, Codex, Antigravity). Doppelarbeit vermeiden, brauchbare Teile gezielt übernehmen (Cherry-Pick oder angepasste Portierung), keinen pauschalen Merge alter Zweige.
4. **Keine bestehenden Funktionen unbeabsichtigt entfernen.** Nach jeder Integration alle vorhandenen Tests ausführen (Python, FreeCAD, Vitest, Playwright). Beim Portieren auf eine neue Basis immer die Basisdatei als Ausgang nehmen und die eigenen Änderungen darauf einbauen, nicht umgekehrt. Ein Test darf nur geändert werden, wenn sich das Verhalten absichtlich ändert; das ist zu dokumentieren.
5. **Erfolgreiche Stände auf GitHub sichern.** Jeden grünen Zwischenstand committen und auf den Feature-Branch pushen. Kein Merge in `main`, kein öffentliches Release, kein Force-Push ohne ausdrückliche Freigabe des Nutzers.
6. **Version, Branch und Commit bei jedem Build dokumentieren.** Jeder Build nennt Versionsnummer (`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `Cargo.lock`), Branch und Commit-Hash in der Rückmeldung und in `CHANGELOG.md`. Installer immer über GitHub Actions bauen und die Artefakte (Setup-EXE, MSI) mit Lauf-Link nennen.
7. **Keine ausschließlich lokalen Stände.** Entwicklungsstände, die nur auf einem einzelnen Rechner liegen (zum Beispiel ein lokales 0.9.1), sind keine einzige Quelle. Auf GitHub sichern, sobald möglich, und im Changelog festhalten, was lokal noch fehlt.

## Aktuelle Basis

**GitHub ist die verbindliche Entwicklungsgrundlage.** Neue Entwicklungsphasen gehen immer vom zuletzt freigegebenen oder ausdrücklich vereinbarten Integrationsstand aus (aktuell: `integration/0.9.4-beta`), nie von `main` und nie von einem lokalen Stand. Lokale Stände wie der frühere 0.9.1 (`edfea08`) sind nicht mehr relevant und werden nicht abgeglichen.

- Aktueller Integrationsstand: Branch `integration/0.9.4-beta`, Version 0.9.4-beta.2 (beta.1: `dada37c`). Aufbau: `integration/0.9.3-beta` (`5f22666`) plus PR #12 „Direkt auf ebenen Körperflächen zeichnen“ (`4efe831`) plus Fehlerbehebung QA-001 und QA-002 sowie die unabhängigen QA-Regressionstests aus `qa/0.9.4-full-validation` (`7eaf2df`). Draft-PR, kein Merge in `main`, keine öffentliche Release-Freigabe ohne ausdrückliche Zustimmung des Nutzers.
- Phase 0.9.5 beginnt erst nach Freigabe von 0.9.4-beta.2 durch den Nutzer und die unabhängige Prüfung mit Codex. Zwischenversionen prüfen nur die Entwicklungs- und QA-Agenten; der Nutzer installiert erst Version 1.0.
- `main` steht noch bei 0.6.0 und ist nicht die Entwicklungsbasis.
- Alte Rotationsbranches (`ccr-24917351-03e7um`, `codex/rotation-3d`, beide 0.7.0) sind keine Basis.

## Maßeingaben und Ausschnitte (Regeln aus QA-001, QA-002 und QA-FINAL-001/004)

- **Geometrische Mindestgrenze: 0,05 mm** je Maß, gemäß der jeweiligen Maßdefinition: bei Längen, Breiten, Tiefen, Höhen und **Durchmessern** 0,05 mm, bei **Radien** also 0,025 mm (Radius = Durchmesser / 2, nie umgekehrt verwechseln). Sie steht an genau zwei Stellen: `MASS_MIN_MM` in `ui/src/masspruefung.ts` und `MIN_MASS_MM` in `sidecar/eigenteil.py`; Frontend und Backend müssen übereinstimmen. Die Grenze kommt aus der Geometrie (FreeCAD/OpenCascade verarbeitet Details bis mindestens 0,01 mm zuverlässig), nicht aus dem Drucker.
- **Druckempfehlung getrennt davon:** 0,4 mm Düsendurchmesser (`DRUCK_MIN_MM`, `kleine_details_hinweise`). Kleinere Maße sind konstruierbar und exportierbar und erzeugen nur einen Hinweis, nie einen Fehler. Generator-Mindestwände (z. B. 1,2 mm), der Pixelschrift-Mindestpixel (0,4 mm) und Mausschwellen (Aufziehen einer Form, `MIN_MM` in `zeichnen.ts`/`flaeche.ts`) sind legitime Druck- und Bedienungsgrenzen und gehören nicht zur geometrischen Grenze. Keine neue Mindestgrenze verstreut einführen: immer `MASS_MIN_MM`/`MIN_MASS_MM` verwenden.
- Ungültige Maße (leer, 0, negativ, nicht numerisch, zu klein oder zu groß) dürfen **nie** durch Standardwerte ersetzt werden, und gültige Maße dürfen **nie** verändert (geklemmt, gerundet) werden. Die Oberfläche kennzeichnet das Feld (`eingabe-ungueltig`, `aria-invalid`), zeigt eine verständliche Meldung und ändert keine Geometrie. Zentrale Prüfung: `ui/src/masspruefung.ts` (`pruefeMass`, Arten `laenge`, `nichtnegativ`, `faktor`, `frei`), eingebunden in `Zahlfeld`/`OptZahlfeld` (Prop `art`), `grundkoerper.tsx` und das Bohrungs-Panel. Das Backend prüft unabhängig (`eigenteil_pruefen`). Durchmesser/Radius und Eingabemaße mit `bereinigenFein` (9 Stellen) umrechnen, nicht mit `bereinigen` (3 Stellen). Skalieren nie still klemmen: `skalierungFehler` vorher prüfen. Positionen, Drehwinkel und Versätze bleiben frei (negativ erlaubt). Meldungen mit `mm_text()` (Python) bzw. deutscher Schreibweise formatieren, nie mit `%.1f` auf eine Stelle runden.
- Abziehende Operationen (Ausschnitt, Bohrung, Tasche, Gravur, Seitenausschnitt, abziehende Boolesche Gruppe, Flächenausschnitt) müssen tatsächlich Material entfernen, geprüft an der echten FreeCAD-Geometrie. **Maßgeblich ist das Volumen der Durchdringung** von Körper und Werkzeug (`fc_worker._durchdringung`, `_hat_abtrag`, `_hat_zuwachs`, `KONTAKT_TOL_MM` = 1e-5 mm), nicht die Differenz zweier Körpervolumina: Die Differenz geht bei kleinen Ausschnitten in großen Körpern im Rauschen unter. Nur Berührung (Fläche, Kante, Punkt) und kontaktlose Werkzeuge sind Fehler (`FormFehler` mit „Form N (Art): Der Ausschnitt berührt den Körper nicht. Prüfe Position und Tiefe.“), ebenso das vollständige Entfernen des Körpers. Die Oberfläche markiert Form N in der Formliste (`fehlerFormen`, „Ausschalten“-Knopf), der Export wird blockiert, die konkrete Ursache steht als erste Meldung. Nie stillschweigend überspringen und die Prüfung nicht durch größere Schwellen „entschärfen“.
- Die QA-Regressionstests (`tests/test_qa_regression.py`, `tests/e2e/qa_094_praxis.spec.ts`, `tests/e2e/qa_094_abschluss.spec.ts`, `ui/src/qa_final_durchmesser.test.tsx`) sind reguläre Tests ohne „erwarteter Fehlschlag“. Nicht abschwächen.

## Stack
- UI: Tauri 2 + React 18 + TypeScript + Vite (`ui/`, `src-tauri/`), 3D-Vorschau mit three.js.
- Sidecar: Python 3.11+ (`sidecar/`), lokaler HTTP-Dienst `127.0.0.1:47321`, JSON-Befehle über `POST /api` (`plane`, `save`, `load`, `generate`, `autofill`, `detect`, …), Sitzungs-Token und Origin-Prüfung.
- Geometrie: FreeCADCmd **1.1.x** als eigener Prozess (`sidecar/fc_worker.py`), Generator `geometry/hausraster` (Version 0.2-qs1, nur diese verwenden).

## Befehle
```bash
python -m sidecar.server        # Dienst starten
npm ci && npm run dev           # UI auf http://localhost:1420
npm test                        # Vitest
npm run build                   # tsc + vite build
python -m unittest tests.test_layout tests.test_stlcheck tests.test_detect tests.test_projekt tests.test_server tests.test_eigenteil tests.test_ersatzteil tests.test_kabel tests.test_gehaeuse tests.test_erweitert tests.test_autofill_optimierer
FREECADCMD=/pfad/FreeCADCmd python -m unittest tests.test_abnahme tests.test_sonder tests.test_eigenteil   # braucht FreeCAD 1.1
npx playwright test             # E2E, startet Dienst und UI selbst (Chromium: npx playwright install chromium); FREECADCMD für den Export
python scripts/python_einbetten.py   # mitgeliefertes Python für den Installer einrichten (vor `tauri build`)
```
Unter Windows `FREECADCMD` auf `.../bin/freecadcmd.exe` setzen. `tests/` hat kein `__init__.py`: Module einzeln nennen, nicht `discover`.

## Architektur
- `sidecar/layout.py`: Projektdatei (`Projekt`, `Schublade`, `Box`), Plan, Prüfung, `auftrag_bauen` (beschreibt alle Körper als Liste von Teilen mit `rolle`).
- `sidecar/eigenteil.py`: gezeichnete Teile (Formen: rechteck, kreis, polygon; `loch`; `boden_mm`), Prüfung ohne FreeCAD.
- `sidecar/ersatzteil.py` und `ersatzteil_geom.py`: Bibliothek parametrischer Ersatzteile (Prüfung ohne FreeCAD, Körper nur in FreeCAD). Projektfelder `ersatzteile` und `nur_ersatz`.
- `sidecar/kabel.py` und `kabel_geom.py`: modulares Kabelmanagement (Kanal, Ecke, Endkappe, Wandhalter, Auslass, optionaler Deckel). Gleiches Profil je System. Projektfelder `kabel` und `nur_kabel`. Die geometrische Passung (Schnittvolumen und Lücke) läuft in FreeCAD über den Befehl `kabel_passung`.
- `sidecar/gehaeuse.py` und `gehaeuse_geom.py`: Elektronikgehäuse (Innenmaß, Schraub- oder Schiebedeckel, Platinenstützen, Öffnungen). Projektfelder `gehaeuse` und `nur_gehaeuse`. Passung über `gehaeuse_passung`.
- `sidecar/autofill.py`: füllt freie Rasterzellen zeilenweise mit der größten freien Box (kein Optimierer).
- `sidecar/fc_worker.py`: baut je `rolle` den Körper in FreeCAD (`grundplatte`, `box`, `phase4`, `besteck`, `verbinder`, `rastclip`, `eigen`, `ersatzteil`, `kabel`, `gehaeuse`). Randstreifen sind `rolle: eigen` (Teile S1, S2, …).
- `sidecar/engine.py`: startet FreeCAD, prüft jede STL unabhängig (`stlcheck.py`), schreibt Stückliste und Montageübersicht (`montage.py`).
- `Projekt.nur_eigene`: nur gezeichnete Teile, ohne Schublade/Platten/Montageplan. `nur_ersatz`, `nur_kabel` und `nur_gehaeuse` genauso: beim Wechsel in einen anderen Bereich werden die anderen Schalter gelöscht.
- UI: `ui/src/App.tsx` (Schritte 1–5), `editor.tsx` (Boxen), `zeichenblatt.tsx` + `zeichnen.ts` (Zeichnen), `ersatzteile.tsx`, `kabel.tsx`, `gehaeuse.tsx`, `preview.tsx` (vereinfachte 3D-Vorschau, nicht die Druckgeometrie).
- Projektdateien `.cadstudio.json`, `FORMAT_VERSION` = 2. Fehlende optionale Transformationsfelder behalten die bisherige Lage. Version 1 wird gemäß Projektformat abgelehnt.

## Regeln
- Erfolg gilt nur, wenn Dateien existieren, das Netz geschlossen ist und FCStd in einem zweiten Lauf als gültiger Körper lädt. Nie „bestanden“ melden, ohne dass der Lauf stattfand.
- Keine Cloud, kein Konto, keine Secrets. FreeCAD wird nicht mitgeliefert (LGPL) und nicht verändert.
- Der Dienst akzeptiert nur Aufrufe mit Token und lokaler Origin, relative Pfade landen im Benutzerordner `projekte`. Diese Sicherheitsprüfungen nicht aufweichen (`tests/test_server.py`).
- Spiele (Schublade 1,0 mm, Verbinder 0,20 mm) und Füllplatten sind ungetestet gedruckt; so kennzeichnen.
- Exportordner (`export_*/`) und Beispielausgaben nicht einchecken.

## Stand und nächste Schritte (Phase C)
Fertig: Randstreifen als Füllplatten, automatische Bestückung, Zeichnen (Rechteck/Kreis/Vieleck, Löcher, Sacklöcher), Modus „nur eigene Teile“, Platzieren eigener Teile in der Schublade (Lageplan, Kollisionsprüfung, Montageplan), beschriftetes PNG (5×7-Bitmap-Schrift in `montage.py`), Auto-Bestückung lässt Felder unter platzierten Teilen frei, Rückgängig/Wiederholen im Zeichenblatt (Verlauf in `zeichenblatt.tsx`), Eckenradius am Rechteck sowie obere Kante (Fase/Rundung) und untere Fase je Teil (`fc_worker._kante_bearbeiten`, Parameter `KanteObenArt/KanteObenMm/KanteUntenMm`). Wunschliste in `autofill.py` (`SORTEN` muss zum Katalog in `ui/src/layout.ts` passen); Formen mit `z_mm`/`h_mm` (Stufenteile, Gesamthöhe `eigenteil_hoehe`), Vorlagen in `zeichnen.ts` (`VORLAGEN`), Maßanzeige `massangaben`. SVG/DXF-Import (`ui/src/import.ts`: `leseSvg`, `leseDxf`, `zuFormen`; Gerade-Ungerade-Regel für Löcher, Vereinfachung, y-Spiegelung nur bei SVG), Maßeingabe im Blatt (`masseSetzen`, `masswertText`, `MassFeld`), Gedrehte Rechtecke (`winkel`, Drehung um die Mitte; Bounding-Box exakt in `form_bbox`/`formBox`, Kontur in `_kontur_abstand`), Muster/Spiegeln (`gitter`, `reihe`, `kreismuster`, `spiegeln` in `zeichnen.ts`, Panel `MusterPanel`; Eingaben als Text halten, nicht bei jedem Tastendruck klammern), Einrasten/Ausrichten (`fangpunkte`, `einrasten`, `verschiebenMitFang`, `ausrichten` in `zeichnen.ts`), eigene Vorlagen (`sidecar/vorlagen.py`, `vorlagen.json` im Programmordner, Befehle `vorlagen`/`vorlage_save`/`vorlage_delete`), Formoptionen `kante_art/kante_mm/schraege_mm/keil_mm` (Prüfung `form_zusatz_pruefen`, Bau `_form_koerper`/`_form_kanten` in `fc_worker.py`), Auto-Bestückung mit Kontakt-Bewertung und Füllstil (`stil`: einheitlich/gross/klein). Installer: `scripts/python_einbetten.py` (feste Python-Version mit SHA256), `src-tauri/src/lib.rs` (bevorzugt `<Ressourcen>/python/python.exe`, ohne Konsolenfenster, Log `%APPDATA%\CADStudio\dienst.log`), CI in `.github/workflows/windows.yml` (Jobs `tests` und `installer`). Hinweis: Die BoundBox ist bei gekrümmten Flächen ~1 mm zu groß; deshalb `optimalBoundingBox()` verwenden (`_genaue_bbox`).
Ersatzteil-Generator (eigener Bereich, nicht der gezeichnete Modus): Kabelclip, Distanzhülse, Unterlegscheibe, Wandhaken, Möbelfuß, Drehknopf, Stopfen, Winkel. UI `ui/src/ersatzteile.tsx`, Export über `rolle: ersatzteil`. Kabelmanagement: gerader Kanal (geteilt auf 250 mm, Buchse/Stecker, Spiel standardmäßig 0,20 mm), 90°-Ecke, Endkappe, Wandhalter, Kabelauslass, optionaler Deckel. UI `ui/src/kabel.tsx`, Export über `rolle: kabel`. Elektronikgehäuse: Innenmaß, Schraubdeckel (M3 oder M2,5, optionale Senkung) oder Schiebedeckel, Platinenstützen (Pi 4, Pi 5, Arduino Uno R3 oder eigenes Rechteck), rechteckige und runde Wandöffnungen, Lüftungsschlitze, Wandlaschen. UI `ui/src/gehaeuse.tsx`, Export von Korpus und Deckel über `rolle: gehaeuse`.

Erweiterungen (14.11.2026, Tests mit FreeCAD grün, nicht gedruckt): Langloch (`langlochAus`, Rechteck mit vollem Radius), Vieleck-Eckenradius (`_polygon_gerundet`), Senkung/Gegenbohrung/Sechskant an runden Löchern (`senk_*`, `_senk_werkzeuge`), Text als Pixelschrift (`sidecar/pixelschrift.py`, Form `text`), Gruppen (`gruppe*` in `zeichnen.ts`, Umschalt-Klick), Seitenlöcher (`Eigenteil.seitenloecher`, `_seitenloch_werkzeug`), Drehprofil (`Eigenteil.profil`, `dreh_x_mm/dreh_y_mm`, `_profil_koerper`), Druckhinweise (`sidecar/druckpruefung_geom.py`, nur Rolle `eigen`, Hinweise landen in `hinweise` des Ergebnisses). UI: `ui/src/erweitert.tsx`, `felder.tsx`. Tests: `tests/test_erweitert.py`, `tests/e2e/erweitert.spec.ts`.

3D-Ansicht: `ui/src/ansicht3d.tsx` zeigt die echte Geometrie (FreeCAD-Netze über Befehl `vorschau`, `engine.vorschau_bauen` mit kurz offener FreeCAD-Sitzung, Worker `vorschau_netze`), im Zeichnen, bei Ersatzteilen, Kabeln und Gehäuse. Auto-Bestückung: Wünsche mit `seite` und `gruppe`, Strahlsuche und Verbesserung der Füllung durch Verzweigen und Beschneiden mit fester Knotenzahl (`autofill.py`, Konstanten oben; Tests `tests/test_autofill_optimierer.py`).

Schnitt, Messen, Ausrichtung, Schrauben (15.11.2026): `ui/src/schnitt.ts` (Schnittebene und Messen, three.js-Clipping in `ansicht3d.tsx`), `ui/src/ausrichtung.ts` (sechs Lagen auf dem Netz bewerten), `ui/src/schrauben.ts` (Tabelle M2 bis M5, `lochDurchmesser`, `kopfFelder`, `schraubdom`), Panels `SchraubenPanel` und `DomPanel` in `erweitert.tsx`. Aus der Ausrichtung folgte: Gehäuse-Schraubdeckel, Stopfen und Knopf werden in `fc_worker._shapes_fuer` gedreht (`DRUCK_UMGEDREHT`, `_umdrehen`). Kabelkanal, Ecke und Auslass haben an der Stufe Buchse/Boden einen großen Überhang (nicht geändert, Entscheidung offen).

Stand 16.11.2026: Wiederherstellungskopie, Schließ-/Wechselschutz, Exportabbruch, vollständige Teilevorschau mit Zwischenspeicher, Druckprofile und Kalibrierprojekt sind umgesetzt. Gerichtete Skizzenbedingungen für Rechtecke/Kreise (mittig, Abstand, gleiche Größe, parallele Rechtecke) werden in Projekten und Vorlagen gespeichert. Windows-CI: 106 Frontend-Tests, 132 Python-Tests (einer übersprungen), alle 24 Bedienungstests sowie Installer und App-Start erfolgreich. Der Messtest verwendet Canvas-Locator-Klicks, damit Scrollen keine Klicks außerhalb des Fensters verursacht.

Offen, nach Nutzen sortiert:
1. Windows-Installer auf einem echten Benutzer-PC starten und FreeCAD-Anbindung prüfen.
2. Zeichnen: allgemeine Skizzenbedingungen über die gerichteten Beziehungen hinaus, Text in echten Schriftarten, Gewinde. (Gruppen sind fertig; Vieleck-Punkte bearbeiten ist fertig: Griffe an Ecken und Kanten, Punktfelder, Entf; Hilfsfunktionen `punktVerschieben`, `punktEinfuegen`, `punktLoeschen`, `polygonSelbstschnitt` in `zeichnen.ts`.)
3. Auto-Bestückung: Gewichte der Strahlsuche an echten Schubladen abstimmen, Boxen verschiedener Höhe berücksichtigen.
4. Druckpassungen für Deckel, Verbinder und Kabelteile auf echter Hardware kalibrieren.

## Zusammenarbeit
Im selben Checkout schreibt nur ein Agent. Vor Arbeitsbeginn `git status` und `git pull --ff-only` und die „Verbindlichen Entwicklungsregeln“ oben beachten. Der freigegebene Anwendungsstand steht im Abschnitt „Aktuelle Basis“ (nicht automatisch auf `main`); Änderungen gehen in einem eigenen Branch über einen Pull Request. Kein Merge, Force-Push oder Löschen ohne ausdrückliche Zustimmung des Nutzers.
