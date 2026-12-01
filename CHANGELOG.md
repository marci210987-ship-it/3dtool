# Änderungsprotokoll

## 0.9.4-beta.4 – Maßverarbeitung und Projektkompatibilität (B3-01 bis B3-03)

Branch `integration/0.9.4-beta` (Draft-PR #13), Basis `b0c9d28` (0.9.4-beta.3). Windows: EXE-Version `0.9.4-beta.4`, MSI-Version `0.9.4.4`, unsigniert, FreeCAD 1.1.x separat (getestet mit 1.1.4). Regressionstests und Testdaten aus `qa/0.9.4-beta.3-validation` (`84c0139`) übernommen. Keine neuen Produktfunktionen. Fundstellenliste und Kompatibilitätsstrategie: `docs/qa/massaudit.md` (Abschnitte 8 und 9).

- **B3-01 (P1) Sackloch:** `lochkreis_panel.tsx` rundete Radius, Starthöhe und Werkzeughöhe mit `bereinigen` auf 0,001 mm (Ø 0,057 → 0,058, Tiefe 0,0567 → 0,057). Jetzt `bereinigenFein` (nur Gleitkommarauschen); die Vorschau des Bohrwerkzeugs zeigt statt der festen Mindesttiefen (2 mm / 0,4 mm) die Eingabe. Beim Bearbeiten eines vorhandenen Lochkreises wurde der Durchmesser zudem auf 3 Stellen zurückgeschrieben (schleichende Maßänderung): behoben.
- **B3-02 (P1) Freie Kreisskizze:** `skizze_panel.tsx` setzte den Radius mit `Math.max(0.2, v / 2)` und rundete auf 3 Stellen (Ø 0,057 → 0,4 mm); der Bogenradius wurde mit `Math.max(0.4, …)` angehoben. `skizze.ts` rundete alle Skizzenmaße auf 0,001 mm und verlängerte kurze Linien beim Lösen von Parallel-/Rechtwinklig-Bedingungen auf 0,4 mm. Alles ersetzt durch `bereinigenFein` und die zentrale Prüfung `pruefeMass`. **Vergleichbare Werkzeuge:** Flächenskizzen (`flaeche.ts`: Kontur und Tiefe wurden auf 0,001 mm gerundet, getippte Konturen unter 0,4 mm still verworfen; Mausschwelle `ZUG_MIN_MM` jetzt von der Eingabevalidierung getrennt), gekoppelte Maße (`bedingungen.tsx`, `sidecar/bedingungen.py`), Text-Gravur, Schraubdom, SVG/DXF-Import, Sollmaße (`eigenteil.py`), Stückliste, Anzeige der Maße.
- **B3-03 (P1) Projektkompatibilität:** Kegel mit einem Durchmesser zwischen 0,01 und 0,05 mm (in Beta 1/2 gültig gespeichert und exportiert) sind beim Laden als Bestandsmaß erkannt (`bestand_mass: true`, optionales Feld, Format v2 unverändert) und bleiben mit unveränderter Geometrie exportierbar. Neue Eingaben unterliegen weiter 0 oder ≥ 0,05 mm; Maße unter 0,01 mm bleiben ungültig; die übrige Geometrievalidierung bleibt unverändert. Bearbeiten anderer Eigenschaften, Duplizieren, Undo/Redo, wiederholtes Speichern und Öffnen verändern das Bestandsmaß nicht; Skalieren mit Faktor ≥ 1 ist erlaubt. Strategie und historisch zulässige Maße: Audit Abschnitt 9.
- **Folgekorrektur Flächenaufbau:** Mit exakt gespeicherten Richtungsvektoren zerfiel ein Aufbau auf einer Fläche („Der Körper zerfällt in mehrere Teile“), weil er ohne Überlappung genau in der gespeicherten Ebene startet und diese in der Projektdatei auf 0,001 mm gerundet war. Der Aufbau wird zuerst mit der gespeicherten Ebene versucht, damit bestehende Projekte ihre Geometrie bit-genau behalten (Praxisprojekt F: 65 229,7194 mm³ wie in der Referenz). Scheitert er nur an einem Spalt von Mikrometern, legt `fc_worker._ebene_an_flaeche` Ursprung und Richtungen einmalig auf die tatsächliche ebene Körperfläche (Abstand ≤ 0,02 mm, Winkel ≤ 1°) und wiederholt ihn; Konturmaße bleiben unverändert. Eine erste Fassung rastete immer ein und veränderte dadurch das Volumen von Projekt F um 0,15 mm³; sie wurde deshalb auf den Rückfall beschränkt.
- **Weitere Korrekturen:** Abgleich BRep gegen STL im Worker mit relativer statt absoluter Toleranz (0,8 mm), Stückliste mit dynamischen Nachkommastellen, Live-Maße beim Aufziehen mit `formatMm`, Bohrungs-Warnung mit `formatMm`.
- **Neue Tests:** erweiterte Testmatrix mit nicht gerundeten Werten 0,0501 / 0,051 / 0,0567 / 0,057 / 0,0999 / 0,12345 / 1,23456 / 12,34567 und deterministisch erzeugten Zufallswerten (LCG, Startwert fest): `ui/src/massmatrix_werkzeuge.test.tsx` (Bohrung, Sackloch, Lochkreis, Skizze, Flächenskizze, Skalierhin-und-zurück), `ui/src/massmatrix.test.tsx`, `tests/test_massmatrix_native.py` (jetzt 5 Speicher-/Öffnungszyklen je Fall, Zwischen- und Zufallswerte, Bestandskegel nativ), `tests/test_qa_regression.py` (`BestandsprojekteB3`, `FlaechenAufbauEinrasten`), `ui/src/qa_final_durchmesser.test.tsx` (Bestandsmaße bei Bearbeiten/Duplizieren/Undo). Die drei neuen Codex-Tests (`qa_094_beta3_unabhaengig.spec.ts`: Sackloch, freie Kreisskizze, Beta-2-Kegelstumpf) laufen unverändert ohne Expected-Failure.
- **Lokale Prüfung (Windows 11, FreeCAD 1.1.4):** siehe `docs/qa/README.md`, Abschnitt „Fehlerkorrektur 0.9.4-beta.4“. Slicebarkeit ungeprüft (kein FDM-Slicer installiert), kein Testdruck.

## 0.9.4-beta.3 – Systematische Absicherung der Maßtreue und Exportpipeline (B2-01 bis B2-04)

Branch `integration/0.9.4-beta` (Draft-PR #13), Basis `e1fec25` (0.9.4-beta.2). Windows: EXE-Version `0.9.4-beta.3`, MSI-Version `0.9.4.3`, unsigniert, FreeCAD 1.1.x separat (getestet mit 1.1.4). Regressionstests und Fixtures aus `qa/0.9.4-beta.2-validation` (`daecfb9`) übernommen. Keine neuen Produktfunktionen. Vollständiges Maß- und Toleranz-Audit: `docs/qa/massaudit.md`.

- **B2-01 (P1) oberer Kegeldurchmesser:** Der Eigenschafteneditor akzeptierte jeden nichtnegativen Wert und rundete den Radius auf 3 Stellen (Ø 0,051 mm wurde 0,052 mm), das Backend ließ oben 0,049 mm zu. Neu: Jeder Kegeldurchmesser ist **0 (Spitze) oder mindestens 0,05 mm** (`laengeOderNull` im Frontend, je Durchmesser im Backend), Umrechnung mit `bereinigenFein`, Skalieren meldet, wenn der obere Durchmesser unter die Grenze fiele. Beim Tippen gilt die Zwischenstufe „0“ erst beim Verlassen des Feldes. Frontend und Backend wenden dieselbe Regel an.
- **B2-02 (P1) Export gültiger Kleinstkörper:** Die STL-Prüfung verlangte pauschal mehr als 1 mm³ (`stlcheck`), die Solid-Prüfung ebenso (`baue_teil`); bei Zylinder, Kugel, Kegel und Ellipse kamen zusammenfallende Rasterpunkte, eine fälschlich gemeldete Netz-Selbstüberschneidung (FreeCAD prüft mit absoluten Toleranzen), eine Sollmaß-Toleranz von 0,6/0,75 mm und gerundete 3MF-Koordinaten hinzu. Ersetzt durch geometrisch begründete Prüfungen: Volumen > 1e-12 mm³ und ≥ 1e-6 × Hüllquader (erkennt flache Netze unabhängig von der Größe), Punktraster `min(1e-4 mm, 1e-6 × Netzdiagonale)`, Selbstschnittprüfung an einer auf 20 mm vergrößerten Kopie sehr kleiner Netze, Sollmaß-Toleranz höchstens die halbe kleinste Soll-Abmessung, 3MF mit 1 nm Auflösung (6 Stellen). **Größenabhängige Tesselierung** (`_tess_toleranz`): Kleine gekrümmte Flächen bekommen höchstens ein Viertel ihrer kleinsten Abmessung als Abweichung (Ø 0,05 mm: 0,0125 mm statt 0,08 mm, 17 500 statt 800 Dreiecke, Volumenfehler 0,08 % statt 1,7 %); normale Teile bleiben bei 0,08 mm unverändert. Eine feinere Toleranz (0,002 mm) kostete 358 000 Dreiecke und 38 s ohne Gewinn. Vorschaukoordinaten, Hüllmaße und Volumen werden auf 1e-6 statt 1e-3/1e-2/1e-1 gerundet. Gültigkeit und Druckbarkeit bleiben getrennt: Der Druckhinweis unter 0,4 mm blockiert nie.
- **B2-03 (P2) Schraubdom:** Wandstärke unter 0,8 mm und Domhöhe unter 1 mm wurden still angehoben. Die Generatorregeln bleiben, aber ohne stille Maßänderung: Meldung mit Erklärung, „Dom hinzufügen“ gesperrt, Korrektur nur nach Klick auf „Auf 0,8 mm setzen“ bzw. „Auf 1 mm setzen“.
- **B2-04 (P2) Maßanzeige:** Neue `formatMm` (`ui/src/masspruefung.ts`): normale Maße wie bisher, Maße unter 1 mm mit drei gültigen Ziffern (0,05 ≠ 0,051 mm). Eingesetzt in 3D-Info, Maßlinien im Zeichenblatt (`zahlText`), Messwerkzeug (`fmt`), Dom- und Kantenanzeigen; Volumen unter 1000 mm³ in mm³ statt „0 cm³“.
- **Weitere Funde im Audit:** Lochkreis-Radius auf 0,001 mm gerundet (jetzt `bereinigenFein`); `_passt_soll` mit fester Toleranz 0,6 mm (jetzt relativ begrenzt) und Meldung mit zwei Nachkommastellen.
- **Geänderte bestehende Tests (beabsichtigtes Verhalten, dokumentiert in `docs/qa/README.md`):** `zeichnen.test.ts` (`zahlText(0,04)` jetzt „0,04“ statt „0“), `test_qa_regression.py` (oberer Kegel-Ø 0,025 mm statt 0,0125 mm im Gültig-Fall), `qa_094_beta2.spec.ts` (Schraubdom-Teil des Audit-Tests folgt der neuen, geforderten Bestätigung). Die beiden P1-Tests von Codex (oberer Kegel-Ø, 0,05-mm-Würfel) laufen unverändert ohne Expected-Failure.
- **Neue Tests:** parametrisierte Matrix über alle Grundkörper und die Prüfmaße 0,049 / 0,05 / 0,051 / 0,1 / 0,4 / 1 / 10 / 100 mm: `ui/src/massmatrix.test.tsx` (58 Fälle Frontend), `tests/test_massmatrix_native.py` (Kette Eingabe → Prüfung → Projektdatei → Wiederöffnen → FreeCAD → STL/STEP/3MF/FCStd, unabhängig vermessen; 77 gültige Fälle plus 11 Abweisungen), `tests/test_qa_schnittvolumen_native.py` (36 Schnittvolumenfälle von Codex), `tests/test_stlcheck_klein.py`, `tests/e2e/qa_094_beta3.spec.ts`.
- **Lokale Prüfung (Windows 11, FreeCAD 1.1.4):** Typecheck und Produktionsbuild sauber, Vitest 362/362, Python 279 Tests und 18 native FreeCAD-Tests grün (ein Test mit überholter Erwartung angepasst und wiederholt), Playwright 124/124, alle neun Praxisprojekte unabhängig vermessen. Slicebarkeit ungeprüft (kein FDM-Slicer installiert), kein Testdruck.

## 0.9.4-beta.2 – Fehlerkorrektur nach unabhängiger QA (QA-FINAL-001 bis -004)

Branch `integration/0.9.4-beta` (Draft-PR #13), Basis `dada37c` (0.9.4-beta.1). Windows: EXE-Version `0.9.4-beta.2`, MSI-Version `0.9.4.2`, unsigniert, FreeCAD 1.1.x separat (getestet mit 1.1.4). Die unabhängigen Regressionstests und Praxisprojekte aus `qa/0.9.4-final-validation` (`100d4c6`) sind übernommen. Keine neuen Funktionen.

- **QA-FINAL-001 (P1) behoben, Maßtreue:** Die Durchmesserfelder für Zylinder, Bohrung, Kegel (unten) und Ellipse in `zeichenblatt.tsx` setzten den Radius über `Math.max(0.2, v / 2)`. Ein gültiger Durchmesser von 0,05 mm (Radius 0,025 mm) wurde so still auf Ø 0,4 mm erhöht. Radius und Durchmesser werden jetzt konsequent getrennt behandelt (Radius = Ø / 2) und mit der neuen `bereinigenFein` (9 statt 3 Dezimalstellen) umgerechnet, damit auch Ø 0,051 mm (Radius 0,0255 mm) exakt bleibt. Dieselbe Klemmung steckte in `skalierenForm` (Skalieren ×0,5 klemmte still auf die Mindestgröße), in der Maßeingabe im Blatt, in der Flächenskizze (`zeichnen.ts`, `skizze.ts`: Extrusionshöhe wurde auf 0,4 mm angehoben), in den gekoppelten Maßen (`bedingungen.tsx`), im Seitenaufbau des Backends (`eff_tiefe = max(0.4, tiefe)`), in `flaeche_panel.tsx`, `stl_import.ts`, den STL-Bereichsfeldern und in den Skizzen-Prüfungen. Skalieren meldet jetzt „Skalieren nicht möglich“ (`skalierungFehler`), statt still zu klemmen. Kegelspitzen (oberer Durchmesser 0) bleiben gültig. Alle Pfade nutzen `MASS_MIN_MM` (Oberfläche) bzw. `MIN_MASS_MM` (Backend).
- **QA-FINAL-004 (P1) behoben, kleine gültige Ausschnitte:** Die Abtragsprüfung verglich das Körpervolumen vor und nach dem Abziehen mit der Schwelle `max(1e-4, 1e-8·V)`. Bei einem Körper von 100 000 mm³ lag die Schwelle bei 1·10⁻³ mm³ und lehnte den gültigen Abtrag von 1,25·10⁻⁴ mm³ ab (Differenz zweier großer Zahlen). Neu entscheidet das Volumen der Durchdringung von Körper und Werkzeug (`fc_worker._durchdringung`: OpenCascade `common`, Volumen des Schnittkörpers, Toleranz `KONTAKT_TOL_MM` = 1e-5 mm für die Dicke). Berührung (Fläche, Kante, Punkt), kontaktlose Werkzeuge und das vollständige Entfernen des Körpers bleiben Fehler, kleine gültige Ausschnitte werden angenommen. Dieselbe Prüfung gilt für Seitenausschnitte, abziehende Gruppen und Flächenausschnitte (`_hat_abtrag`) sowie für das Hinzufügen auf Flächen (`_hat_zuwachs`). Die Rückfallschwelle bleibt nur für den Fall bestehen, dass die Durchdringung nicht berechnet werden kann.
- **QA-FINAL-002 (P2) behoben:** Backend-Meldungen runden die Mindestgrenze nicht mehr auf eine Nachkommastelle („0,1 mm“ statt 0,05 mm). Neu `mm_text()` in `sidecar/eigenteil.py` (deutsche Schreibweise ohne Rundungsverlust), eingesetzt in allen Mindest- und Grenzmeldungen von `eigenteil.py` und `flaeche.py`. Auch die Mindestfläche eines Vielecks (bisher 0,1 mm², lehnte kleine gültige Vielecke ab) folgt jetzt der Mindestgrenze.
- **QA-FINAL-003 (P3) behoben:** `AGENTS.md`, `CLAUDE.md` und die Entwicklungsdokumentation nennen die geometrische Mindestgrenze 0,05 mm (Radius 0,025 mm), trennen die Druckempfehlung 0,4 mm davon und beschreiben die Regeln für Radius/Durchmesser, Rundung und die Durchdringungsprüfung.
- **Bewusst unverändert (legitime Druck- und Bedienungsgrenzen):** Generator-Mindestwände (1,2 mm), Pixelschrift-Mindestpixel 0,4 mm, Mausschwellen beim Aufziehen von Formen (`MIN_MM`), Anzeige-Mindeststärken der 3D-Vorschau (nur Darstellung) und die Mindestwand 0,8 mm des Schraubdoms (`erweitert.tsx`, Druckregel).
- **Tests:** neu `ui/src/qa_final_durchmesser.test.tsx` (Radius/Durchmesser für Zylinder, Bohrung, Kugel, Kegel, Ellipse, Skalieren), Grenzwerttests 0,049 / 0,05 / 0,051 / 0,1 / 0,4 / normale Größen in `ui/src/masspruefung.test.ts` und `tests/test_qa_regression.py`, Backend-Tests für kleine Abträge (Größenverhältnisse, gedrehte Körper, verschachtelte Gruppen, Flächen- und Seitenausschnitte, mehrere Schnitte). `qa_094_abschluss.spec.ts` von Codex ohne „erwarteter Fehlschlag“, Sollwerte unverändert.
- **Lokale Prüfung (Windows 11, FreeCAD 1.1.4):** Typecheck und Produktionsbuild sauber, Vitest 300/300, Python 270 Tests (1 übersprungen) und 14 native FreeCAD-Tests grün, Playwright 106/106, unabhängige Geometrieprüfung aller elf Exporte (sechs QA-Projekte plus Montageadapter, Sensoraufnahme, Kalibrierplättchen) ohne Abweichung. Slicebarkeit ungeprüft (kein Slicer), kein Testdruck.

## 0.9.4-beta.1 – Fehlerbehebung QA-001/QA-002 und flächenbasiertes Zeichnen

Branch `integration/0.9.4-beta` (Draft-PR #13), Basis PR #12 (`4efe831`) auf `integration/0.9.3-beta` (`5f22666`). Windows: EXE-Version `0.9.4-beta.1`, MSI-Version `0.9.4.1`. Unsigniert, SmartScreen kann warnen. FreeCAD 1.1.x (getestet mit 1.1.4) muss separat installiert werden. GitHub ist ab jetzt die verbindliche Entwicklungsgrundlage; neue Phasen gehen vom zuletzt freigegebenen Integrationsstand aus. Phase 0.9.5 beginnt erst nach Freigabe.

- **QA-001 (P1) behoben:** Eine negative Quaderbreite (−5 mm) wurde in `grundkoerper.tsx` über `zahl(…, fallback)` still durch 80 mm ersetzt. Neue zentrale Prüfung `ui/src/masspruefung.ts` (Arten `laenge`, `nichtnegativ`, `faktor`, `frei`; deutsches Komma). Eingebunden in `Zahlfeld`/`OptZahlfeld`, Schnell-Einfügen (alle Körperarten) und Bohrungs-Panel. Ungültige Felder werden rot markiert, eine Meldung erklärt den Fehler, es ändert sich keine Geometrie, bestehende Körper behalten den letzten gültigen Stand. Das Backend (`eigenteil_pruefen`) prüft weiterhin unabhängig. Positionen, Drehwinkel und Versätze dürfen negativ sein.
- **QA-002 (P1) behoben:** `_form_schneiden` im Worker prüfte nur bei Text, ob Material entfernt wurde. Neu prüft `_formen_abziehen` jede abziehende Form an der echten FreeCAD-Geometrie (Toleranz `max(1e-4, 1e-8·V)`): Ausschnitt, Bohrung, Tasche, Gravur, Seitenausschnitt, abziehende Boolesche Gruppe. Tangentialer Kontakt und vollständiges Entfernen des Körpers sind Fehler („Form N (Art): Der Ausschnitt berührt den Körper nicht. Prüfe Position und Tiefe.“). Die Oberfläche markiert Form N in der Formliste (⚠, „Ausschalten“-Knopf), der Export wird blockiert. Beim Export steht die konkrete Ursache als erste, sichtbare Meldung, die allgemeine Sammelmeldung („Mindestens ein Körper wurde nicht gültig erzeugt.“) folgt danach (`engine.py`).
- **Geometrisches Mindestmaß:** Die Grenze 0,4 mm (`MIN_MASS_MM`) stammt aus Phase C und ist die Düsenbreite, keine FreeCAD-Grenze. Prüfung mit der echten Pipeline: Details bis 0,01 mm ergeben gültige Körper, wasserdichte STL-Netze und richtige Volumina. Neu: `MIN_MASS_MM` = 0,05 mm (geometrisch, Backend und Oberfläche), `DRUCK_MIN_MM` = 0,4 mm nur als Druckhinweis (`kleine_details_hinweise`, blockiert nichts). Ebenso entfernt: harte Untergrenze von 1 mm³ Gesamtvolumen. Geänderte Tests: Grenzwerte 0,1 mm auf 0,01 mm (`test_eigenteil`, `test_flaeche`, `zeichnen.test.ts`), QA-Randfall 0,1 → 0,4 mm Schnellquader (jetzt über 0,05 mm zulässig). Grenzen: 3MF wird mit 0,08 mm Toleranz tesselliert, gekrümmte Details unter etwa 0,2 mm werden dort grob; generatorinterne Mindestwände (1,2 mm) bleiben unverändert.
- **Konsistente Grenze:** `MASS_MIN_MM` (Oberfläche, `ui/src/masspruefung.ts`) und `MIN_MASS_MM` (Backend) sind beide 0,05 mm: Schnell-Einfügen, Maßfelder, Bohrungen, Flächenskizzen, 3D-Maßfelder, STL-Import. Der ursprüngliche QA-Randfall 0,1 × 0,2 × 0,3 mm ist wieder ein positiver Test. Druckhinweise unter 0,4 mm blockieren weder Konstruktion noch Export (E2E-Test).
- **Bekannte Einschränkung (späterer Optimierungspunkt):** Das 3MF wird mit 0,08 mm tesselliert; gekrümmte Details unter etwa 0,2 mm werden dort grob. Der Exportalgorithmus bleibt unverändert.
- **Lokale Prüfung (Windows 11, FreeCAD 1.1.4):** Vitest 284/284, Typecheck sauber, Python 255 Tests (1 übersprungen) und 14 native FreeCAD-Tests grün, Playwright 95/95, Rotationstest 16/16 (`--repeat-each=8`), unabhängige FreeCAD-Prüfung der sechs QA-Exporte ohne Abweichung. Geänderte bestehende Tests sind im QA-Bericht (`docs/qa/README.md`) aufgeführt. Slicebarkeit ungeprüft (kein Slicer installiert), kein Testdruck.
- Unabhängige QA-Regressionstests und die sechs Testprojekte aus `qa/0.9.4-full-validation` übernommen (`docs/qa/`, `tests/e2e/qa_094_praxis.spec.ts`); die zwei Tests QA-001 und QA-002 laufen ohne „erwarteter Fehlschlag“. Neu: `tests/test_qa_regression.py`, `ui/src/masspruefung.test.ts`, `ui/src/qa001_grundkoerper.test.tsx`.

## Flächenbasiertes Zeichnen (PR #12)

- Ebene Körperflächen lassen sich in der 3D-Ansicht anklicken. Die Fläche wird hervorgehoben, das lokale Koordinatensystem entsteht automatisch, auch bei schrägen und gedrehten Flächen. „Auf Fläche zeichnen“ öffnet Rechteck, Kreis und Linienzug mit Maßeingabe und dem bestehenden Einrasten. „Hinzufügen“ und „Ausschneiden“ erzeugen echte FreeCAD-Körper; Richtung, Tiefe und durchgehender Schnitt sind einstellbar, die Vorschau zeigt das Prisma. Rückgängig, Speichern und der Export nutzen dasselbe Modell. Das Projektformat bleibt Version 2; `flaechen_features` ist optional. Gewölbte Flächen werden als nicht unterstützt gemeldet. Nicht gedruckt geprüft.

## 0.9.3-beta.1 – Integration zur Prüfung

- Branch `integration/0.9.3-beta`, Ausgangspunkt Rotation `2c6ceb5694a2305a8304eaa27d309f68a664c176`. Vollständige Commit-Verläufe von PR #9 (`0997756`) und PR #10 (`72e341a`) übernommen. Gemeinsame Importe und Stile zusammengeführt. Windows Actions ordnet den Build und die Artefakte über die genaue Head-SHA zu.
- Messmodus mit Punkt-, Kanten- und Flächenwahl, Maßlinien, lokalem Gesamtmaß und Gesamtmaß an Weltachsen. Gemeinsame Kantenenden definieren gerichtete Winkel bis 180°. Flächenwinkel bleiben zwischen 0° und 90°. Native Welthülle und Volumen stammen aus FreeCAD. Aus dem Netz geschätzte Kurvenmaße, lokale Hüllen und STL-Maße sind gekennzeichnet.
- Verschiebe-Gizmo nutzt den gemeinsamen Fangalgorithmus mit Hysterese und Fangmarken. Der Ausrichtungsdialog zeigt den Zielkörper in der Szene. Ein Anwenden erzeugt einen Verlaufsschritt. Bei einfachen 3D-gedrehten Quadern werden die transformierten Ecken berücksichtigt. Für komplexere Körper kann die Fanggeometrie von der tatsächlichen Oberfläche abweichen. X, Y und Z sind am ganzen Bauteil frei editierbar. Das Projektformat v2 bleibt gültig.
- Aus den sechs ausgelassenen USB-Organizer-Commits gezielt übernommen: Meldung für Gravuren ohne Materialkontakt (`a873fdd`), kompatible Vorschaukorrekturen aus `1a27f78` und `9dcdc08` sowie vier Backend-Regressionen aus `707ac1e`. Die bereits portierte Verrundungskorrektur bleibt erhalten. Die geänderten Text- und Quader-Standardpositionen (`a873fdd`, `f309829`), davon abhängige UI-Erweiterungen und die weitergehende Gravurwand-Prüfung (`1e1658d`) wurden ausgelassen.
- Windows x64: EXE-Version `0.9.3-beta.1`, MSI-Version `0.9.3.1`. FreeCAD 1.1.x muss separat installiert werden. Die Installer sind unsigniert, daher kann Windows SmartScreen anzeigen.
- Der lokale Commit `edfea08` (0.9.1) lässt sich auf GitHub weiterhin nicht auflösen. Abgleich mit diesem Stand und manueller Praxistest sind Voraussetzungen für eine Freigabe.

## 0.9.2-beta.1

Basis: Branch `fix/0.9-beta-release-blockers`, Commit `8689491` (0.9.0). Entwicklungsbranch `feature/rotation-0.9.2-beta`. Der lokale Stand 0.9.1 (Commit `edfea08`) lag nicht auf GitHub vor und ist **nicht** enthalten; er wird separat integriert.

- **3D-Drehung** (neu, Werkzeug „Drehen“, Taste R, neben der bestehenden Z-Drehung): Formen und ganze Teile (auch importierte STL-Körper) um X, Y und Z drehen, relativ oder absolut, mit negativen Winkeln und Dezimalstellen, kombiniert (Reihenfolge X, Y, Z um die festen Achsen, rechtshändig).
- Drehpunkt: Mittelpunkt der Form/Auswahl, Koordinatenursprung, freier Punkt (x, y, z) oder eine gewählte Bauteilkante (Drehung um deren Gerade). Mehrfachauswahl mit gemeinsamem Drehpunkt; Löcher in der Form drehen auf Wunsch mit.
- 3D-Dreh-Gizmo (Ringe X rot, Y grün, Z blau, Drehpunkt und Kante sichtbar) und Live-Vorschau der echten FreeCAD-Geometrie; Bestätigen, Abbrechen, Zurücksetzen, Rückgängig/Wiederholen; globaler Versatz nach der Drehung.
- Die Drehung geschieht im FreeCAD-Worker (`fc_worker._dreh3d_anwenden`) vor Vereinigung, Schnitt und Schnittmenge (Datenmodell `dreh3d` an Form und Teil, `sidecar/drehung.py`, `ui/src/drehung.ts`). Vorschau, STL, 3MF, STEP und FCStd zeigen dieselbe Geometrie. Projektdateien ohne `dreh3d` laden unverändert (Projektformat v2 bleibt).
- Übernommen aus `ccr-24917351-03e7um` (erste 3D-Rotation, 0.7.0): Datenmodell, Rechenmodul und Geometrietests, Panel und Gizmo, Außenmaß-Schätzung (auf die 0.9-Dateien portiert, kein Merge). Aus `codex/rotation-3d` (PR #8) wurde nur das Konzept „Drehung des ganzen Teils nach allen Features“ berücksichtigt, kein Code.
- Gezielt übernommen aus `fix/usb-organizer-ux-and-stability` (1 von 7 Commits, nicht in der Basis): Verrundungsfehler erhalten die gültige Geometrie und markieren den fehlgeschlagenen Schritt (`5b4048d`).
- **Nicht übernommen** (6 Commits aus demselben Branch: `a873fdd` 3D-Text-Platzierung/Gravurprüfung, ändert die Standardhöhe neuer Texte und ließ die Tests `erweitert` (Text) und `geometry_persistence` scheitern; `f309829` Quader-Ausschnitt/Ausrichtung/Live-Vorschau, `707ac1e` Tests dazu, `1a27f78`, `9dcdc08` und `1e1658d` Folgekorrekturen, die darauf aufbauen): Der Quader-Commit ändert die Standard-Platzierung neuer Quader (mittig statt frei bei 0/0) und ließ vier vorhandene Bedientests der Basis scheitern (`cad_studio_1_1_abnahme`, `cad_studio_1_3_abnahme` Szenario A, `phase10_1_review`, `phase10_stability_ux`). Beides wurde zunächst integriert und wieder zurückgenommen (Revert-Commits im Verlauf). Entscheidung offen: Features übernehmen und die Tests anpassen oder weglassen.
- Fold-Handyhalter (Platte 160 × 90 × 6, Rückenlehne 150 × 6 × 100 um 20° nach hinten um die untere Kante, vorderer Anschlag) als Integrationstest mit Export in alle Formate.
- Grenzen: gedrehte Formen lassen sich nicht spiegeln oder im Kreis anordnen; keine Fase/Rundung am Rand gedrehter Löcher; Teilkante und Seitenlöcher nicht mit gedrehten Formen kombinierbar (das ganze Teil drehen); gedrehte Teile nicht in der Schublade platzierbar; Kanten per Liste wählbar, nicht per Mausklick; Generator-Teile (Ersatzteile, Kabel, Gehäuse) sind nicht drehbar. Nicht gedruckt geprüft.
- Windows-MSI: Die MSI-Version ist `0.9.2.1` (WiX erlaubt keinen Text wie „beta“), die Setup-EXE trägt `0.9.2-beta.1`.

## 0.9.0

**CAD Studio 0.9 Beta** (Windows-Release-Vorbereitung, Branch `release/0.9-beta-windows`):

- **Projektformat v2:** Neues einheitliches Projektformat (`cadstudio.projekt`, `version: 2`) mit expliziter Speicherung aller Feature-Referenzen (`bezug_fid`, `bezug_tiefe_mm`, `zielFormMap`, `zielFormFids`, `zielSeitenlochIds`, `bool_gruppe`). Veraltete v1-/Altprojekte werden verständlich und ohne Veränderung abgelehnt.
- **Konstruktion & 3D-Export:** Grundkörper, freie Skizzen, Flächenskizzen, boolesche Körperoperationen, selektive Verrundungen/Fasen, Undo/Redo, STL-Import/Bereichsbearbeitung sowie STL-, 3MF- und STEP-Export.
- **Hinweise für Windows:** Benötigt eine separate Installation von **FreeCAD 1.1.x**. Der Installer ist **nicht code-signiert** (bei **SmartScreen** über *Weitere Informationen → Trotzdem ausführen* starten; getestet auf **Marcels PC** und Windows-CI).

## Unreleased – STL-Import (`feat/cad-studio-stl-import`)

- **Separater STL-Import (ASCII & binär):** Neuer Dateieingang *„3D-Modell importieren (STL)“* unter *„Import & eigene Vorlagen“* ([`ui/src/stl_import.ts`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/stl_import.ts), [`ui/src/zeichenblatt.tsx`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/zeichenblatt.tsx)) mittels `THREE.STLLoader`; übernimmt Originalabmessungen in mm, normalisiert auf lokalen Ursprung `(0, 0, 0)` und lehnt beschädigte/leere STL-Dateien verständlich ab. Der bestehende SVG-/DXF-Import bleibt unverändert.
- **Eigenständiges 3D-Objekt, Transformation & Skalierung:** Importierte STL-Modelle werden als `Eigenteil` (`mesh_stl`) verwaltet, in [`ui/src/ansicht3d.tsx`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/ansicht3d.tsx) samt Auswahl-Proxy/Gizmo dargestellt und lassen sich verschieben, drehen, duplizieren sowie per `STL-Skalierung` (`X`, `Y`, `Z` / `100 %`) skalieren.
- **FreeCAD-Vorschau & Export (`sidecar/fc_worker.py`, `sidecar/eigenteil.py`):** Transformierte/skalierte STL-Meshes werden in der 3D-Vorschau berechnet und als druckbare `STL`, `3MF` (inkl. `projekt.3mf`) und `FCStd` exportiert.
- **Qualitätssicherung:** `tsc --noEmit && vite build`, `20/20` Vitest-Dateien (`120/120` Tests inkl. `ui/src/stl_import.test.ts`), `46/46` Playwright-E2E-Tests (inkl. `tests/e2e/stl_import.spec.ts`) und `154/155` Python/FreeCAD-Tests (`1` übersprungen, inkl. `tests/test_stl_import.py`) bestanden.

## 1.4.2 – CAD Studio 1.4.2 (`fix/cad-studio-1.4.2-multi-selection`)

- **Mehrfachauswahl & Bauteiltransformation stabilisiert (`ui/src/zeichenblatt.tsx`, `ui/src/ansicht3d.tsx`):** Gemeinsames `weltZuTeilDelta` für Einzel-, Gruppen- und bauteilübergreifende Mehrfachauswahl (`fremdZiele`), sauberes Zurücksetzen der Auswahlzustände beim Wechsel auf Bauteilzeilen und erweiterte Pro-Teil-Netzdiagnose (`netzTeile`).
- **Sichtbarkeit mit FreeCAD-Vorschau synchronisiert (`ui/src/zeichenblatt.tsx`, `ui/src/ansicht3d.tsx`):** Ausgeblendete einzelne Formen (`sichtbar: false`) werden aus der 3D-Vorschau-Berechnung ausgefiltert, ohne das Datenmodell oder den Export zu verändern; `teilFormWeltPunkt` berücksichtigt bei gedrehten Bauteilen nur sichtbare Formen.
- **Praxis-Regression A–F & Gesamtabnahme:** [`tests/e2e/cad_studio_1_4_2_multi_selection.spec.ts`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/tests/e2e/cad_studio_1_4_2_multi_selection.spec.ts) mit echten `TransformControls`-Maus-Drags; `tsc --noEmit && vite build`, `19/19` Vitest-Dateien (`117/117` Tests), `45/45` Playwright-E2E-Tests und `152/153` Python/FreeCAD-Tests (`1` übersprungen) bestanden.

## 1.4.1 – CAD Studio 1.4.1 (`fix/cad-studio-1.4.1-stabilization`)

- **XYZ-TransformControls exakt mittig & gimbal-lock-frei (`ui/src/ansicht3d.tsx`):** Doppelte Weltkoordinaten-Vertauschung (`boxMitte`) behoben, `transformAnker` sitzt mittig am ausgewählten Körper; Quaternion-basierte Z-Drehwinkelberechnung und `gizmoWarAktivRef`-Schutz verhindern Sprünge und versehentliche Deselektion nach Gizmo-Ziehen.
- **Synchronisierte Auswahl- und FreeCAD-Geometrie (`ui/src/ansicht3d.tsx`, `ui/src/zeichenblatt.tsx`):** `auswahlGruppe.position` wird nach Drag-Ende und beim Neuaufbau sauber zurückgesetzt (keine versetzten Geister-Auswahlhüllen); Welt-Verschiebungen einzelner Formen in gedrehten Bauteilen berücksichtigen `teil.drehung`.
- **Layout-Stabilisierung & `Mehr ▾`-Menü (`ui/src/zeichenblatt.tsx`, `ui/src/styles.css`):** Automatisches Toolbar-`Mehr ▾`-Menü unter `1360 px`, `100dvh`/`max-width: 100vw`, `clamp(...)`-Seitenleisten und Header-Schutz gegen abgeschnittene Bedienelemente (`Exportieren`, `Einstellungen`, Eigenschaftenleiste, Statusleiste).
- **Verbindliche Regression & Gesamtabnahme:** [`tests/e2e/cad_studio_1_4_1_stabilization.spec.ts`](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/tests/e2e/cad_studio_1_4_1_stabilization.spec.ts) inkl. echter `TransformControls`-Maus-Drags; `tsc --noEmit && vite build`, `19/19` Vitest-Dateien (`117/117` Tests), `42/42` Playwright-E2E-Tests und `152/153` Python/FreeCAD-Tests (`1` übersprungen) bestanden.

## 1.4.0 – CAD Studio 1.4 (`feature/cad-studio-1.4-unified-workspace`)

- **Einheitliche 3D-Konstruktionsumgebung (Unified 3D Workspace):** Alle sichtbaren Bauteile (`Eigenteil`) eines Projekts werden gleichzeitig in einer gemeinsamen 3D-Szene mit ihren globalen Koordinaten (`x_mm`, `y_mm`, `z_mm`, `drehung`) dargestellt; die frühere Einzelteil-Isolation und künstliche Versatzdarstellung wurden entfernt.
- **Kontextabhängiges Duplizieren (`Strg+D` & Toolbar):** Ist eine Form gewählt, wird nur diese Form dupliziert; ist ein Bauteil gewählt, wird das gesamte Bauteil samt Formen und remappten `bedingungen` dupliziert. Beide Fälle aktivieren direkt `TransformControls` (`verschieben`).
- **Mehrfachauswahl, Gruppieren & Boolesche Operationen:** `Strg+Klick` / `Umschalt+Klick`, `Alle` / `Keine`, organisatorische Gruppen (`Gruppieren` / `Gruppierung aufheben`, `[G]`-Badge), vereinfachte Boolesche Operationen (`Vereinigen`, `Subtrahieren`, `Schnittmenge`) sowie gemeinsames Verschieben ohne Doppeltransformation abhängiger Formen.
- **Hierarchischer Objektbaum & Mehrteil-Export:** Einklappbare Bauteilstruktur mit Augen-Sichtbarkeitsschaltern, Doppelklick-Umbenennen und Kontextmenü; `Exportumfang` (`alle_sichtbaren`, `ausgewaehltes`, `ausgewaehlte`, `projekt`) inklusive kombinierter `projekt.3mf` (`gesamt_3mf`).
- **Viewport- & Layout-Fix:** Saubere Flex-Höhenkette (`min-height: 0`) und `clamp(...)`-Seitenleistenbreiten gegen abgeschnittene Bedienelemente (`1280×720` bis `2560×1440`, `100 %`–`150 %` Zoom).
- **Gesamtabnahme:** `tsc --noEmit && vite build`, `19/19` Vitest-Dateien (`117/117` Tests), `40/40` Playwright-E2E-Tests (`tests/e2e/cad_studio_1_4_abnahme.spec.ts`) und `152/153` Python/FreeCAD-Tests (`1` übersprungen) bestanden.

## 1.3.0 – CAD Studio 1.3 (`feature/cad-studio-1.3-interaction`)

- **Saubere Trennung von Auswahl & Werkzeugmodi:** Standardwerkzeug `Auswählen` (`V`), Klicks auf 3D-Körper wählen über parametrische Form-Proxies direkt einzelne Grundkörper und aktivieren nicht mehr unerwünscht das Bohrungswerkzeug; `Escape` kehrt in den Auswahlmodus zurück, Klick auf freie Fläche hebt die Auswahl auf.
- **3D-Transformationswerkzeuge (`TransformControls`):** Grafisches 3D-Verschiebewerkzeug (`G`) mit X (Rot), Y (Grün), Z (Blau), XY/XZ/YZ-Ebenengriffen, Rasterfang, Live-Positionsanzeige und Einzel-Undo-Schritt; Z-Drehen (`R`) für unterstützte Körper sowie `Duplizieren` (`Strg+D`) mit automatischer Auswahl und Verschiebemodus.
- **Intuitive Körperausrichtung & Stapeln:** Ein-Klick-Ausrichten (`Mittig X/Y`, `Aufsetzen (Z)`, `Links`, `Rechts`, `Vorne`, `Hinten`, `Rechts daneben`, `Dahinter`) mit Abstandsfeld und optionaler parametrischer Verknüpfung.
- **Objektstruktur, Inspector & Feinschliff:** Typ-Symbole, automatische Namen (`Quader 1`, `Quader 2`, `Bohrung (Kreis) 1`), Doppelklick-Umbenennen, Rechtsklick-Kontextmenü, kompaktes `Import & eigene Vorlagen`-Menü, größerer Ansichtenwürfel (`104px`), `15px`-Schrift und einheitliche Auswahlfarben ohne großflächige grüne Hintergründe.
- **Gesamtabnahme:** `19` Vitest-Dateien (`117` Tests), `150/151` Python/FreeCAD-Tests (`1` übersprungen), Produktionsbuild und `36/36` Playwright-E2E-Tests (`tests/e2e/cad_studio_1_3_abnahme.spec.ts`) bestanden.

## 1.2.0 – CAD Studio 1.2 (`feature/cad-studio-1.2-ui`)

- **3D-Standardansicht & vollflächiger 3D-Canvas:** `ansicht3d.tsx` mit `ResizeObserver` bis zum Canvas, `100%`-Höhenkette (≥ 90 % Canvas-Anteil im 3D-Bereich), interaktivem grafischem SVG-Ansichtenwürfel (`AnsichtenWuerfel.tsx`), schwebender Overlay-Steuerung und neutraler metallisch-grauer Bauteilfarbe (`#64748b`).
- **Durchgängiger Dark Mode (inkl. 2D & 3D):** Dynamischer `MutationObserver` für `scene.background` (`#0d1219`) und `GridHelper` in Three.js sowie CSS-Variablen (`--canvas-bg`, `--grid-minor`, `--grid-major`) auf dem 2D-SVG-Zeichenblatt.
- **Horizontale Konstruktionsleiste & Statusleiste:** Einheitliche SVG-Icons (`ui/src/icons.tsx`) statt Text-/Emoji-Knöpfen, linke Seitenleiste fokussiert auf Objektstruktur, kompakte untere Statusleiste (`workbench-statusleiste`).
- **Rechte Eigenschaftenleiste neu gruppiert:** **Abmessungen** (`Breite`, `Tiefe`, `Höhe`) und **Position** (`X`, `Y`, `Z`) direkt am Anfang ohne Scrollen, **Körperoperation** darunter, **Erweiterte Einstellungen** eingeklappt.
- **Startseite, Wiederherstellung & leeres Projekt:** Startseite mit direktem **„Projekt öffnen“** (`start-oeffnen`) neben **„Neues Bauteil“**, ohne redundanten Einzel-Button „Neue Schublade“; Wiederherstellung als kompaktes Modal (`rettung-modal`); leeres Projekt erzeugt keine roten Fehlermeldungen mehr.
- **Verbindliche DOM-Layout- & E2E-Abnahme (`tests/e2e/cad_studio_1_2_abnahme.spec.ts`):** `19` Vitest-Dateien (`116` Tests), `150/151` Python/FreeCAD-Tests (`1` übersprungen), Produktionsbuild und `33/33` Playwright-Tests bestanden.

## 1.1.0 – CAD Studio 1.1 (`feature/cad-studio-1.1-ux`)

- **AP1 Höhen-Fix & Stabilität:** Individuelle Körperhöhe (`h_mm`) und Starthöhe (`z_mm`) werden beim Schnell-Einfügen für alle Grundkörper (`Platte/Quader`, `Zylinder`, `Rohr/Ring`, `Kugel`, `Kegel`, `Ellipse`) direkt gesetzt und nicht mehr durch `teil.hoehe_mm` überschrieben (Regressionstests: `ui/src/ap1_hoehe.test.tsx`, `tests/test_ap1_stabilitaet.py`).
- **AP2/AP3 Designsystem & Profi-Workbench:** Einheitliche Desktop-CAD-Optik (`15px`-Basis, Hell-, Dunkel- und System-Design über `cadstudio_theme`), kompakte Status-Leiste im Header, gruppierte linke Werkzeugleiste (einklappbar & verstellbar), einklapp- und verstellbare Eigenschaftenleiste ohne horizontales Scrollen (`repeat(auto-fit, minmax(120px, 1fr))`), verschiebbarer 2D/3D-Splitter sowie vollflächige 3D-Ansicht (`flex: 1`).
- **AP4/AP5 3D-Bedienung & Werkzeuge:** 3D-Flächen-Hover-Hervorhebung, erweiterter Ansichtenwürfel (`Schräg`, `Oben`, `Vorne`, `Hinten`, `Links`, `Rechts`), 3D-Bohrvorschau, Lochkreis-Diagramm mit gestricheltem Teilkreis in der 2D-Livevorschau, Überlappungs-/Überstandswarnung sowie nachträgliche Bearbeitung bestehender Lochkreise (`lochkreis_id`).
- **AP6–AP8 Feature-Namen, Startseite & Exportdialog:** Manuelles Umbenennen von Formen (`form-name`), getrennte Projektverwaltung vs. Spezialgeneratoren auf der Startseite sowie moderner Exportdialog mit 3D-Vorschau, eingeklappten Technikdetails und prominenter „In Bambu Studio öffnen“-Aktion.
- **AP9 Gesamtabnahme:** `tests/e2e/cad_studio_1_1_abnahme.spec.ts` (Montagewinkel `60×40×5` + `60×5×40`, Lochkreis-Bearbeitung, Layout-Matrix `1280×720` bis `2560×1440`, Hell/Dunkel-Theme), `19` Vitest-Dateien (`116` Tests), `150/151` Python/FreeCAD-Tests (`1` übersprungen), `32/32` Playwright-Tests bestanden.

## 1.0.0 – CAD Studio 1.0 (`feature/cad-studio-1.0`)

- **Erweiterte 3D-Grundkörper & Skalierung (AP2):** `Kugel`, `Kegel / Kegelstumpf` und `Ellipse` in Frontend, Validierung (`sidecar/eigenteil.py`) und FreeCAD-Worker (`sidecar/fc_worker.py`) ergänzt; einheitliche Skalierungsfunktionen (`skalierenForm`, `×1,5` / `×0,5`).
- **Boolesche Operationen & vereinheitlichtes Bohrungswerkzeug (AP3):** Explizite Körper-Operationen (`vereinigen`, `abziehen`, `schnittmenge` / `Part.common`), erweitertes `BohrungPanel` mit Durchgang, Sackloch, Senkung, Schraubenlöchern (M3/M4/M5) und Seitenflächen-Bohrungen (`oben`, `vorne`, `hinten`, `links`, `rechts`), gleichmäßiges Verteilen (`gruppeVerteilen`) und kompakte Konstruktionshistorie.
- **Workbench-Speichern & Bambu-Studio-Integration (AP4):** Direktes Speichern (`💾 Speichern`) in der CAD-Workbench, Tastenkürzel und optionaler `open_bambu`-Endpunkt („In Bambu Studio öffnen“) für erzeugte STL/3MF-Dateien.
- **10-Objekte-Abnahme & UX-Politur (AP5–AP6):** Durchgängige Playwright-Abnahmesuite für alle 10 Referenzobjekte (`tests/e2e/cad_studio_1_0_abnahme.spec.ts`), Fix der 2D-SVG-Maske (`y={cam.y0}`), kompaktes `1280×720`-Layout ohne Seiten-Scrollen sowie vollständige QA über Python/FreeCAD (`148` bestanden, `1` übersprungen), Vitest (`114` bestanden), Vite-Build und Playwright (`29/29` bestanden).

## Unreleased (Phase 2.1 – `feature/phase-2-1-cad-workbench`)

- **CAD-Workbench-Layout:** Bildschirmfüllender `100vh`-Arbeitsbereich ohne Seiten-Scrollen, dauerhaft sichtbare Toolbar, umschaltbare **2D / Geteilt (2D + 3D) / 3D**-Ansicht, linke Werkzeug-/Objektleiste, rechte kontextabhängige Eigenschaftenleiste mit eigenem Scrollbereich und eingeklappten erweiterten Einstellungen.
- **Startseite überarbeitet:** Der universelle CAD-Editor steht als Hauptfunktion („Neues Bauteil konstruieren“) im Fokus; Spezialgeneratoren bleiben darunter verfügbar.
- **Eigenständiges Bohrungs- und Lochkreis-Werkzeug (`ui/src/lochkreis_panel.tsx`):** Lochkreis über Anzahl, Bohrungs-Ø, Teilkreis-Ø und Startwinkel mit automatischer Mittelpunktsübernahme; runde Bauteile mit verständlicher Randabstand/Winkel-Platzierung.
- **Stabile Kamera & Dezimaleingabe:** `Zahlfeld` (`ui/src/felder.tsx`) mit lokalem Eingabe-Entwurf (kein Springen bei Komma/Punkt); feste 2D-Kamera mit Mausrad-Zoom, Pan und **„Einpassen“**-Knopf (kein unerwartetes Neuskalieren bei Koordinatenänderungen).
- **Durchmesser-Fokus & Bohrungswarnungen:** Nur noch Durchmesser Ø statt doppeltem Radius/Durchmesser; rote Markierung und Warnung bei teilweise/vollständig außerhalb liegenden Bohrungen (`bohrungsWarnungen`).
- Praktisches Abnahmeszenario (`Flansch Ø 90×5 mm`, `Mittelloch Ø 14 mm`, `10× Ø 12 mm` auf `TK Ø 65 mm`) via Playwright in `11,4 s` inklusive STL/3MF-Export bestanden; Bericht unter `docs/PHASE_2_1_REPORT.md`.

## Unreleased (Phase 2 – `feature/phase-2-central-editor-and-kernel`)

- Eigenteil-Editor zur zentralen Konstruktionsoberfläche ausgebaut: Schnell-Einfügen von Grundkörpern (Platte/Quader, Zylinder, Rohr/Ring) und Bohrungen direkt über Maße (`ui/src/grundkoerper.tsx`).
- Dauerhafte **Randabstands-Bedingung (`randabstand`)** und 1-Klick-Zentrierung in Python und TypeScript ergänzt: Bohrungen und Elemente lassen sich ohne Koordinatenrechnen platzieren und wandern bei nachträglichen Maßänderungen automatisch mit.
- **Vollbild-Zeichenfläche** (`Vollbild`-Umschalter) und direkte Durchmesser-Eingabe (`Ø mm`) ergänzt.
- `sidecar/cad_kernel/`-Schnittstelle (`CadKernel`) sowie nativen **3MF-Export** (inkl. mm-Validierung) und **STEP-Export** in Worker, Sidecar und Ergebnisansicht integriert.
- Live-UI-Konstruktionstest (`tests/e2e/phase2_konstruktion.spec.ts`) sowie Phase-2-Unit- und Exporttests (`146` Python-Tests, `110` Vitest-Tests) bestanden; Bericht unter `docs/PHASE_2_REPORT.md`.

## Unreleased (Phase 1 – `feature/phase-1-stabilization`)

- `FreeCADSession`-Lifecycle bereinigt: Context-Manager, vollständiges Schließen aller Prozess-Pipes und Sockets (keine `ResourceWarning`s mehr), strukturierte Fehlertexte mit Worker-Logauszug bei Timeouts und Verbindungsabbrüchen.
- Konsistente `optimalBoundingBox()`-Nutzung beim erneuten Laden von `.FCStd`-Dateien im Worker sowie sauberes Schließen der Worker-Socket-Streams.
- Frontend-API (`api.ts`) erneuert bei `HTTP 403` einmalig das Sitzungstoken und gibt detaillierte Server-Fehlermeldungen weiter.
- `App.tsx` modularisiert (`projekt_mapper.ts`, `start_ansichten.tsx`), Three.js per Vite-Code-Splitting in eigenen Chunk (< 500 kB) ausgelagert und responsives Layout für `1280×720` bis `2560×1440` verbessert.
- Neue Regressionstests für Worker-Lifecycle, geometrische Genauigkeit (mittige Bohrung, Kreismuster, Vorschau vs. Export, parametrische Höhenänderung) und API-Fehlerbehandlung ergänzt (`142` Python-Tests und `109` Vitest-Tests bestanden).
- Dokumentation ergänzt: `docs/PROJECT_AUDIT.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/PHASE_1_REPORT.md`.

## 0.6.0

- Lokale Wiederherstellungskopie und Schutz ungespeicherter Änderungen.
- Abbrechbare Exportaufträge mit sichtbarem Status und aufklappbaren Fehlerdetails.
- Vollständige 3D-Teilevorschau mit Sichtbarkeitsschaltern, Zwischenspeicher und Überspringen überholter Anfragen.
- Gespeicherte Druck-/Materialprofile und Loch/Stift-Kalibrierprojekt mit fünf Spielmaßen.
- Dauerhafte Skizzenbedingungen für Rechtecke und Kreise (mittig, Abstand, gleiche Größe, parallel).
- Stückliste berücksichtigt den Projektbauraum anstelle fest vorgegebener 256 mm.
- Regressionstests für Wiederherstellung, Bedingungen, Vorschau, Abbruch und Bauraum.

- 3D-Messtest nach Scrollen korrigiert; zusätzlicher Regressionstest ohne lokale FreeCAD-Installation.
- Windows-Prüfung: 106 Frontend-Tests, 132 Python-Tests (einer übersprungen), alle 24 Bedienungstests sowie Installer und App-Start erfolgreich.
- Der Windows-Installer ist `CAD-Studio-0.6.0-Setup.exe` und `CAD-Studio-0.6.0.msi` auf der Releases-Seite. FreeCAD 1.1.x muss separat installiert sein. Der Installer ist nicht code-signiert, Windows SmartScreen kann warnen. Ein Hardware-Test auf Marcels PC ist noch nicht ausgeführt. Physische Druckpassungen sind weiterhin nicht bestätigt.

## 0.5.0

- 3D-Ansicht: Schnittebene (waagerecht und senkrecht, mit Schieber und Seitenwechsel) und Messen zwischen zwei Punkten.
- Druckausrichtung: Bewertung der sechs Lagen nach Überhang, Auflage und Höhe mit Empfehlung. Schraubdeckel des Gehäuses, Stopfen und Drehknopf werden druckfertig gedreht exportiert.
- Zeichnen: Schraubenlöcher voreinstellen (Durchgang, Kernloch, Gewindeeinsatz, M2 bis M5, Senk- und Zylinderkopf) und Schraubdome.
- Druckhinweise gelten jetzt auch für Ersatzteile, Kabelmanagement und Gehäuse. Kabelkanal, 90°-Ecke und Kabelauslass melden die 1,8 mm hohe Stufe zwischen Buchse und Boden (Stützen nur auf dem Druckbett einschalten); die Anleitung nennt das jetzt.
- Nicht gedruckt geprüft.
- Der Windows-Installer ist `CAD-Studio-0.5.0-Setup.exe` und `CAD-Studio-0.5.0.msi` auf der Releases-Seite. FreeCAD 1.1.x muss separat installiert sein. Der Installer ist nicht code-signiert, Windows SmartScreen kann warnen. Ein Hardware-Test auf Marcels PC ist noch nicht ausgeführt.

## 0.4.0

- Zeichnen: Vieleck-Punkte ziehen, einfügen und löschen; Langloch; Vieleck mit Eckenradius; Senkung, Gegenbohrung und Sechskant-Tasche an Löchern; Text (Pixelschrift); Gruppen mit Umschalt-Klick; Seitenlöcher; Drehteile aus einem Profil.
- Export: Druckhinweise zu Überhängen und dünnen Stellen bei eigenen Teilen.
- 3D-Ansicht mit der echten Geometrie (aus FreeCAD) beim Zeichnen, bei Ersatzteilen, Kabelmanagement und Gehäuse; Druckhinweise erscheinen dort live.
- Auto-Bestückung: Wünsche mit Seite (links, rechts, vorne, hinten) und Gruppe, Strahlsuche über mehrere Anordnungen, bessere Aufteilung des Rests als beim Zeilenverfahren.
- Nicht gedruckt geprüft; Maße und Toleranzen sind Modellwerte.
- Der Windows-Installer ist `CAD-Studio-0.4.0-Setup.exe` und `CAD-Studio-0.4.0.msi` auf der Releases-Seite. FreeCAD 1.1.x muss separat installiert sein. Der Installer ist nicht code-signiert, Windows SmartScreen kann warnen. Ein Hardware-Test auf Marcels PC ist noch nicht ausgeführt.

## 0.3.0

- Der Windows-Installer bleibt als GitHub Release liegen: `CAD-Studio-0.3.0-Setup.exe` und `CAD-Studio-0.3.0.msi`.
- FreeCAD 1.1.x muss separat installiert sein. Der Installer enthält FreeCAD nicht.
- Der Installer ist nicht code-signiert. Windows SmartScreen kann warnen.
- Ein Hardware-Test auf Marcels PC ist noch nicht ausgeführt.

## 0.2.0

- Schubladen-Konfigurator mit Hausraster 0.2-qs1, STL, FCStd, Stückliste und Montageplan.
- Eigene Teile zeichnen, inklusive SVG- und DXF-Umrissen.
- Ersatzteil-Generator mit acht parametrischen Teilen.
- Modulares Kabelmanagement mit gemeinsamer Steckverbindung.
- Elektronikgehäuse mit Schraub- und Schiebedeckel, Platinenstützen und Öffnungen.
- Oberfläche mit FrohnLabs-Wortmarke, dunkler Kopfleiste und Bambu-Grün.
- Im Schubladenplan steht der Box-Typ und die Feldgröße. Eine 1×1-Box zeigt nur „1×1“.

Ein Start auf Windows-Hardware und ein Druck auf dem P2S sind nicht ausgeführt.
