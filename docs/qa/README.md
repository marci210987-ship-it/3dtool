# CAD Studio · unabhängige Abnahme 0.9.4

> **Stand 0.9.4-beta.1:** Die beiden P1-Befunde QA-001 und QA-002 sind auf `integration/0.9.4-beta` behoben, siehe Abschnitt „Fehlerbehebung und Nachweise 0.9.4-beta.1“ am Ende. Die Abschnitte „Befunde“ und „Automatisierte Abnahme“ beschreiben den ursprünglichen Prüfstand `4efe831`.

Prüfgrundlage ist der Entwicklungscommit `4efe831c4789fde0c2cb0f2f76843be8bc89fb03` aus PR #12 mit der Integrationsbasis `5f22666d061d56cf0aa91162868f84778063e501`. Die Funktionsbezeichnung „0.9.4“ bezeichnet PR #12. Die Paketversion im geprüften Baum ist weiterhin 0.9.3-beta.1. Der QA-Branch enthält ausschließlich Tests, Dokumentation und Nachweise. `edfea08` (lokal 0.9.1) war über GitHub nicht abrufbar. Eine Aussage zur Kompatibilität mit diesem Stand ist offen. [PR #12](https://github.com/marci210987-ship-it/3dtool/pull/12) · [Integration](https://github.com/marci210987-ship-it/3dtool/pull/11)

## Verfahren

Die Praxisfälle bedienen die tatsächlich gerenderte Anwendung über Chromium und Playwright bei 1600 × 1000. Konstruktion, Maßeingabe, Werkzeugwechsel, Speichern und Export erfolgen über UI-Ereignisse. Tests lesen gespeicherte Dateien und die Exportpfade zurück. Die UI-Daten werden dabei nicht über die Entwicklungs-API gesetzt. Der Browser-Skill war mangels Browser-Node-REPL in dieser Sitzung nicht nutzbar. Playwright lief direkt gegen den Vite-Frontendserver und den echten Python-Sidecar, mit FreeCAD 1.1.4. Alle Befunde beziehen sich auf die geprüften Abläufe.

## Funktionsbestand

| Bereich | Tatsächlich vorhandene Werkzeuge | Prüfweg |
|---|---|---|
| Konstruktion | Schnell-Quader, Zylinder, Ring, Kugel, Kegel, Ellipse und Bohrung. Zeichenblatt mit Rechteck, Kreis, Langloch, Polygon, Text, Mustern, Fang- und Maßfeldern. | Praxis A, B, D und vorhandenes E2E für weitere Primitive, Skizzenbedingungen, Vorlagen, SVG-/DXF-Import und Bedienung. |
| Platzieren | Numerische und Gizmo-Verschiebung, Drehung um X/Y/Z mit Achsen, Mitte, Ursprung, freiem Punkt oder Kante. Duplizieren, Mehrfachauswahl, Gruppen, Fangschalter und gemeinsame Ausrichtung. | Praxis D, Rotation-Wiederholungen sowie vorhandene Mehrfachauswahl-, Snap-, Gizmo- und Undo-Tests. |
| Messen und Ansichten | Punkt-/Kanten-/Flächenmessung, Welt-/Lokalmaße, STL-Näherungen, 3D-Kamera, Ansichtenwürfel, Schnitt und Zoom. | Praxis E, vorhandenes Mess-E2E und Messkernfälle. |
| Materialbearbeitung | Vereinigen, Abziehen, Schnittmenge, Fase, Verrundung, Gravur und erhabene Schrift. Planare Flächenbearbeitung per 3D-Auswahl und ältere Seiten-/Oben-Skizze. | Praxis A, B, D, F und vorhandene Geometrietests. Gewölbte Flächen als direktes Zeichenblatt sind eine dokumentierte Produktgrenze. |
| Datei und Export | Projektformat v2, Wiederherstellung, Undo/Redo, STL-Import und Bereichsbearbeitung, Teilausgabe als STL, STEP, 3MF und FCStd. | Praxis A–F, UI-Roundtrip in B, unabhängiges Wiederöffnen der Exporte in FreeCAD. |
| Generatoren | Schubladenplanung mit Gridfinity-Teilen, Ersatzteile, Kabelmanagement, Elektronikgehäuse, Druckprofile und Bauraumprüfung. | Praxis C sowie vorhandene Planungs-, Generator-, Backend- und E2E-Tests. |
| Desktop | Tauri, Windows-Setup und MSI, eingebetteter Python-Dienst, getrennt installiertes FreeCAD. | Windows-Installerjob und die dort dokumentierten Start-, Backend-, Port-, Projekt- und Exportprüfungen. |

## Grenzen der Prüfung

Im System war kein FDM-Slicer wie Bambu Studio, OrcaSlicer oder PrusaSlicer verfügbar. Das vorhandene 3D Slicer ist eine medizinische Bildgebungsanwendung. Geprüft sind geschlossene Netze und der Dateiaufbau. Physischer Druck, Material, Passungen und Slicebarkeit blieben offen. Der Windows-Startnachweis stammt aus Actions mit FreeCAD 1.1.4. Es gab keinen manuellen Start auf einem privaten Windows-PC.

## Reproduktion

```sh
npm test
npm run build
FREECADCMD=/pfad/FreeCADCmd python scripts/windows-freecad-tests.py
FREECADCMD=/pfad/FreeCADCmd npx playwright test
FREECADCMD=/pfad/FreeCADCmd npx playwright test tests/e2e/qa_094_praxis.spec.ts
FREECADCMD=/pfad/FreeCADCmd npx playwright test tests/e2e/drehen.spec.ts --repeat-each=8 -g 'Gizmo-Ring ziehen|Geneigtes Bauteil'
```

Mit `CADSTUDIO_QA_OUTPUT` schreibt der Praxistest Screenshots, unveränderte UI-Projektdateien und Exporte in einen vorbereiteten Ordner mit `screenshots` und `projekte`. `freecad_check.py` läuft über `FreeCADCmd` und prüft die Exporte aus dessen Unterordner `exporte` unabhängig vom CAD-Studio-Worker.

## Automatisierte Abnahme

| Lauf | Ergebnis |
|---|---|
| Vitest, lokal | 269 von 269 in 32 Dateien bestanden. |
| TypeScript und Produktionsbuild, lokal | Beide bestanden. |
| Python und native Geometrie, lokal | 233 reguläre und 14 native Tests mit FreeCAD 1.1.4 bestanden. |
| Bestehendes Playwright, lokal | 82 von 82 bestanden, einschließlich Export, Persistenz, Text, Mehrfachauswahl und Meshbearbeitung. |
| Neue UI-Prüfungen, lokal | Sechs Konstruktionen und zwei zusätzliche Randfallprüfungen erfolgreich. Zwei erwartete Regressionstestfehler belegen QA-001 und QA-002. |
| Rotation unter paralleler Rechenlast | Je acht Wiederholungen von „Gizmo-Ring ziehen“ und „Geneigtes Bauteil“, 16 von 16 bestanden. Der gemeldete sporadische Fehler trat in dieser Stichprobe nicht auf. |
| Windows auf Integrationsbasis | Tests und Installer in beiden Ereignisläufen erfolgreich. [Integration PR #11](https://github.com/marci210987-ship-it/3dtool/pull/11/checks) |
| Windows auf Original-PR #12 | Push- und PR-Lauf, jeweils Tests und Installer erfolgreich. Die Windows-Workflow-Schritte umfassen EXE-/MSI-Installation, App-Start, Healthcheck, Portbelegung und Neustart, FreeCAD, Projekt und Export sowie Deinstallation. [Push](https://github.com/marci210987-ship-it/3dtool/actions/runs/46313437381) · [PR](https://github.com/marci210987-ship-it/3dtool/actions/runs/46313455723) |

## Befunde

### QA-001 · P1 · Negative Breite erzeugt ein anderes Bauteil

1. „Neues Bauteil“ öffnen und beim Schnellgrundkörper die Plattenbreite auf −5 mm, die Tiefe auf 25 mm und die Höhe auf 8 mm setzen.
2. „Hinzufügen“ wählen.

**Erwartet:** Die Eingabe wird als ungültig markiert. Die Erstellung bleibt bis zur Korrektur aus.
**Tatsächlich:** Ein Körper von 80 × 25 × 8 mm entsteht, ohne auf die Ersetzung hinzuweisen. Bei manueller Nacharbeit ist das Geometriemodell intakt, die Eingabe ist jedoch verloren und kann bei einer maßkritischen Konstruktion übersehen werden. [Screenshot](screenshots/QA-001-negatives-schnellmass.png)

### QA-002 · P1 · Ausschnitt außerhalb des Körpers wird stillschweigend ignoriert

1. Platte 40 × 30 × 12 mm anlegen.
2. Zweiten Quader 6 × 6 × 12 mm auf X 58 mm und Y 48 mm setzen und „Material entfernen (Loch)“ wählen.
3. Export ausführen.

**Erwartet:** Eine Meldung nennt den fehlenden Materialkontakt und die betroffene Form.
**Tatsächlich:** Die Oberfläche meldet erfolgreichen Export, obwohl der Ausschnitt bei dieser Lage keinen Einfluss auf den Druckkörper hat. Andere Boolesche Pfade können den fehlenden Kontakt melden. Dieser Befund betrifft das gewöhnliche Form-Abziehen. [Screenshot](screenshots/QA-002-ausschnitt-ohne-kontakt.png)

Beide Befunde sind über `tests/e2e/qa_094_praxis.spec.ts` reproduzierbar. Die Tests markieren ausschließlich die konkret belegte Fehlersituation als erwartetes Fehlschlagen. Andere Fehler im Testablauf schlagen regulär fehl. Für Datenverlust, Absturz oder ungültige Volumenkörper wurde in den absolvierten Praxisfällen kein P0 bestätigt.

### P3 · Bedienung für Einsteiger

- In der Teileliste bleibt die Beziehung von Subtraktion und Zielkörper beim großen Organisator erst nach Auswahl der Einzelform sichtbar. Eine zusammengefasste, eindeutige Kennzeichnung nach Operation und Ziel würde die Kontrolle vieler Formen erleichtern.
- Das Gehäuse startet mit einer vorgewählten Raspberry-Pi-Platine und zwei Öffnungen. Bei benutzerdefinierten Maßen können mehrere Meldungen auf einmal erscheinen. Sie benennen die Regel, aber der Bezug zur automatisch gewählten Vorlage und zur betroffenen Öffnung erfordert Nachsehen.
- Bei direktem Zeichnen auf einer 3D-Fläche helfen Ansichtenwürfel und Live-Vorschau. Die Auswahl kleiner oder überlappender Flächen bleibt perspektivenabhängig. Im Test wurde die Kameraposition vor der Auswahl bewusst gesetzt.

## Randfälle und Abdeckung

| Belastung | Geprüfter Pfad und Grenze |
|---|---|
| Werkzeugwechsel und Escape | Bestehende Werkzeugwechsel-, Maßfeld-, Kanten- und Skizzentests sowie zweimal Escape nach Raumtransformation in D. |
| Fehlmaße | Negative Schnellbreite in QA-001 und abgelehnter Verrundungsradius von 40 mm im vorhandenen E2E. Zusätzlich 0,1 × 0,2 × 0,3 mm und 250 × 240 × 200 mm als Schnellquader sowie Undo und Redo geprüft. Eine vollständige Grenzwertreihe für alle Maßfelder bleibt offen. |
| Negative Koordinaten und überlappende Körper | D und E mit negativen Positionen; A und D mit überlappenden, zu einem Solid verbundenen Elementen. |
| Leere Operationen | QA-002 für Ausschnitt ohne Materialkontakt. Vorhandenes Boolean-E2E prüft leere Schnittmenge mit Fehler, Vorschau und Abbruch. Ein deckungsgleicher Abzug über 3D-Boolean erzeugt die Fehlermeldung für ein leeres Ergebnis, lässt sich nicht bestätigen und hält beide Körper nach Abbruch im Baum. Tiefe Verschachtelung bleibt offen. [Leeres Boolean-Ergebnis](screenshots/G-leeres-boolean.png) |
| Undo/Redo und schnelle Änderungen | Vorhandene Suites prüfen wiederholte Undo-/Redo-Übergänge, mehrere Formen, Asynchronität und Versionsschutz der Kantenvorschau. Kein getakteter Stress- oder vergleichender Leistungstest. |
| Wiederöffnen und Zustand | B lädt das Browserfenster nach dem Speichern neu und öffnet das Projekt über „Zuletzt geöffnet“. Vorhandene Tests decken Persistenz und Wiederherstellung ab. Der Windows-Installerjob startet die installierte App erneut. Strg+S während eines laufenden Rechteckzugs hat die zwei bestätigten Formen gespeichert. Der unfertige Entwurf blieb aus der Projektdatei und ließ sich mit Escape verwerfen. |

## Praxisprojekte

Die verlinkten Dateien stammen aus „Speichern“ in der Anwendung. Maße der Bedienoberfläche sind Sollwerte. Die Tabelle danach enthält unabhängig gemessene Außenmaße und Volumina. Die Angaben zum Aufwand zählen Konstruktionselemente beziehungsweise Muster und beschreiben keine gemessenen menschlichen Klickzeiten.

| Fall | Ergebnis und Bedienbeobachtung | Nachweise |
|---|---|---|
| A · Handyhalter | Grundplatte 150 × 85 × 8 mm mit planarem Radius 3 mm, Lehne 20° aus dem Lot über ihre Unterkante, Anschlag, Kabelöffnung, zwei vertikale Bohrungen seitlich in der Platte und FrohnLabs-Gravur. Sieben Formen. Numerische Felder waren für die Lochpositionen besser kontrollierbar als der Zeiger. Die Rundung betrifft den Grundriss; separate 3D-Kantenrundungen wurden über vorhandene E2E geprüft. | [Projekt](projekte/A-handyhalter.cadstudio.json) · [Ansicht](screenshots/A-handyhalter.png) |
| B · USB-Organizer | Grundkörper 120 × 70 × 20 mm, je ein Gitter für 18 Bohrungen und 12 rechteckige Ausschnitte, zwei Gravuren. Nach Neuladen des Browserfensters das Projekt geöffnet, „USB“ in „USB A“ geändert und erneut gespeichert. Die Gitter ersparen 28 Einzeleingaben, liegen aber unter „Erweiterte Einstellungen“. Maßbeschriftungen können bei der Platzierung von Text Eingaben abfangen. | [Projekt](projekte/B-usb-organizer.cadstudio.json) · [Ansicht](screenshots/B-usb-organizer.png) |
| C · Elektronikgehäuse | Gehäuse-Assistent mit Innenmaßen 76 × 48 × 26 mm, Wand 2,4 mm, Boden und Deckelplatte 3,2 mm, M3-Kernbohrungen, Kabelöffnung und acht Lüftungsschlitzen. Der Assistent prüft Düsenschritte und Öffnungsabstände. Die mitgelieferte Raspberry-Pi-Vorlage und deren Öffnungen wurden für diese benutzerdefinierten Maße entfernt. | [Projekt](projekte/C-elektronikgehaeuse.cadstudio.json) · [Ansicht](screenshots/C-elektronikgehaeuse.png) |
| D · Montagewinkel | Schenkel 60 × 42 × 5 mm und 60 × 5 × 44 mm, Keilverstärkung und zwei Ø4-Bohrungen. Das fertige Teil liegt bei X −9, Y 12 und Z 6 mm, mit 30° Drehung um Z. Der Wechsel zwischen Form-Eigenschaften und Teil-Transformation ist nötig und setzt eine eindeutige Auswahl im Baum voraus. | [Projekt](projekte/D-montagewinkel.cadstudio.json) · [Ansicht](screenshots/D-montagewinkel.png) |
| E · STL-Ersatzteil | Vorhandenes Dock aus dem Integrationsstand importiert, X auf 80 % skaliert, nach 13/−7/3 mm versetzt, mit „≈“ vermessen und erneut exportiert. Die Näherungsanzeige ist eindeutig. Für das verbleibende reine Netz stehen STL, 3MF und FCStd zur Verfügung. Native STEP-Geometrie war für dieses Netz kein geprüfter Ausgabeweg. Die bestehende Suite prüft auch lokale Mesh-Bereichsbearbeitung. | [STL-Eingabe](fixtures/handyhalter-093.stl) · [Projekt](projekte/E-stl-ersatzteil.cadstudio.json) · [Messung](screenshots/E-stl-messung.png) |
| F · Geneigte Fläche | Quader um 20° um die Unterkante gedreht. Auf der geneigten Ebene einen Aufbau 14 × 10 × 4 mm und eine Tasche 8 × 6 × 2 mm angelegt. Beide gespeicherten Ebenennormalen und der exportierte Winkel stimmen mit der Neigung überein. Auswahl im Ansichtenwürfel und anschließende Live-Vorschau machten die aktive Fläche erkennbar. | [Projekt](projekte/F-geneigte-flaeche.cadstudio.json) · [Vorschau](screenshots/F-geneigte-flaeche-entwurf.png) · [Ergebnis](screenshots/F-geneigte-flaeche-fertig.png) |

Die Screenshots zeigen den jeweiligen Bedienzustand. Bediengeschwindigkeit und Eingabezahl wurden qualitativ bewertet. Playwright-Abläufe im lokalen Chromium sind keine Messwerte für die Reaktionszeit auf dem Windows-Zielgerät.


## Unabhängige FreeCAD-Prüfung

FreeCAD 1.1.4 hat jeden STL-Export als geschlossenes Netz erkannt und jede native STEP-Datei als genau einen gültigen Solid geöffnet. Die FCStd-Dateien ließen sich öffnen und neu berechnen. Native FCStd-Volumina stimmen mit STEP überein, die STL-Hüllmaße lagen innerhalb von 0,2 mm und die STL-Volumina innerhalb von 1,5 % des STEP-Volumens. Alle 3MF-Archive bestanden die Strukturprüfung für Geometrie und Einheit. Eine Prüfung der Slicebarkeit bleibt offen. [Messdaten](geometrie.json) · [Prüfskript](freecad_check.py) · [Originalexporte](exporte)

| Export | Außenmaß X × Y × Z (mm) | Volumen (mm³) |
|---|---:|---:|
| A-handyhalter-1 | 150,00 × 111,65 × 84,87 | 179441,3 |
| B-usb-organizer-1 | 120,00 × 70,00 × 20,00 | 149388,1 |
| C-elektronikgehaeuse-1 | 80,80 × 52,80 × 29,20 | 32479,0 |
| C-elektronikgehaeuse-2 | 86,00 × 58,00 × 6,20 | 17863,1 |
| D-montagewinkel-1 | 72,96 × 66,37 × 44,00 | 25349,0 |
| E-stl-ersatzteil-1 | 128,00 × 123,84 × 96,97 | 146074,8 |
| F-geneigte-flaeche-1 | 64,00 × 50,75 × 36,41 | 65229,7 |

Das Skript verifiziert im Dock drei Öffnungen und 20° Neigung, in B alle 30 Ausschnitte an je drei Höhen, in C Wandstärke, Bodenstärke, Kabelöffnung, acht Lüftungsschlitze und vier Pilotbohrungen, in D zwei durchgehende Bohrungen und in F die 20° Neigung. In E stimmen die Breite von 128 mm und die Volumenänderung mit dem Skalierungsfaktor 0,8 überein. Der Soll-Ist-Abgleich zwischen UI und Export erfasst diese Merkmale und kann visuelle Pixel- oder Messfehler an anderen Stellen nicht ausschließen.

## Fehlerbehebung und Nachweise 0.9.4-beta.1

Branch `integration/0.9.4-beta` (Draft-PR #13), Basis PR #12 (`4efe831`). Prüfung lokal unter Windows 11 mit FreeCAD 1.1.4.

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| QA-001 · P1 | `ui/src/grundkoerper.tsx`: `zahl(text, fallback)` ersetzte ungültige Werte (negativ, 0, leer, Text) durch Standardwerte (Breite 80 mm). | Zentrale Maßprüfung `ui/src/masspruefung.ts` in `Zahlfeld`/`OptZahlfeld`, Schnell-Einfügen (alle Körperarten) und Bohrungs-Panel: Feld markiert (`aria-invalid`), Meldung, keine Geometrieänderung, letzter gültiger Zustand bleibt. Backend prüft unabhängig (`eigenteil_pruefen`). Negative Positionen, Winkel und Versätze bleiben erlaubt. | `tests/e2e/qa_094_praxis.spec.ts` (QA-001, regulär), `ui/src/qa001_grundkoerper.test.tsx`, `ui/src/masspruefung.test.ts`, `tests/test_qa_regression.py` (Teil A). |
| QA-002 · P1 | `fc_worker._form_schneiden` prüfte nur bei Text, ob Material entfernt wurde; ein Ausschnitt ohne Kontakt wurde übersprungen und der Export meldete Erfolg. | `fc_worker._formen_abziehen` prüft jede abziehende Form an der echten FreeCAD-Geometrie (Toleranz `max(1e-4, 1e-8·V)`), ebenso Seitenausschnitte und abziehende Boolesche Gruppen. Meldung „Form N (Art): Der Ausschnitt berührt den Körper nicht. Prüfe Position und Tiefe.“, Markierung in der Formliste mit „Ausschalten“, Export blockiert. | `tests/e2e/qa_094_praxis.spec.ts` (QA-002 und Ausschalten), `tests/test_qa_regression.py` (Teil B: außerhalb, tangential, über dem Körper, ganzer Körper, Bohrung, Gravur, Tasche, geneigter Körper, Seitenausschnitt, Boolesche Gruppe, Vorschau, deaktivierte Form, winziger echter Abtrag). |

Die beiden Regressionstests laufen ohne „erwarteter Fehlschlag“.

### Geometrische Mindestgröße (Entscheidung)

Die frühere Grenze von 0,4 mm ist die Düsenbreite aus Phase C und keine FreeCAD-Grenze. Prüfung mit der echten Pipeline: Platte 20 × 20 × 10 mm mit Erhebungen, Nuten und Bohrungen von 0,4; 0,2; 0,1; 0,05 und 0,01 mm ergibt jeweils einen gültigen Körper, ein wasserdichtes STL-Netz und das erwartete Volumen. Daraus folgt: `MIN_MASS_MM` = 0,05 mm (technische Grenze, Frontend `MASS_MIN_MM` und Backend einheitlich). `DRUCK_MIN_MM` = 0,4 mm ist nur noch ein Druckhinweis (`kleine_details_hinweise`), der weder Konstruktion noch Export blockiert. Mindestwände der Generatoren (1,2 mm) und der Rauschfilter beim Aufziehen mit der Maus (0,4 mm) bleiben unverändert.

**Bekannte Einschränkung, späterer Optimierungspunkt:** Das 3MF wird mit einer Tesselierungstoleranz von 0,08 mm erzeugt (`shape.tessellate(0.08)`). Gekrümmte Details unter etwa 0,2 mm werden im 3MF daher grob angenähert; STEP, FCStd und STL sind davon nicht betroffen. Der Exportalgorithmus wurde bewusst nicht geändert.

### Absichtlich geänderte Tests

| Test | Änderung | Grund |
|---|---|---|
| `tests/test_eigenteil.py`, `tests/test_flaeche.py`, `ui/src/zeichnen.test.ts` | Ungültige Beispielwerte 0,1 mm → 0,01 mm (bzw. „0,2“ → „0,04“) | Neue Untergrenze 0,05 mm. |
| `tests/e2e/erweitert.spec.ts` („3D-Ansicht zeigt die echte Geometrie“) | Eingabe „0“ bei der Teilhöhe wird jetzt im Feld abgelehnt statt in der 3D-Ansicht gemeldet. | QA-001: ungültige Eingaben erreichen die Geometrie nicht mehr. |
| `tests/e2e/qa_094_praxis.spec.ts` (Randfall) | Unverändert 0,1 × 0,2 × 0,3 mm als positiver Test, zusätzlich Detail-Export mit Druckhinweis und Ablehnung unter 0,05 mm. | Neue Mindestgrenze. |

### Testergebnisse

| Lauf | Ergebnis |
|---|---|
| Vitest | 284 von 284 in 34 Dateien |
| TypeScript-Typecheck | sauber |
| Python mit FreeCAD 1.1.4 (`scripts/windows-freecad-tests.py`) | 255 Tests, 1 übersprungen, alle bestanden |
| Native FreeCAD-Tests (in FreeCADCmd) | 14 von 14 |
| Playwright gesamt | 95 von 95 (nach Anpassung des einen Tests oben) |
| Rotation, `--repeat-each=8` (Gizmo-Ring, Geneigtes Bauteil) | 16 von 16, der sporadische Fehler trat nicht auf |
| Unabhängige FreeCAD-Prüfung (`freecad_check.py`) der sechs UI-Exporte | alle Zusicherungen erfüllt, 0 Abweichungen gegen `geometrie.json` (Maße, Volumina, 30 Ausschnitte in B, Wandstärken in C, 20° in F, Skalierung in E) |

Nicht geprüft: Slicebarkeit (auf dem Prüfrechner ist weder Bambu Studio noch ein anderer Slicer installiert) und jeder physische Druck.

## Fehlerkorrektur 0.9.4-beta.2 (nach der Abschlussprüfung `docs/qa/0.9.4-beta.1-abschluss.md`)

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| QA-FINAL-001 · P1 | Feste Radiusuntergrenze `Math.max(0.2, v / 2)` in den Durchmesserfeldern (Zylinder, Bohrung, Kegel, Ellipse); gleiche Klemmung beim Skalieren, in Flächenskizzen und Kopplungen; Rundung auf 0,001 mm. | Radius = Ø / 2 ohne Klemmung (`bereinigenFein`), zentrale Grenze `MASS_MIN_MM`, Skalieren meldet statt zu klemmen (`skalierungFehler`). | `tests/e2e/qa_094_abschluss.spec.ts` (ohne Expected-Failure, Sollwert 0,025 unverändert), `ui/src/qa_final_durchmesser.test.tsx`. |
| QA-FINAL-004 · P1 | Abtragsschwelle `max(1e-4, 1e-8·V)` auf der Volumendifferenz: bei V = 100 000 mm³ 1·10⁻³ mm³, der gültige Abtrag ist 1,25·10⁻⁴ mm³. | Entscheidung über das Volumen der Durchdringung (`common`) und eine Dickentoleranz von 1e-5 mm; Berührung, Kontaktlosigkeit und vollständiges Entfernen bleiben Fehler. | `tests/e2e/qa_094_abschluss.spec.ts` (ohne Expected-Failure), `tests/test_qa_regression.py` (`KleinerAbtragFreeCAD`). |
| QA-FINAL-002 · P2 | Backend-Meldungen mit `%.1f` rundeten 0,05 auf 0,1. | `mm_text()`, Meldungen und Vieleck-Mindestfläche an die Grenze gekoppelt. | `tests/test_qa_regression.py` (`DurchmesserRadiusKette`). |
| QA-FINAL-003 · P3 | `AGENTS.md` nannte 0,4 mm. | Dokumentation aktualisiert, geometrische Grenze und Druckempfehlung getrennt. | `AGENTS.md`, `CLAUDE.md`, `CHANGELOG.md`. |

### Testergebnisse 0.9.4-beta.2 (lokal)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 300 von 300 in 35 Dateien |
| Python mit FreeCAD 1.1.4 | 270 Tests, 1 übersprungen, alle bestanden |
| Native FreeCAD-Tests (in FreeCADCmd) | 14 von 14 |
| Playwright gesamt | 106 von 106, darunter die beiden P1-Tests ohne Expected-Failure |
| Sechs QA-Projekte und drei Codex-Projekte | alle neun Praxisfälle exportiert (STL, STEP, 3MF, FCStd); unabhängige FreeCAD-Prüfung (`final_geometrie.py`) ohne Abweichung: geschlossene Netze, gültige STEP-Solids, 3MF gegen STL, Volumen gegen Sollwerte (Adapter 10 043,65 mm³, Sensoraufnahme 31 883,96 mm³, Gegenkörper 1 980 mm³, Kalibrierplättchen 1 514 mm³, 0,05-mm-Rippe an der erwarteten Stelle). |

Nicht geprüft: Slicebarkeit (kein Slicer installiert), physischer Druck.

## Fehlerkorrektur 0.9.4-beta.3 (nach `docs/qa/0.9.4-beta.2-nachpruefung.md`)

Ausführliche Dokumentation aller Grenzen, Rundungen und Toleranzen: [massaudit.md](massaudit.md).

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| B2-01 · P1 | Oberer Kegel-Ø: Eingabefeld ohne Mindestgrenze, Radius auf 3 Stellen gerundet, Backend ließ 0 < Ø < 0,05 zu. | Jeder Kegel-Ø ist 0 oder ≥ 0,05 mm (`laengeOderNull`, Backend je Ø), `bereinigenFein`, Skalierprüfung. | `qa_094_beta2.spec.ts` (Codex, unverändert), `qa_final_durchmesser.test.tsx`, `massmatrix.test.tsx`, `test_qa_regression.py` |
| B2-02 · P1 | Pauschale STL-Volumenschwelle 1 mm³, absolute Prüftoleranzen (Rasterpunkte, FreeCAD-Selbstschnitt, Sollmaß 0,6/0,75 mm), 3MF-Rundung, Tesselierung. | Geometrisch begründete Prüfungen, größenabhängige Tesselierung, 3MF 1 nm (siehe Audit 3.5/3.6). | `qa_094_beta2.spec.ts` (Codex, unverändert), `test_massmatrix_native.py`, `test_stlcheck_klein.py`, `qa_094_beta3.spec.ts` |
| B2-03 · P2 | `Math.max(0.8, v)`/`Math.max(1, v)` hob Domwand und -höhe still an. | Meldung, Hinzufügen gesperrt, Korrektur nur nach Bestätigung. | `qa_094_beta3.spec.ts`, `qa_094_beta2.spec.ts` |
| B2-04 · P2 | Anzeigen rundeten auf eine (bzw. zwei) Nachkommastellen. | `formatMm` mit dynamischen Stellen, Volumen in mm³ bei kleinen Körpern. | `masspruefung.test.ts`, `zeichnen.test.ts`, `qa_094_beta3.spec.ts` |

### Geänderte bestehende Tests (beabsichtigtes Verhalten)

| Test | Änderung | Grund |
|---|---|---|
| `ui/src/zeichnen.test.ts` (`zahlText`) | `zahlText(0,04)` erwartet „0,04“ (vorher „0“), zusätzlich 0,05 / 0,051 / 0,4 | B2-04: keine Rundung kleiner Maße auf eine Stelle |
| `tests/test_qa_regression.py` (`test_runde_formen_mit_durchmesser_0_05`) | Kegel oben r2 = 0,025 mm (Ø 0,05) statt 0,0125 mm (Ø 0,025) | B2-01: Ø 0,025 mm liegt unter der Grenze |
| `tests/e2e/qa_094_beta2.spec.ts` (Schraubdom-Teil) | Erwartet Meldung, gesperrten Knopf und bestätigte Korrektur | B2-03: keine stille Maßänderung |

Die beiden P1-Tests von Codex (`Beta-2-Audit: obere Kegel-Ø …`, `eigenständiger 0,05-mm-Würfel …`) laufen ohne Expected-Failure; ihre Sollwerte sind unverändert.

### Testergebnisse 0.9.4-beta.3 (lokal)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 362 von 362 in 36 Dateien |
| Python mit FreeCAD 1.1.4 | 279 Tests (1 übersprungen) bestanden |
| Native FreeCAD-Tests (in FreeCADCmd) | 18 von 18, darunter Maßmatrix (88 Fälle) und 36 Schnittvolumenfälle |
| Playwright gesamt | 124 von 124 (ohne Expected-Failure) |
| Neun Praxisprojekte (A–I) | Aus den unveränderten Projektdateien exportiert: alle Volumina stimmen mit der Referenz (`geometrie.json`, `final-geometrie.json`) überein; unabhängige FreeCAD-Prüfung der elf Exporte (`final_geometrie.py`) ohne Abweichung. Die UI-konstruierte Variante von F weicht klickbedingt in der Lage der zweiten Fläche ab (65 229,76 statt 65 229,72 mm³); das Projekt aus der Datei ist identisch. |

Nicht geprüft: Slicebarkeit und physischer Druck (kein FDM-Slicer auf dem Prüfrechner).

## Fehlerkorrektur 0.9.4-beta.4 (nach `docs/qa/0.9.4-beta.3-freigabepruefung.md`)

Fundstellen aller Rundungen, Klemmungen und festen Mindestmaße mit Bewertung sowie die Kompatibilitätsstrategie: [massaudit.md](massaudit.md), Abschnitte 8 und 9.

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| B3-01 · P1 Sackloch | `lochkreis_panel.tsx` rundete Radius, Starthöhe und Werkzeughöhe mit `bereinigen` auf 0,001 mm (Ø 0,057 → 0,058, Tiefe 0,0567 → 0,057); die Vorschau nutzte feste Mindesttiefen. | `bereinigenFein`, Vorschau zeigt die Eingabe; beim Bearbeiten eines Lochkreises wird der Ø nicht mehr gerundet zurückgeschrieben. | `qa_094_beta3_unabhaengig.spec.ts` (Codex, unverändert), `massmatrix_werkzeuge.test.tsx` |
| B3-02 · P1 freie Kreisskizze | `skizze_panel.tsx`: `Math.max(0.2, v / 2)` und 3-Stellen-Rundung (Ø 0,057 → 0,4); Bogenradius `Math.max(0.4, …)`; `skizze.ts` rundete Skizzenmaße und verlängerte kurze Linien auf 0,4 mm; `flaeche.ts` rundete Kontur/Tiefe und verwarf getippte Konturen unter 0,4 mm. | Alle Pfade mit `bereinigenFein`/`rundeFein` und der zentralen Prüfung; Mausschwelle (`ZUG_MIN_MM`) von der Eingabevalidierung getrennt. | `qa_094_beta3_unabhaengig.spec.ts` (Codex), `massmatrix_werkzeuge.test.tsx` (Skizze, Flächenskizze) |
| B3-03 · P1 Beta-2-Kegelstumpf | Verschärfung der Kegelregel in beta.3 ohne Bestandsregel. | Geladene Kegel mit Ø 0,01 bis 0,05 mm werden als Bestandsmaß erkannt (`bestand_mass`), Geometrie unverändert, exportierbar; neue Eingaben bleiben streng (Audit Abschnitt 9). | `qa_094_beta3_unabhaengig.spec.ts` (Codex, Originaldatei `Kegelstumpf-Alt.cadstudio.json`), `BestandsprojekteB3`, `test_massmatrix_native.py`, `qa_final_durchmesser.test.tsx` |

Zusätzliche Korrekturen aus dem Audit: Selbstschnittprüfung für kleine Details in großen Netzen (beim Test der installierten Anwendung gefunden: Sackloch Ø 0,057 mm in einer 60-mm-Platte ließ sich speichern, aber nicht exportieren; Tests `SacklochExportB3`, Matrixfall „Sackloch in großer Platte“), Flächenaufbau mit Rückfall auf die tatsächliche Körperfläche (Bestandsgeometrie bleibt bit-genau; Projekt F aus der Datei: 65 229,7194 mm³ wie in der Referenz), relative statt absolute Toleranz beim Abgleich BRep gegen STL, Stückliste mit dynamischen Nachkommastellen, Dokumentationskorrekturen der P3-Abweichungen (STL- und 3MF-Facettenzahl getrennt, Bohrungs- und Skizzenpfad im Audit).

### Erweiterte Testmatrix

Prüfmaße: 0,049 / 0,05 / 0,051 / 0,1 / 0,4 / 1 / 10 / 100 mm und die nicht gerundeten Zwischenwerte 0,0501 / 0,0567 / 0,057 / 0,0999 / 0,12345 / 1,23456 / 12,34567 mm sowie zehn bis vierzehn deterministisch erzeugte Werte (LCG mit festem Startwert, jeder Lauf prüft dieselben Zahlen). Je Wert: Schnell-Einfügen, Bohrung, Sackloch (oben und seitlich), Lochkreis, freie Skizze (Kreis, Rechteck), Flächenskizze, Skalieren hin und zurück (25 Zyklen), native Kette (Prüfung → fünfmal Speichern und Öffnen → FreeCAD → STL/STEP/3MF/FCStd, unabhängig vermessen) für 11 Körperarten, Bestandskegel nativ. Toleranzen: Audit Abschnitt 6.

### Testergebnisse 0.9.4-beta.4 (lokal)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 371 von 371 in 37 Dateien |
| Python mit FreeCAD 1.1.4 | 292 Tests (1 übersprungen) bestanden |
| Native FreeCAD-Tests (in FreeCADCmd) | 19 von 19, darunter Maßmatrix, Bestandskegel und 36 Schnittvolumenfälle |
| Playwright gesamt | 129 von 129, die drei neuen Codex-Tests unverändert ohne Expected-Failure |
| Sechs QA-Projekte und drei Codex-Projekte | Aus den Projektdateien exportiert: A–E, G–I identisch zur Referenz; Projekt F aus der Datei 65 229,7194 mm³ (Referenz). Unabhängige FreeCAD-Prüfung der elf Exporte (`final_geometrie.py`) ohne Abweichung; die UI-konstruierte Variante von F weicht klickbedingt ab (Lage der zweiten Fläche). |
| Codex-Zusatzprüfungen | `beta2_native.py` (36 Schnittfälle) und `beta3-unabhaengig.py` (Tessellierung, Netzdiagnostik, Messquader) ohne Fehler |

Nicht geprüft: Slicebarkeit und physischer Druck (kein FDM-Slicer auf dem Prüfrechner).

## Fehlerkorrektur 0.9.4-beta.5 (nach `docs/qa/0.9.4-beta.4-freigabepruefung.md`)

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| B4-01 · P1 Sackloch durchbricht | Tiefe wurde nur als Starthöhe/Werkzeughöhe gespeichert; ein Werkzeug tiefer als das Material (Quader 61 × 43 × 4, Ø 3,317, Tiefe 4,7317) schnitt eine Durchgangsbohrung ohne Boden, ohne Meldung. | Marker `sackloch: true`; Backend misst die Materialdicke unter dem Lochboden an der echten Geometrie (`fc_worker._boden_dicke`, Achsenlinie ∩ Körper, Grenze `KONTAKT_TOL_MM`) für Formen und Seitenlöcher und bricht mit der Meldung ab. Oberfläche prüft vorab (`bodenDickeUnterLoch`). Keine Kürzung, keine Umwandlung. Altprojekte ohne Marker unverändert. | `SacklochDurchbruchB5` (Tiefe = Höhe, +1 µm, 4,7317: abgelehnt; Boden 0,01 / 0,05 / 1 mm: Volumen exakt; vorhandene Tasche; Seitenloch mit/ohne Marker), `qa_beta5_sackloch.test.ts`, Codex-Test „Sackloch tiefer als Wand“ |
| B4-04 · P2 Kopplung | `Math.max(MASS_MIN_MM, …)` (Frontend) bzw. `max(MIN_MASS_MM, …)` (Backend) hob 0,049 mm still auf 0,05 mm an. | Entfernt. Frontend: „Änderung nicht übernommen“, letzte gültige Geometrie bleibt, Versatz korrigierbar. Backend: `KopplungsKonflikt`; Laden unverändert, Prüfung meldet, Export gesperrt. Breite und Tiefe. | `KopplungKonfliktB5`, `qa_beta5_kopplung.test.ts`, Codex-Test „Breitenkopplung“ |
| B4-02 · P2 Bestandsmaß bei Kopie | Kopie übernahm `bestand_mass` ohne sichtbaren Hinweis. | Sichtbarer Hinweis im Zeichenblatt (`bestand-hinweis`); Geometrie und Format unverändert; neue Eingaben streng. Das Backend setzt die Markierung erst beim Speichern/Laden, die Oberfläche leitet sie daher aus dem Kegelmaß ab (`istBestandsmass`). | Codex-Test „Bestandsmaß bleibt am Altobjekt…“, `qa_beta5_sackloch.test.ts` |
| B4-03 · P3 Praxisfall F | Erklärung unvollständig. | Dokumentation siehe unten. Kein Codeeingriff. | `beta4-nachweise/F-Planvergleich.json` |

**Praxisfall F (B4-03).** Eine seitlich verschobene Klickposition kann eine andere physische Fläche treffen: X = 44 % ergibt die Normale (0, −0,342, 0,940), X = 53 % (0, 0,940, 0,342), annähernd senkrecht zueinander; beide Solids sind gültig (65 229,6001 bzw. 65 230,8089 mm³ nach Export). Das historische Projekt F ergibt unverändert 65 229,7194 mm³: Sein Aufbau fügt 560,14295 mm³ hinzu, ein neu erzeugter rechteckiger Aufbau 560,00000 mm³. Die Klickposition erklärt den Unterschied also **nicht allein**; auch die gespeicherte Ebenenbasis (auf 0,001 mm gerundet) und die Aufbaubehandlung wirken mit. Die untersuchten Klicks liefern konsistente Normalen zur getroffenen Fläche, ein systematisch falscher Treffer ist nicht nachgewiesen. Bestandsprojekte behalten ihre Referenzgeometrie: `fc_worker._flaechen_feature_versuch` nimmt zuerst die gespeicherte Ebene, `_ebene_an_flaeche` rastet nur als Rückfall ein.

**Bekannte Grenzen B4-01.** Die Vorabprüfung der Oberfläche ist konservativ und meldet nur sichere Fälle (gedrehte Formen, Kegel/Kugel, Keil/Schräge, Profil, STL liefern „unsicher“ und werden erst im Backend entschieden). Flächenausschnitte (`Auf Fläche`) werden nur geprüft, wenn das Feature `sackloch: true` trägt (die Oberfläche setzt es dort nicht). Der Lochkreis erzeugt nur Durchgangsbohrungen.

### Testergebnisse 0.9.4-beta.5 (lokal, Windows 11, FreeCAD 1.1.4)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 379 von 379 (39 Dateien; ein Test an die neue Seitenloch-Markierung angepasst, beabsichtigt) |
| Python mit FreeCAD 1.1.4 | 299 Tests (1 übersprungen) bestanden |
| Native FreeCADCmd-Tests | 19 bestanden |
| Playwright gesamt | 141 von 141 |
| QA-Specs mit Ausgabeordner (`CADSTUDIO_QA_OUTPUT`: Praxis, Abschluss, beta2, beta3, beta3-unabhängig, beta4) | 59 von 59 |
| Geometrieskripte `final_geometrie.py`, `beta4_native.py`, `beta4_flachenaudit.py`, `beta3-unabhaengig.py`, `beta2_native.py` | ohne Fehler durchgelaufen (keine Ausnahme im Protokoll) |

Die drei neuen Codex-Reproduktionen (B4-01, B4-02, B4-04) bestehen unverändert. Slicebarkeit ungeprüft, kein Testdruck.

## Fehlerkorrektur 0.9.4-beta.6 (nach `docs/qa/0.9.4-beta.5-freigabepruefung.md`)

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| B5-01 · P1 Sackloch bricht neben der Achse durch | beta.5 schnitt nur eine Linie entlang der Bohrachse mit dem Körper; Material unter der Achse genügte, der Lochrand konnte über einer Tasche der Unterseite offen sein. | Dreidimensionale Prüfung: Öffnungen des entfernten Volumens (Körper ∩ Lochwerkzeug) außerhalb der Eintrittsseite sind Durchbrüche (`_sack_oeffnungen`); spätere Operationen werden über den Abstand des entfernten Materials zum Lochwerkzeug erfasst (`_sack_schritt`). Verfahren und Grenzen: `massaudit.md` Abschnitt 11. | `test_qa_sackloch_geometrie.py` (17), `test_sackloch_native.py` (STEP-Messung), Codex-Test B5-01 und `docs/qa/beta5-sackloch.py` |
| B5-02 · P1 leere Eigenschaften | `OptZahlfeld` gab ein leeres Feld sofort als `undefined` weiter; ohne `h_mm`/`z_mm` baute der Worker einen Durchgangsausschnitt, obwohl `sackloch: true` gesetzt war. | Pflichtfelder (kein Weiterreichen beim Tippen, Hinweis beim Verlassen); Worker lehnt ein markiertes Sackloch ohne gültige Tiefe/Z ab (`_sack_unvollstaendig`), nie Fallback auf Durchgang. | `SacklochUnvollstaendig`, `qa_beta6_pflichtfeld.test.tsx`, Codex-Test B5-02 |

**Abweichung zu den Vorgaben, bewusst:** Beim Verlassen eines geleerten Pflichtfelds wird der Zustand „unvollständig“ gespeichert (Geometrie bleibt in der Vorschau die letzte gültige, der Export meldet „Das Sackloch ist unvollständig …“), statt den alten Wert wiederherzustellen. Der unveränderte Codex-Test B5-02 verlangt, dass der Exportlauf den Fehler meldet.

### Testergebnisse 0.9.4-beta.6 (lokal, Windows 11, FreeCAD 1.1.4)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 40 Dateien bestanden |
| Python mit FreeCAD 1.1.4 | 316 Tests (1 übersprungen) bestanden |
| Native FreeCADCmd-Tests | 23 bestanden (4 neu mit STEP-Messung) |
| Playwright gesamt | 141 von 141 (drei Specs wegen eines mit 483 Altprojekten gefüllten Test-Home einmal im sauberen Home wiederholt: 7 von 7) |
| QA-Specs mit Ausgabeordner (Praxis, Abschluss, beta2–beta5) | 62 von 62 |
| Geometrieskripte `final_geometrie`, `beta4_native`, `beta4_flachenaudit`, `beta3-unabhaengig`, `beta2_native` | ohne Fehler durchgelaufen |

Die drei Codex-Tests aus `qa_094_beta5.spec.ts` und die früheren aus `qa_094_beta4.spec.ts` bestehen unverändert. Slicebarkeit ungeprüft, kein Testdruck.

### Installer 0.9.4-beta.6 (Commit `001d7c0`, Push-Lauf 46647633331, PR-Lauf 46647638732, beide grün)

| Artefakt | SHA-256 |
|---|---|
| `CAD Studio_0.9.4-beta.6_x64-setup.exe` | `2df15f76bd1a4abe00b36942e7c15e19955701a4e08e09483d7c1553bce9e3d6` |
| `CAD Studio_0.9.4-beta.6_x64_en-US.msi` | `9c6741e51a57fcc3e1c77754f64d59c46401d2814f9b990d3a8df3576a29f5cc` |

Beide stimmen mit `SHA256SUMS.txt` überein. Geprüft an der still installierten Setup-EXE: Installation, Programmstart (Prozess `cad-studio` und eingebetteter Python-Dienst laufen, `/health` antwortet), die Fehlerreproduktionen und Sackloch-Fälle über Sidecar und FreeCAD der Installation (versetzte Tasche: abgelehnt; leere Tiefe und Z: „Das Sackloch ist unvollständig“; gültiges Sackloch: Volumen exakt, STL/STEP/3MF/FCStd; zu tiefes und seitliches Sackloch: abgelehnt; Sackloch Ø 0,057 mm: exakt in allen vier Formaten), Deinstallation. **Nicht durchgeführt:** Bedienung der installierten Oberfläche per Maus (das UI-Automationspaket des Codex-Skripts `beta5-windows-uia.py` ist nicht installiert und wurde nicht nachgeladen); die Oberflächenabläufe sind durch Playwright gegen denselben Quellstand abgedeckt. Die MSI wurde nicht lokal installiert (keine Administratorrechte), nur die CI-Prüfung. Slicebarkeit und Testdruck ungeprüft.

## Fehlerkorrektur 0.9.4-beta.7 (nach `docs/qa/0.9.4-beta.6-freigabepruefung.md`)

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| B6-01 · P1 Eintrittsbearbeitung blockiert | `_sack_schritt` wertete Abstand null zum Lochwerkzeug als Durchbruch und unterschied Eintritt nicht von einer zweiten Öffnung; Ergebnis hing von der Reihenfolge ab. | Endkörperprüfung (Boden, Wandring, Decken); Senkung und Planschnitt haben keine Decke. | `senkung-nachher/-vorher`, `planschnitt-nachher/-vorher` (Codex-Tests, Python-Tests, Volumen gleich auf 1e-6 mm³) |
| B6-02 · P1 steile Eintrittsfläche | feste Schwelle cos 0,25 auf die Normale der Eintrittsfläche (Rampe: 0,196). | Keine Winkelgrenze: Die Lage der Material-Seite entscheidet (Punktprobe). | `steiler-keil-sackloch` (Codex-Test, Python-Test), Matrix „Rampe“ |
| B6-03 · P1 Gegenbohrung von unten | Registrierung und Prüfung bezogen sich nur auf das erste Werkzeug des Formobjekts. | Der fertige Körper enthält alle Werkzeuge; Boden-Sonde findet den offenen Boden. Gilt auch für STEP- und STL-Körper. | `untere-gegenbohrung-durchbruch` (Codex-Test, Python-Test), STL-Import-Tests |
| B6-04 · P2 Rückgängig nach Tab | Blur eines unveränderten Felds erzeugte einen Historieneintrag mit dem fehlerhaften Stand. | Unveränderte Werte melden nichts. | Codex-Test, `qa_beta6_pflichtfeld.test.tsx` |
| P2 negatives Z (Form/Teil) | Dokumentierte Regel; Meldung unklar. | Regel bleibt (Bestand), Meldung nennt die Bauteilposition Z. | – |
| P3 Kennzeichnung „letzte gültige Vorschau“ | Fehlerzustand zeigt alte Geometrie mit Fehlermarke. | Unverändert (Status „nicht möglich“, Feldmarkierung und Blockiermeldung sind vorhanden); als Verbesserungsvorschlag in `docs/KNOWN_ISSUES.md`. | – |

### Testergebnisse 0.9.4-beta.7 (lokal, Windows 11, FreeCAD 1.1.4)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 384 von 384 (40 Dateien) |
| Python mit FreeCAD 1.1.4 | 325 Tests (1 übersprungen) bestanden |
| Native FreeCADCmd-Tests | 27 bestanden (darunter die Sackloch-Matrix mit 97 Bewertungen ohne Abweichung) |
| Playwright gesamt | 155 von 155 |
| QA-Specs mit Ausgabeordner (Praxis, Abschluss, beta2–beta6) | 73 von 73 |
| Codex-Geometriematrix `beta6-sackloch-matrix.py` | 36 von 36 mit fachlicher Erwartung übereinstimmend |
| Geometrieskripte `final_geometrie`, `beta4_native`, `beta4_flachenaudit`, `beta3-unabhaengig`, `beta2_native` | ohne Fehler durchgelaufen |
| Praxisprojekte A–N (17 Exporte, `docs/qa/beta7-praxis-vergleich.py`) | 17 von 17: STEP gültig, ein Solid, STL geschlossen, 3MF-Dreiecke gleich STL, FCStd neu berechenbar; Volumina gleich den Referenzständen (F und H exakt auf ihren dokumentierten Alternativständen, siehe `F-Planvergleich.json`, `H-referenzvergleich.json`) |

Isolierte Testverzeichnisse: eigenes `CADSTUDIO_HOME`/Test-Home je Lauf, Ausgabe nach `%TEMP%`; ein mit Altdateien gefülltes Playwright-Home wird vor dem Lauf geleert. Slicebarkeit und Testdruck ungeprüft.

### Installer 0.9.4-beta.7 (Produktcommit `25ef7a6`, Push-Lauf 46851098340, PR-Lauf 46851101938, beide grün)

| Artefakt | SHA-256 |
|---|---|
| `CAD Studio_0.9.4-beta.7_x64-setup.exe` | `6dfae30eb0c0827525379e75b6ed0042727ca2a74ec98f07fef0037efa06c52b` |
| `CAD Studio_0.9.4-beta.7_x64_en-US.msi` | `b3f3f095a318be392a60198cb37717a660af11093d5f6dd5bdb85fbc2a3141bd` |

Ablage: `CAD Studio Releases/0.9.4-beta.7/`. Beide Hashes stimmen mit `SHA256SUMS.txt` überein (lokal neu berechnet und im Workflow geprüft).

Tatsächlich durchgeführte Prüfungen:
- **Windows-UI-Automation auf dem GitHub-Runner** (Workflow `.github/workflows/qa-beta7-installers-ui.yml`, Lauf 46857863643, grün, Kopie des Codex-Workflows für die offiziellen beta.7-Binärdateien, `docs/qa/beta5-windows-uia.py`): EXE und MSI installiert, gestartet, mit der echten Oberfläche bedient und deinstalliert. Die Schritte: zu tiefes Sackloch abgelehnt, gültiges Sackloch gesetzt und mit Marker gespeichert, gespeichertes Sackloch geöffnet und exportiert (STL, STEP, 3MF, FCStd), Altprojekt (Kegelstumpf) geöffnet, dupliziert und mit Hinweis gespeichert, gespeicherte Maßkopplung diagnostiziert, repariert und exportiert; dazu Healthcheck und FreeCAD-Anbindung.
- **Lokal, still installierte Setup-EXE:** Installation, Programmstart (`cad-studio.exe` und eingebetteter Dienst, `/health` antwortet), Deinstallation. Über Sidecar und FreeCAD der Installation: die fünf Codex-Fixtures (Senkung/Planschnitt in beiden Reihenfolgen, steiler Keil) exportieren in STL, STEP, 3MF und FCStd mit den Referenzvolumina (3530,1310 / 2962,3009 / 2774,8673 mm³), die Gegenbohrung von unten wird abgelehnt; gültiges Sackloch exakt (10 474,7173 mm³), versetzte Tasche, zu tiefes und seitliches Sackloch abgelehnt, leere Tiefe und Z als „unvollständig“ abgelehnt, Sackloch Ø 0,057 mm / 0,0567 mm Tiefe exakt in allen vier Formaten.
- **Nicht durchgeführt:** Lokale MSI-Installation (keine Administratorrechte; die MSI wurde nur auf dem Runner installiert), manuelle Mausbedienung der lokal installierten Oberfläche (stattdessen UI-Automation auf dem Runner), Slicebarkeit und Testdruck.

## Anforderungsänderung 0.9.4-beta.8 (Sackloch-Endkörperprüfung abgeschaltet)

Bewusste Anforderungsänderung auf Anweisung des Nutzers (Beschreibung und Begründung: `CHANGELOG.md`, `docs/qa/massaudit.md` Abschnitt 13). Der Anwender entscheidet selbst, ob sich Bohrungen und Ausschnitte überschneiden; Durchbrüche verhindern den Export nicht. Der Prüfcode bleibt erhalten (optional mit `CADSTUDIO_SACK_ENDPRUEFUNG=1`).

| Bereich | Bis beta.7 | Ab beta.8 |
|---|---|---|
| Tiefe über der Materialdicke, Tasche unter dem Loch, Gegenbohrung von unten, Querbohrung, Überhang | Export gesperrt („Das Sackloch würde das Bauteil durchbrechen“) | Export gelingt; Maße unverändert, Geometrie gültig, Volumen gleich dem Sollvolumen |
| Bohrungs-Panel bei zu tiefem Sackloch | Form wird nicht angelegt, Meldung am Tiefenfeld | Form wird mit Marker, `z_mm` 0 und exakter Tiefe angelegt |
| Sackloch ohne Lochtiefe/Z-Position | abgelehnt („unvollständig“) | unverändert abgelehnt |
| Maße, Pflichtfelder, Kopplungen, Bestandsprojekte, Abtragsprüfung, Exportvalidierung | aktiv | unverändert aktiv |

**Angepasste Tests** (nur Erwartungen, die durch die Änderung entfallen; je Test mit Kommentar im Quelltext): `tests/test_qa_regression.py::SacklochDurchbruchB5`, `tests/test_qa_sackloch_geometrie.py::SacklochGeometrie`, `tests/test_qa_sackloch_beta7.py` (Gegenbohrung, Reihenfolge, Importierter Körper, Boden-Durchbruch-Fixture), `tests/test_sackloch_native.py` (frühere Ablehnungsfälle mit unabhängig mit `Part` gerechnetem Sollvolumen), `tests/e2e/qa_094_beta4.spec.ts` (B4 „tiefer als Wand“), `qa_094_beta5.spec.ts` (B5-01), `qa_094_beta6.spec.ts` (Gegensenkung von unten), `qa_094_beta7.spec.ts` (B7-01), `docs/qa/beta8-windows-uia.py` (Kopie des Codex-Skripts mit zu tiefem Sackloch als gültigem Fall). Neue Tests: `OptionaleEndpruefung` (Standard aus; mit Umgebungsvariable wieder aktiv; unvollständiges Sackloch bleibt abgelehnt), `BohrungPanel` übernimmt ein zu tiefes Sackloch. Nicht verändert wurden die Tests der Maße, Pflichtfelder (B5-02, B6-04), Kopplungen, Bestandsprojekte und Exportvalidierung sowie die Tests des erhaltenen Prüfcodes (`tests/test_sackloch_matrix_native.py`, `ui/src/qa_beta5_sackloch.test.ts`).

### Testergebnisse 0.9.4-beta.8 (lokal, Windows 11, FreeCAD 1.1.4)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 385 von 385 (40 Dateien) |
| Python mit FreeCAD 1.1.4 | 328 Tests (1 übersprungen) bestanden |
| Native FreeCADCmd-Tests | 27 bestanden (darunter die Matrix des erhaltenen Prüfcodes mit 97 Bewertungen) |
| Playwright gesamt | 159 Tests; beim Volllauf scheiterte einmal `drehen.spec.ts` „Geneigtes Bauteil aufsetzen“ (Zeitüberschreitung beim Messklick auf das Canvas unter Parallellast, kein Bezug zur Änderung); isoliert 8 von 8 und in der Wiederholung 11 von 12 bestanden |
| QA-Specs mit Ausgabeordner (Praxis, Abschluss, beta2–beta7) | 77 von 77 |
| Geometrieskripte `final_geometrie`, `beta4_native`, `beta4_flachenaudit`, `beta3-unabhaengig`, `beta2_native` | ohne Fehler durchgelaufen |
| Praxisprojekte A–N (17 Exporte, `docs/qa/beta7-praxis-vergleich.py`, `docs/qa/beta8-nachweise/praxis-vergleich.json`) | 17 von 17: STEP gültig und ein Solid, STL geschlossen, 3MF-Dreiecke gleich STL, FCStd neu berechenbar, Volumina gleich den Referenzständen |

Slicebarkeit und Testdruck ungeprüft.

### Installer 0.9.4-beta.8 (Produktcommit `84c10ad`, Push-Lauf 46888749835, PR-Lauf 46888764048, beide grün)

| Artefakt | SHA-256 |
|---|---|
| `CAD Studio_0.9.4-beta.8_x64-setup.exe` | `57c792c0f7fb507d9a3444f874b8de68189556324e28cabeff0edf86973aa171` |
| `CAD Studio_0.9.4-beta.8_x64_en-US.msi` | `7bb57adf95f07e955e13bc70af78e41347e77ac4865310648972c0de337a4708` |

Ablage: `CAD Studio Releases/0.9.4-beta.8/`. Beide Hashes stimmen mit `SHA256SUMS.txt` überein (lokal neu berechnet und im Workflow geprüft).

Tatsächlich durchgeführte Prüfungen:
- **Windows-UI-Automation auf dem GitHub-Runner** (Workflow `.github/workflows/qa-beta8-installers-ui.yml`, Skript `docs/qa/beta8-windows-uia.py`, Lauf 46902591236 für Commit `f3efea8`, grün): EXE und MSI installiert, gestartet, mit der echten Oberfläche bedient und deinstalliert. Schritte: gültiges Sackloch (Restboden 0,287 mm) gesetzt, danach zu tiefes Sackloch (Ø 3,317 mm, Tiefe 4,7317 mm in 4 mm Material) ohne Sperre übernommen, beide mit Marker gespeichert, Projekt wieder geöffnet und als STL, STEP, 3MF und FCStd exportiert, Altprojekt (Kegelstumpf) dupliziert und mit Hinweis gespeichert, Maßkopplung diagnostiziert, repariert und exportiert, Beta-7-Fixture mit Öffnung von unten im Sacklochboden exportiert; dazu Healthcheck und FreeCAD-Anbindung.
- **Entwicklung des Skripts:** Der erste Lauf scheiterte am Skript (das zweite Loch lag im Hohlraum des bereits durchgehenden ersten Lochs und entfernte kein Material; Reihenfolge vertauscht). Zwei weitere Läufe scheiterten einmal an einem flüchtigen COM-Fehler der UI-Automation beim Durchlaufen der Steuerelemente (`An event was unable to invoke any of the subscribers`, jeweils in einem der beiden Durchläufe EXE oder MSI an wechselnder Stelle); das Skript wiederholt die Suche jetzt bei einem COM-Fehler. Alle Läufe für `9da0d7a` und `f3efea8` sind grün.
- **Lokal, still installierte Setup-EXE:** Installation, Programmstart (Prozess und eingebetteter Dienst, `/health` antwortet), Deinstallation. Über Sidecar und FreeCAD der Installation: gültiges Sackloch exakt (10 474,7173 mm³), zu tiefes Sackloch als Durchgangsbohrung exakt (10 457,4347 mm³), versetzte Tasche unter dem Loch (10 425,326 mm³), Querbohrung durch die ganze Wand (10 356,9115 mm³), Gegenbohrung von unten (3 475,5929 mm³) und Boden-Fixture der QA beta.7 (3 147,218 mm³) exportierbar mit gültigem einzelnem Solid und allen vier Formaten, leere Lochtiefe und Z-Position weiterhin abgelehnt („unvollständig“), Sackloch Ø 0,057 mm / 0,0567 mm Tiefe exakt (23 999,9999 mm³) in allen vier Formaten.
- **Nicht durchgeführt:** Lokale MSI-Installation (keine Administratorrechte; die MSI wurde nur auf dem Runner installiert), manuelle Mausbedienung der lokal installierten Oberfläche (stattdessen UI-Automation auf dem Runner), Slicebarkeit und Testdruck.

## Fehlerkorrektur 0.9.4-beta.9 (nach `docs/qa/0.9.4-beta.8-freigabepruefung.md`)

| Befund | Ursache | Behebung | Nachweis |
|---|---|---|---|
| B8-01 · P1 obere Bohrung in angehobener Form nach unten geöffnet | Das Bohrungs-Panel berechnete Start (`z_mm`), Vorschau und Vorabprüfung des Sacklochs aus `teil.hoehe_mm` (Standardhöhe 4 mm) statt aus der Oberkante der gewählten Form (`z_mm + Höhe` = 6 mm): gespeichert `z_mm` 0,8 / `h_mm` 4,2 statt 2,8 / 4,2. | `bohrungsOberkante` (`zeichnen.ts`) für Start, Vorschau und Vorabprüfung. Backend, Worker und Projektformat unverändert. | `qa_beta9_bohrung_hoehe.test.tsx`, `test_bohrung_hoehenbezug_native.py` (Negativkontrolle mit den beta.8-Werten), `qa_094_beta9.spec.ts` + `docs/qa/beta9-ui-messung.py`, Codex-Skript `beta8-hoehenbezug.py` |
| (neu nachgewiesen) Mittig-Bedingung bindet an die erste Form | `setzen()` verknüpfte die Bedingung mit der ersten Rechteck-/Kreisform statt mit der gewählten. | Bedingung bindet an die gewählte Form. | Vitest „mehrere Körper“, UI-Test „gestapelte Körper“ |
| P2 widersprüchliche Maßanzeige | Außenmaß zeigt Gesamthöhe ab Teilnullpunkt (6 mm), Beschriftung die Dicke (4 mm). | Nicht geändert, in `docs/KNOWN_ISSUES.md` dokumentiert. | – |
| P2 Netzgrenze bei Fase und Bohrung (bekannt seit beta.6) | FreeCADs Selbstschnittprüfung am erzeugten Netz. | Unverändert (kein Bezug zu B8-01). | – |

**Messverfahren.** Unabhängig von der Anwendung und ohne Koordinatenannahme am exportierten STEP: Zylinderfläche der Bohrung (Radius, Achsrichtung, axiale Ausdehnung = Tiefe), Abstand zur Oberseite (die Richtung „oben“ liefert eine Markiernase, auch bei gedrehten Körpern), Restboden aus Zylinder und Linienschnitt durch die Bohrachse, Volumen. Das Volumen allein genügt nicht: Der fehlerhafte Export von beta.8 hat mit 10 466,0760 mm³ nur 1,73 mm³ Abweichung vom Sollwert 10 464,3477 mm³.

Codex-Reproduktion (Platte 61 × 43 × 4 mm lokal um 2 mm angehoben, Sackloch Ø 3,317 mm, 3,2 mm tief) in beta.9 über die Oberfläche, gemessen im STEP: Zylinder Ø 3,317 mm von Z 0,8 bis 4,0 mm, Tiefe 3,2 mm, Restboden 0,8 mm, Öffnung an der Oberseite, Volumen 10 464,3477 mm³ (Soll 10 464,3477 mm³).

### Testergebnisse 0.9.4-beta.9 (lokal, Windows 11, FreeCAD 1.1.4)

| Lauf | Ergebnis |
|---|---|
| TypeScript und Produktionsbuild | sauber |
| Vitest | 401 von 401 (41 Dateien, darunter 16 neue) |
| Python mit FreeCAD 1.1.4 | 328 Tests (1 übersprungen) bestanden |
| Native FreeCADCmd-Tests | 40 bestanden (davon 13 neu: Höhenbezug mit unabhängiger Messung) |
| Playwright gesamt | 164 von 164 (davon 5 neu: `qa_094_beta9.spec.ts`) |
| QA-Specs mit Ausgabeordner (Praxis, Abschluss, beta2–beta7) | 77 von 77 |
| UI-Exporte `qa_094_beta9.spec.ts` unabhängig gemessen (`beta9-ui-messung.py`) | 5 Szenarien, 0 Abweichungen (angehoben, unverschoben, gestapelt, mehrere Bohrungen mit Wiederöffnen und Duplizieren, durchgehend) |
| Geometrieskripte `final_geometrie`, `beta4_native`, `beta4_flachenaudit`, `beta3-unabhaengig`, `beta2_native` und die Codex-Skripte `beta8-unabhaengig`, `beta8-praxis-replay`, `beta8-hoehenbezug` | ohne Fehler durchgelaufen |
| Praxisprojekte A–N (17 Exporte, `beta7-praxis-vergleich.py`) | 17 von 17: STEP gültig und ein Solid, STL geschlossen, 3MF-Dreiecke gleich STL, FCStd neu berechenbar, Volumina gleich den Referenzständen |

Isolierte Testverzeichnisse (eigenes Test-Home, Ausgabe nach `%TEMP%`). Das Ergebnis von `beta8-hoehenbezug.py` für das gespeicherte beta.8-Projekt (`z_mm` 0,8) bleibt absichtlich unverändert (Bestand); mit `z_mm` 2,8 liegen 0,01 und 0,79 mm über dem Boden im Material und ab 0,81 mm im Hohlraum. Nachweise: `docs/qa/beta9-nachweise/`. Slicebarkeit und Testdruck ungeprüft.

### Installer 0.9.4-beta.9 (Produktcommit `7258860`, Push-Lauf 47066762992, PR-Lauf 47066771613, beide grün)

| Artefakt | SHA-256 |
|---|---|
| `CAD Studio_0.9.4-beta.9_x64-setup.exe` | `f6ad84295a8f63c28588c5cf39b7abffef1c24cdeb8ef51824256dd23c40a297` |
| `CAD Studio_0.9.4-beta.9_x64_en-US.msi` | `b46f1182453db045d123e737247d17701292df1a4588e5914460d306323262d4` |

Ablage: `CAD Studio Releases/0.9.4-beta.9/`. Beide Hashes stimmen mit `SHA256SUMS.txt` überein (lokal neu berechnet und im Workflow geprüft).

Tatsächlich durchgeführte Prüfungen:
- **Windows-UI-Automation auf dem GitHub-Runner** (Workflow `.github/workflows/qa-beta9-installers-ui.yml`, Skript `docs/qa/beta9-windows-uia.py`, Lauf 47077433806 für Commit `c8db388`, grün): EXE und MSI installiert, gestartet, mit der echten Oberfläche bedient und deinstalliert. Alle Schritte der beta.8 (gültiges und zu tiefes Sackloch, Speichern und Wiederöffnen, Export in allen vier Formaten, Altprojekt mit Duplikat, Maßkopplung, Boden-Fixture) und neu **B8-01 in der installierten Oberfläche**: Platte 61 × 43 × 4 mm, lokales Z 2 mm, Sackloch Ø 3,317 mm / 3,2 mm Tiefe; das gespeicherte Projekt enthält `z_mm` 2,8 und `h_mm` 4,2, der Export gelingt. Entwicklung des Skripts: Der erste Lauf scheiterte nur an der Navigation des neuen Szenarios (Dialog „Ungespeicherte Änderungen verwerfen“ beim neuen Bauteil, wird jetzt bestätigt).
- **Lokal, still installierte Setup-EXE:** Installation, Programmstart (Prozess und eingebetteter Dienst, `/health` antwortet), Deinstallation. Das mit der Oberfläche der beta.9 erzeugte B8-01-Projekt (`docs/qa/beta9-nachweise/B9-angehoben.cadstudio.json`) wurde mit Sidecar und FreeCAD der Installation exportiert und mit `docs/qa/beta9-ui-messung.py` unabhängig gemessen: gültiger einzelner Solid, Zylinder Ø 3,317 mm von Z 0,8 bis 4,0 mm (Tiefe 3,2 mm, Restboden 0,8 mm, Öffnung oben), Volumen 10 464,3477 mm³ (Soll 10 464,3477 mm³), alle vier Formate. Dazu die Fälle der beta.8 (gültiges Sackloch 10 474,7173 mm³, zu tiefes Sackloch 10 457,4347 mm³, versetzte Tasche, Querbohrung, Gegenbohrung, Boden-Fixture, leere Lochtiefe und Z weiterhin „unvollständig“, Ø 0,057 mm / 0,0567 mm Tiefe exakt in allen vier Formaten).
- **Nicht durchgeführt:** Lokale MSI-Installation (keine Administratorrechte; die MSI wurde nur auf dem Runner installiert), manuelle Mausbedienung der lokal installierten Oberfläche (stattdessen UI-Automation auf dem Runner), Slicebarkeit und Testdruck.

- Vorbereitung der technischen Freigabe für Phase 0.9.5 (historischer Stand beta.12): `0.9.4-beta.12-freigabevorbereitung.md`.
- Unabhängige Abschlussprüfung zu beta.10 bis beta.12 und Korrekturstand beta.13: `0.9.4-beta.12-abschlusspruefung.md`.
