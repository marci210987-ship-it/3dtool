# Maß- und Toleranz-Audit CAD Studio 0.9.4-beta.4

Stand: Version 0.9.4-beta.4 (Fortschreibung des Audits von beta.3), Branch `integration/0.9.4-beta`. Anlass: Die Nachprüfung von 0.9.4-beta.2 (B2-01 bis B2-04) fand weitere Stellen, an denen die zugesicherte geometrische Mindestgrenze von 0,05 mm nicht durchgängig galt. Dieses Dokument erfasst deshalb **alle maßrelevanten Verarbeitungsschritte** mit jeder Mindestgrenze, Rundung, Klemmung und Toleranz samt technischer Begründung. Es ist die Referenz für neue Eingabepfade: Neue Grenzen werden nicht verstreut eingeführt, sondern hier eingeordnet.

## 1. Begriffe: sechs Arten von Grenzen

| Art | Bedeutung | Darf ein Maß ablehnen? | Beispiel |
|---|---|---|---|
| **G** Geometrisches Mindestmaß | Kleinstes Maß, das CAD Studio konstruiert und exportiert. Aus der Geometrie begründet, nicht aus dem Drucker. | Ja, mit Meldung | 0,05 mm |
| **K** FreeCAD-/OpenCascade-Toleranz | Numerische Genauigkeit des Geometriekerns und der Booleschen Operationen. | Nein, nur Entscheidungsgrundlage (Kontakt ja/nein) | 1e-7 mm, Kontakt 1e-5 mm |
| **N** Netztoleranz | Genauigkeit der Dreiecksnetze für STL, 3MF und Vorschau. | Nein | Abweichung 0,08 mm, bei kleinen Flächen feiner |
| **D** Druckempfehlung | Was ein Drucker voraussichtlich noch sauber druckt. Nur Hinweis. | **Nie** | 0,4 mm Düse |
| **R** Generatorregel | Feste Regeln einzelner Generatoren (Gehäuse, Kabel, Schraubdom, Pixelschrift), meist aus der Druckbarkeit. | Ja, mit Meldung und Erklärung | Wand 0,8 mm, Gehäusewand 1,2 mm |
| **A** Anzeige-/Bedienungstoleranz | Reine Darstellung und Mausbedienung. | Nein, ändert keine Daten | Mausschwelle 0,4 mm |

**Grundsatz:** Ein gültiges Maß wird nie verändert (kein Klemmen, kein Runden unter 1 nm), ein ungültiges nie ersetzt, sondern abgewiesen und erklärt. Druckbarkeit (D) und geometrische Gültigkeit (G) sind getrennte Eigenschaften.

## 2. Begründung der geometrischen Mindestgrenze (G)

`MIN_MASS_MM` (Backend, `sidecar/eigenteil.py`) = `MASS_MIN_MM` (Oberfläche, `ui/src/masspruefung.ts`) = **0,05 mm**, gültig für Längen, Breiten, Tiefen, Höhen und **Durchmesser**; für **Radien** bedeutet das 0,025 mm. Die frühere Grenze 0,4 mm war die Düsenbreite (Druckempfehlung), nicht Geometrie.

Messung mit der echten Pipeline (beta.1 und beta.3): Details von 0,4 bis 0,01 mm ergeben gültige Solids, wasserdichte STL-Netze und die analytischen Volumina. FreeCAD/OpenCascade rechnet mit 1e-7 mm; 0,05 mm ist 500-mal größer und lässt einen Sicherheitsabstand zur geprüften Verlässlichkeit bei 0,01 mm. Die Grenze gilt für jedes Maß einzeln: ein Körper mit einer Abmessung von 0,05 mm und anderen Abmessungen von 100 mm ist gültig.

Sonderfall Kegel: Jeder Durchmesser ist entweder **0 (Spitze)** oder **mindestens 0,05 mm** (`laengeOderNull` im Frontend, Prüfung unten/oben im Backend). Werte dazwischen sind ungültig. Beim Tippen von „0,051“ gilt die Zwischenstufe „0“ erst beim Verlassen des Feldes.

## 3. Übersicht der Verarbeitungsschritte

Spalte „Art“ nach Abschnitt 1. Dateiangaben beziehen sich auf das Repository.

### 3.1 Benutzereingabe und Validierung

| Schritt | Ort | Regel | Art | Begründung |
|---|---|---|---|---|
| Zahl lesen | `masspruefung.zahlAusText` | Komma oder Punkt, nur Dezimalzahl, endlich; leer/Text/`Infinity` ungültig | G | Eindeutige deutsche Eingabe, keine stillen Ersatzwerte |
| Längenmaß | `pruefeMass(…, "laenge")` | 0,05 mm ≤ Wert ≤ 1000 mm; sonst Meldung „zu klein/zu groß“ mit exakter Grenze | G | 1000 mm ist nur ein Unsinnsschutz; der Bauraum (256 mm) wird vom Backend geprüft |
| Länge oder Null | `"laengeOderNull"` | 0 oder 0,05 bis 1000 mm | G | Kegelspitze |
| Nicht negativ | `"nichtnegativ"` | ≥ 0 | G | Randabstände, Rundungen, Kanten (0 = aus) |
| Faktor | `"faktor"` | 0 < Faktor ≤ 1000 | G | Skalierung |
| Frei | `"frei"` | beliebig endlich | G | Positionen, Drehwinkel, Versätze (negativ erlaubt) |
| Zahlfeld/OptZahlfeld | `felder.tsx`, Prop `art` | Ungültiges: markiert (`aria-invalid`), Meldung, **kein** `onChange`; letzter gültiger Wert bleibt | G | QA-001 |
| Schnell-Einfügen | `grundkoerper.tsx` | Alle Felder werden geprüft, bei einem Fehler keine Änderung; Ring: Innen < Außen | G | QA-001 |
| Bohrungs-Panel | `lochkreis_panel.tsx` | Ø ≥ 0,05; Tiefe, Senkung, Abstände geprüft; Lochkreis-Ø ≥ `MASS_MIN_MM`; Sackloch: Radius, Starthöhe `Teilhöhe − Tiefe` und Werkzeughöhe `Tiefe + 1` mit `bereinigenFein` (B3-01) | G | QA-001 |
| Maß im Blatt | `zeichnen.masseSetzen` | 0,05 ≤ Wert ≤ 500 mm, sonst `null` (Feld bleibt offen); Rundung nur Gleitkommarauschen (`bereinigenFein`) | G / A | 500 mm Oberer Zeichenbereich |
| Skizzen-/Flächenfelder | `skizze_panel.tsx`, `skizze.ts`, `flaeche.ts`, `zeichenblatt.tsx` | Rechteck, Kreis, Bogen, Höhe, Tiefe ≥ `MASS_MIN_MM`; Extrusionshöhe ≥ 0,05 sonst Fehler (keine Anhebung); Kreis-Ø → Radius ohne Klemmung (B3-02: früher `Math.max(0.2, v/2)`), Skizzenkoordinaten und -maße mit `bereinigenFein`; Flächenkontur und -tiefe mit `rundeFein` (früher auf 0,001 mm gerundet und bei < 0,4 mm als „keine Kontur“ verworfen) | G | B2-01/QA-FINAL-001/B3-02 |
| Backend-Prüfung | `eigenteil.eigenteil_pruefen`, `flaeche.kontur_pruefen` | Rechteck, Kreis (Ø), Kugel (Ø), Kegel (je Ø 0 oder ≥ 0,05), Ellipse (beide Achsen), Höhen, Tiefen; Meldungen mit `mm_text()` (0,05 statt 0.1) | G | Unabhängige Prüfung auch für Projektdateien |
| Vieleck-Mindestfläche | `MIN_FLAECHE_MM2` = (0,05/2)² | Fläche kleiner: „keine Fläche“ | G | Entartete (gerade) Vielecke, nicht kleine gültige |
| Kegeldurchmesser | `eigenteil_pruefen` | **Neue Eingaben:** Ø 0 oder ≥ 0,05 mm. **Bestandsprojekte** (aus Datei geladen, `bestand_mass: true`): Ø ≥ 0,01 mm (`MIN_BESTAND_MM`), siehe Abschnitt 8 | G | B2-01 / B3-03 |
| Bauraum | `eigenteil_pruefen` (256 mm), `_bauraum_fehler` (+0,2 mm) | Hülle ≤ Bauraum | D / R | Drucker Bambu Lab P2S |

### 3.2 Radius-/Durchmesserumrechnung und interne Speicherung

| Schritt | Ort | Regel | Art |
|---|---|---|---|
| Speicherung | `Form.r`, `rx`, `ry`, `r2` (Radius), `b`, `t`, `h_mm` | Immer **Radius**, nie Durchmesser; JSON-Gleitkomma exakt, Projektformat v2 | – |
| Ø → Radius | `grundkoerper` (`dW / 2`), `Zahlfeld`-Handler (`bereinigenFein(v / 2)`), `masseSetzen`, Flächenskizze (`bereinigenFein`), Lochkreis | Division ohne weitere Klemmung | G |
| Radius → Ø (Anzeige) | `bereinigenFein(r * 2)` | Anzeige ohne 3-Stellen-Rundung | A |
| `bereinigenFein` | `zeichnen.ts` | Rundet nur Gleitkommarauschen (9 Stellen) | – |
| `bereinigen` | `zeichnen.ts` | 3 Stellen (0,001 mm) **nur für Positionen/Koordinaten** und Mauswerte (Koordinatenraster); nie für Durchmesser, Radien, Breiten, Tiefen, Höhen, Tiefen von Bohrungen/Ausschnitten | A |
| Speichern/Laden | `projekt_speichern`, `projekt_laden`, `Eigenteil.to_dict/from_dict` | Keine Rundung; Test: Formen nach Roundtrip identisch (`test_massmatrix_native`) | – |

### 3.3 Geometrieerzeugung, Skalierung, Transformation

| Schritt | Ort | Regel | Art |
|---|---|---|---|
| Körperbau | `fc_worker._form_koerper`, `_eigen_shape` | Maße direkt als `float`, 1:1 an FreeCAD | – |
| Skalieren (Form) | `zeichnen.skalierenForm`, `skalierungFehler` | Keine Klemmung; unter 0,05 mm (jeder von 0 verschiedene Durchmesser) Meldung „Skalieren nicht möglich“, Form unverändert | G |
| Skalieren (STL) | `eigenteil_pruefen` | skaliertes Netz ≥ 0,05 mm je Achse, Faktor > 0 | G |
| Seitenaufbau | `fc_worker._seitenloch_werkzeug` | Aufbau-Tiefe unverändert (früher `max(0,4; Tiefe)`); 0,2 mm Überlappung nur Konstruktionshilfe | K |
| Flächenwerkzeug | `fc_worker._flaechen_werkzeug` | Mindesttiefe `MIN_MASS_MM`; Ausschnitt 0,05 mm Überstand (Koplanarität vermeiden) | G / K |
| Drehung, Lage | `drehung.py`, `dreh3d` | `EPS` 1e-9, `MAX_BETRAG` 1e6 (Unsinnsschutz) | K |
| Abziehen/Kontakt | `fc_worker._durchdringung`, `_hat_abtrag`, `_hat_zuwachs`, `_formen_abziehen` | **Volumen der Durchdringung** (`common`), Kontakt-Dicke > `KONTAKT_TOL_MM` = **1e-5 mm**, Volumen > 1e-12 mm³; nur Berührung/kontaktlos/Vollentfernung sind Fehler; Volumendifferenz nur als Rückfall | K |
| Leeres Ergebnis | `_formen_abziehen`, Gruppen | Körper nach Abzug leer (Volumen ≤ 1e-9 mm³): „entfernt den gesamten Körper“ | K |
| Gültigkeit | `_solid_info`, `baue_teil` | `isValid`, genau 1 Solid, Volumen > 1e-6 mm³ (früher 1 mm³) | K |
| Kantenrundung/Fase | `fc_worker._kante_bearbeiten` | Maß ≤ halbe kleinste Seite (Backendprüfung) | G |

### 3.4 Vorschau und Messwerkzeuge

| Schritt | Ort | Regel | Art |
|---|---|---|---|
| Vorschaunetz | `fc_worker.vorschau_netze` | Koordinaten auf 1e-6 mm gerundet (früher 1e-3), Hüllmaße und Volumen auf 1e-6 | N |
| Maßanzeige | `masspruefung.formatMm` | Normale Maße wie bisher (1 bis 2 Stellen), unter 1 mm drei gültige Ziffern: 0,05 ≠ 0,051 | A |
| 3D-Info, Maßlinien, Messen | `ansicht3d.tsx`, `zeichnen.zahlText`, `messen_kern.fmt`, `erweitert.tsx`, `kanten_panel.tsx` | alle über `formatMm` | A |
| Volumen | `ansicht3d.tsx`, `zeichenblatt.tsx` | unter 1000 mm³ in mm³, sonst cm³ | A |
| Darstellungsmindeststärken | `ansicht3d.tsx` (`Math.max(0.4/0.2, …)` in Auswahl- und Griffgeometrie) | Nur Darstellung der Hüllen; ändern keine Daten | A |
| Messheuristik | `messen_kern.ts` (z. B. Kreiserkennung ab Radius 0,4 mm, Fehlergrenzen relativ 2–3 %) | Näherung für Netzmessung („≈“), keine Konstruktionsgrenze | A |
| Mausschwellen | `zeichnen.ts` `MIN_MM`, `flaeche.ts` `ZUG_MIN_MM`, `zeichenblatt.tsx` = 0,4 mm | Aufziehen einer Form per Maus unter 0,4 mm gilt als Klick. Getrennt von der Eingabevalidierung: `konturAusEntwurf` und alle numerischen Eingaben prüfen gegen `MASS_MIN_MM` | A |
| Zeichenraster | `RASTER_AUSWAHL` 0,1 / 0,5 / 1 / 5 / 10 mm | Bedienung | A |

### 3.5 Tessellierung

| Schritt | Ort | Regel | Art | Begründung |
|---|---|---|---|---|
| Standardabweichung | `TESS_STANDARD_MM` = 0,08 mm (STL, 3MF), Vorschau 0,12 mm | wie bisher für normale Teile | N | Ausreichend für 3D-Druck |
| Größenabhängig | `_tess_toleranz` | `min(Standard, 0,25 × kleinste Abmessung einer gekrümmten Fläche)`, Minimum 0,005 mm | N | OpenCascade sättigt ab etwa 1/5 des Radius (Kugel 8000 Dreiecke). Ø 0,05 mm: Toleranz 0,0125 mm = 17 500 Dreiecke, 0,08 % Volumenfehler (Standard: 800 Dreiecke, 1,7 %). 0,002 mm kostete 358 000 Dreiecke und 38 s |
| Winkel | `export_stl`: `AngularDeflection` 0,174 rad (10°) | unverändert | N | Sehnenfehler großer Rundungen |
| Normale Teile | unverändert | Faces ≥ 0,32 mm: Toleranz bleibt 0,08 mm | N | keine Änderung bestehender Exporte |
| Auflösung je Format | – | Die Facettenzahl unterscheidet sich: STL über `meshFromShape` mit Winkelgrenze 10° (Kugel Ø 0,05 mm: 2 648 Facetten, 0,55 % Volumenfehler), 3MF über `tessellate` (17 558 Dreiecke, 0,08 %). Beide liegen unter 1 %. | N | Messung der unabhängigen Prüfung beta.3 |

### 3.6 Exportvalidierung

| Schritt | Ort | Regel (alt → neu) | Art | Begründung |
|---|---|---|---|---|
| STL-Mindestvolumen | `stlcheck.pruefe_stl` | `> 1 mm³` → `> 1e-12 mm³` **und** Volumen ≥ 1e-6 × Hüllquader | G / K | Pauschal 1 mm³ lehnte gültige Kleinstkörper ab (B2-02). Das Verhältnis erkennt praktisch flache, entartete Netze unabhängig von der Größe |
| Punktidentität | `stlcheck._key` | Raster 1e-4 mm → `min(1e-4 mm, 1e-6 × Netzdiagonale)` | N | Eckpunkte von 0,05-mm-Körpern bleiben unterscheidbar; normale Teile unverändert |
| Zusammenfallende Eckpunkte | `stlcheck` | Fehler, wenn zwei Eckpunkte einer Facette auf denselben Rasterpunkt fallen | N | erkennt degenerierte Dreiecke |
| Geschlossenheit | `stlcheck`, `fc_worker._mesh_info` | jede Kante genau 2×, konsistente Orientierung, mannigfaltige Eckpunkte; FreeCAD `isSolid`, `hasNonManifolds` | N | Wasserdichtigkeit |
| Selbstschnitt | `_selbstschnitt` | FreeCAD-Prüfung mit absoluten Toleranzen: Netze unter 20 mm Größe werden für die Prüfung auf 20 mm vergrößert, **zusätzlich** so, dass die kürzeste BRep-Kante mindestens 1 mm lang ist (höchstens Faktor 1000) | N | Die Prüfung meldete bei Ø-0,05-mm-Zylindern und bei einem Sackloch Ø 0,057 mm in einer 60-mm-Platte fälschlich Selbstüberschneidungen; ab Faktor 10 verschwindet der Alarm (gemessen), echte Überschneidungen bleiben erkannt |
| Hüllmaß-Soll | `stlcheck` (Toleranz 0,75 mm), `_passt_soll` (0,6 mm), Abgleich BRep gegen STL im Worker (`mesh_bbox_ok`, 0,8 mm) | Toleranz höchstens die **halbe kleinste Soll- bzw. BRep-Abmessung** | N | Bei 0,05-mm-Teilen sonst wirkungslos (beta.4: auch der Worker-Abgleich, früher absolut 0,8 mm) |
| Lage | `stlcheck` ZMin −0,2 bis +0,6 mm | unverändert | R | Druckbettlage |
| Bauraum | `_bauraum_fehler`, `engine` | 256 mm (+0,2 mm bzw. +0,01 mm) | D / R | Drucker |
| 3MF | `cad_kernel/threemf.py` | Koordinaten 6 Nachkommastellen (1 nm), früher 4 (0,1 µm); `pruefe_3mf`: Einheit mm, ≥ 4 Dreiecke | N | 0,05 mm mit 0,1 µm = 0,2 % |
| Druckhinweise | `druckpruefung_geom.py` (`LINIE_MM` 0,4; Wand 0,8; Brücke 10 mm), `eigenteil.kleine_details_hinweise` (Maß < 0,4 mm) | Nur Hinweis, blockiert nie | D | Konstruierbar ≠ druckbar |

### 3.7 Exportdateien

| Datei | Genauigkeit | Prüfung in der Testmatrix |
|---|---|---|
| STEP | exakte BRep, 1e-6 mm Länge, 1e-6 relatives Volumen | neu gelesen mit `Part.read`: Hülle (`optimalBoundingBox`), Volumen, gültiger einzelner Solid |
| FCStd | exakte BRep | neu geöffnet und neu berechnet, Volumen |
| STL | Netz (32-Bit-Float): Hülle höchstens um die Tesselierungstoleranz kleiner, Volumen höchstens um den Sehnenfehler (3 % des gekrümmten Volumens, ebene Körper 1e-6 relativ) | geschlossen, nicht-mannigfaltig, Hülle, Volumen |
| 3MF | 1 nm, Netz wie STL | Einheit, Indizes, jede Kante genau zweimal, Hülle, Volumen |

## 4. Gefundene und behobene Abweichungen (beta.3)

| Nr. | Stelle | Befund | Behebung |
|---|---|---|---|
| B2-01 | `form-durchmesser-oben`, Schnell-Einfügen, Backend-Kegelprüfung | Oberer Kegel-Ø: alle nichtnegativen Werte erlaubt, Radius auf 3 Stellen gerundet; Backend ließ 0,049 mm zu | `laengeOderNull`, `bereinigenFein`, Backend: je Ø 0 oder ≥ 0,05 mm |
| B2-02 | `stlcheck` Volumen > 1 mm³; Selbstschnittprüfung; Punktraster; 3MF-Rundung; Sollmaß-Toleranz | Gültige Kleinstkörper (Zylinder, Kugel, Kegel, Ellipse, Würfel 0,05 mm) wurden beim Export abgewiesen | siehe 3.5/3.6 |
| B2-03 | `erweitert.tsx` Schraubdom | Wand < 0,8 mm und Höhe < 1 mm wurden still angehoben | Meldung mit Erklärung, „Hinzufügen“ gesperrt, Korrektur nur nach Klick auf „Auf 0,8 mm setzen“ |
| B2-04 | `ansicht3d.tsx`, `zeichnen.zahlText`, `messen_kern.fmt` u. a. | Anzeige rundete 0,05 mm auf 0,1 mm (bzw. auf 0,05 für 0,051) | `formatMm` |
| zusätzlich | `lochkreis_panel.tsx` | Lochkreis-Radius auf 0,001 mm gerundet | `bereinigenFein` |
| zusätzlich | `fc_worker` Vorschau | Vorschaukoordinaten auf 0,001 mm, Hülle auf 0,01 mm, Volumen auf 0,1 mm³ gerundet | 1e-6 |
| zusätzlich | `fc_worker._passt_soll` | Absolute Toleranz 0,6 mm | relativ begrenzt |

## 5. Bewusst unverändert (mit Begründung)

| Stelle | Wert | Art | Begründung |
|---|---|---|---|
| Gehäuse/Kabel/Ersatzteile Mindestwand | 1,2 mm (Vielfaches von 0,4 mm) | R | Druckbarkeit, vom Generator erklärt und abgelehnt |
| Schraubdom Mindestwand/-höhe | 0,8 mm / 1 mm | R | Druckregel; jetzt ohne stille Korrektur (B2-03) |
| Pixelschrift Mindestpixel | 0,4 mm (`MIN_PIXEL_MM`) | R | Lesbarkeit/Druck |
| Mausschwelle Aufziehen | 0,4 mm (`MIN_MM`, `ZUG_MIN_MM`) | A | verhindert Formen durch Klicks; wirkt nur auf Mausbewegungen, nicht auf Eingaben |
| Darstellungsmindeststärken in der 3D-Ansicht | 0,2 / 0,4 mm | A | nur Hüllen, keine Daten |
| Messheuristik (Kreiserkennung ab Radius 0,4 mm u. a.) | – | A | Näherung am Netz, „≈“ gekennzeichnet |
| Druckhinweis Dünne Wand 0,8 mm, Brücke 10 mm | – | D | nur Hinweis |
| Bauraum 256 mm | – | D / R | Drucker |
| Positionsraster 0,001 mm (`bereinigen`) | – | A | Koordinaten, keine Maße; eine Auflösung von 1 µm übersteigt die Druckgenauigkeit |

## 6. Numerische Toleranzen des Soll-Ist-Vergleichs (Testmatrix)

| Größe | Toleranz | Begründung |
|---|---|---|
| Hüllmaß STEP/FCStd | 1e-6 mm + 1e-7 × Soll | OpenCascade-Genauigkeit 1e-7 mm |
| Volumen STEP/FCStd | 1e-6 relativ | exakte BRep, Rundungsfehler der Volumenintegration |
| Hüllmaß STL/3MF | `Soll − (Tesselierungstoleranz + 1e-6)` bis `Soll + 1e-6` | Das Netz liegt innerhalb der Fläche |
| Volumen STL/3MF | 3 % des gekrümmten Volumens + 1e-6 × Gesamtvolumen | Sehnenfehler bei Winkel 10° (Zylinder 0,5 %, Kugel 0,2 %); ebene Körper exakt |
| Projektdatei | exakt gleich (`==` auf den Formen) | kein Rundungsverlust beim Speichern |
| Schnittvolumen (kleine Ausschnitte) | 1e-8 mm³ | `docs/qa/beta2_native.py`, Werkzeugkanten 0,05/0,051 mm |
| Kontakt (Berührung vs. Abtrag) | Dicke 1e-5 mm | 100-fach über OpenCascade, weit unter jedem gültigen Abtrag |

## 7. Testmatrix

| Ebene | Datei | Inhalt |
|---|---|---|
| Frontend, parametrisiert | `ui/src/massmatrix.test.tsx` | Schnell-Einfügen: Quader, Zylinder, Kugel, Kegel (Spitze und Stumpf), Ellipse, Ring, Bohrung × 0,049 / 0,05 / 0,051 / 0,1 / 0,4 / 1 / 10 / 100 mm: gültige Maße exakt (`r = Ø/2`), 0,049 mm abgewiesen; Kegel oben 0 / 0,049 / 0,05 / 0,051 |
| Frontend, Eigenschaften | `ui/src/qa_final_durchmesser.test.tsx` | Nachträgliche Ø-Änderung aller runden Formen, Skalieren, `masseSetzen`, Kegelspitze, oberer Kegel-Ø |
| Frontend, Prüfung | `ui/src/masspruefung.test.ts` | Alle Prüfarten, Grenzwerte, `formatMm` |
| Backend | `tests/test_qa_regression.py` | Grenzwerte je Körper, Kegel oben/unten, Meldungen, Vieleck, kleine Abträge in großen Körpern (gedreht, verschachtelt, Fläche, Seite, mehrere Schnitte) |
| Backend, STL-Prüfung | `tests/test_stlcheck_klein.py` | gültige Würfel 0,05 bis 250 mm, dünne Platte, entartete/offene Netze |
| **Native Kette** | `tests/test_massmatrix_native.py` | 11 Körperarten × 8 Prüfmaße (77 gültige Fälle plus 11 Abweisungen bei 0,049 mm): Prüfung → Projektdatei → Wiederöffnen → FreeCAD → STL/STEP/3MF/FCStd, unabhängig vermessen; kleine eigenständige Körper, kleine Details auf großen Körpern, kleine Ausschnitte |
| Native Schnittvolumen | `tests/test_qa_schnittvolumen_native.py` | 36 Schnittfälle von Codex (Grundkörper 8 / 100 000 / 15 625 000 mm³, Werkzeugkante 0,05 / 0,051 mm, sechs Kontaktarten) und Grenzwerte |
| E2E | `tests/e2e/qa_094_beta3.spec.ts`, `qa_094_beta2.spec.ts` (Codex, unverändert), `qa_094_abschluss.spec.ts`, `qa_094_praxis.spec.ts` | Oberfläche → gespeicherte Datei → Export; 3D-Info; Schraubdom |
| Praxisprojekte | `docs/qa/projekte`, `beta2-fixtures` | neun Projekte öffnen, exportieren, unabhängig vermessen (`final_geometrie.py`) |

## 8. Fundstellen der Rundungs- und Klemmungssuche (beta.4) mit Bewertung

Gesucht wurde projektweit nach `Math.round`, `toFixed`, `Math.max`/`Math.min` mit Maßkonstanten, `bereinigen`, Python-`round`, festen Mindestmaßen (0,2 / 0,4 / 1 / 2), versteckten Standardwerten (`|| 4`), Durchmesser-Radius-Umrechnungen und abweichenden Frontend-/Backend-Regeln. Bewertung: **K** Korrigiert (veränderte Eingabe oder Geometrie), **A** Anzeige/Bedienung (korrekt), **P** Positions-/Koordinatenraster 0,001 mm (korrekt, dokumentiert), **D** Druck-/Generatorregel (korrekt, dokumentiert).

| Fundstelle | Befund | Bewertung |
|---|---|---|
| `lochkreis_panel.tsx` Sackloch/Bohrung (`r`, `z_mm`, `h_mm`) | `bereinigen` auf 3 Stellen: Ø 0,057 → 0,058, Tiefe 0,0567 → 0,057 (B3-01) | **K** `bereinigenFein` |
| `lochkreis_panel.tsx` Lochkreis laden (`setBohrungD`) | Beim Bearbeiten eines vorhandenen Lochkreises wurde der Ø auf 3 Stellen gerundet zurückgeschrieben: schleichende Maßänderung | **K** |
| `lochkreis_panel.tsx` Vorschau (`Math.max(2, …)`, `Math.max(0.4, …)`) | feste Mindesttiefen nur in der Vorschau des Bohrwerkzeugs | **K** (zeigt jetzt die Eingabe; Vorschau ändert keine Daten) |
| `skizze_panel.tsx` Kreis-Ø (`Math.max(0.2, v / 2)` + `bereinigen`) | Ø 0,057 → 0,4 mm (B3-02) | **K** |
| `skizze_panel.tsx` Bogenradius (`Math.max(0.4, v)`) | Radius unter 0,4 mm angehoben | **K** |
| `skizze.ts` Konvertierung (27× `bereinigen`) | Rechteck-/Kreismaße auf 0,001 mm gerundet | **K** `bereinigenFein` |
| `skizze.ts` Solver (`Math.max(0.4, Länge)`) | kurze Linien wurden beim Parallel-/Rechtwinklig-Lösen auf 0,4 mm verlängert | **K** (nur bei Länge 0 Ersatzwert) |
| `flaeche.ts` `runde()` | Flächenkontur b, t, r, Tiefe und Ebenenvektoren auf 0,001 gerundet; Vektorrundung ergibt Winkelfehler bis 0,06° | **K** `rundeFein` (Positionen bleiben **P**) |
| `flaeche.ts` `konturAusEntwurf` (`MIN_MM` 0,4) | getippte Kontur unter 0,4 mm wurde still verworfen („Zuerst eine Kontur zeichnen“) | **K** prüft gegen `MASS_MIN_MM`; Mausschwelle getrennt als `ZUG_MIN_MM` |
| `fc_worker._flaechen_werkzeug` Aufbau auf Fläche | Der Aufbau startet ohne Überlappung genau in der Ebene; die gespeicherte Ebene (32-Bit-Netz, 3-Stellen-Rundung der Projektdatei) lag um bis zu 0,5 µm daneben. Mit exakt gespeicherten Richtungsvektoren (beta.4, `rundeFein`) zerfiel der Körper in zwei Teile (QA F) | **K** Zuerst wird die gespeicherte Ebene unverändert versucht (Bestandsgeometrie bleibt bit-genau); nur wenn der Aufbau dadurch scheitert, legt `_ebene_an_flaeche` Ursprung und Richtungen einmalig auf die tatsächliche ebene Körperfläche (Abstand ≤ 0,02 mm, Winkel ≤ 1°). Konturmaße bleiben unverändert |
| `bedingungen.tsx`, `sidecar/bedingungen.py` | gekoppelte Breite/Tiefe: Rundung 0,001 und Boden 0,4 mm | **K** 1e-9, Boden `MIN_MASS_MM` |
| `zeichnen.ts` `masswertText`, Meldungen, `ansicht3d.tsx` Maßfelder | Anzeigetext des Ø auf 3 Stellen, wird beim Bestätigen zurückgeschrieben | **K** `bereinigenFein`/`formatMm` |
| `zeichenblatt.tsx` Text-Gravur (`z_mm`, `h_mm`) | Gravurtiefe auf 3 Stellen gerundet | **K** |
| `schrauben.ts` Dom (`r`) | Radius aus Wand + Loch auf 3 Stellen | **K** |
| `import.ts` SVG/DXF (`r`, `b`, `t`, `radius`) | importierte Maße auf 3 Stellen | **K** (Koordinaten **P**) |
| `sidecar/eigenteil.py` Sollmaße (`round(…, 3)`) | Sollgröße auf 3 Stellen | **K** 9 Stellen |
| `sidecar/engine.py` Stückliste (`round(…, 2)`) | Maße unter 1 mm erschienen als „0,05“ für 0,0567 | **K** dynamische Stellen |
| `sidecar/fc_worker.py` Abgleich BRep gegen STL (0,8 mm) | absolute Toleranz | **K** relativ begrenzt |
| `stl_import.ts`, `stl_bereich.ts`, `zeichenblatt.tsx` STL-Bereichsfelder | Mindestmaß 0,4 → `MASS_MIN_MM` (beta.3); Bereichsränder ±0,5 mm um den Klickpunkt | Mindestmaß **K**, Klickränder **A** |
| `zeichnen.ts` `snap`/`raster` (`Math.round(wert / raster) * raster`) | Einrasten auf das Zeichenraster | **A** (abschaltbar, Bedienung) |
| `zeichnen.ts` `kreisAus`, `rechteckAus`, `langlochAus` (`bereinigen`) | aus Mauszügen erzeugte Maße | **P/A** (numerische Eingaben laufen über `masseSetzen`) |
| `zeichenblatt.tsx` `toFixed(1)` Live-Maße beim Aufziehen | Anzeige | **K** `formatMm` |
| `ansicht3d.tsx` `Math.round(…)` (Gizmo-Pixel, Schrittraster, Vorschau-Schlüssel) | Interaktion und Cache-Schlüssel | **A** |
| `ansicht3d.tsx` `Math.max(0.4/0.2, …)` in Hüllgeometrie | Darstellungsmindeststärke der Auswahlhüllen | **A** |
| `messen_kern.ts` Kreiserkennung ab Radius 0,4 mm, relative Fehlergrenzen | Näherung am Netz (STL-Messung, „≈“) | **A** |
| `drehen.tsx`, `drehung.py` Winkelrundung 0,001° | Winkel, keine Längenmaße | **P** |
| `zeichenblatt.tsx` Kantenwert-Schlüssel (`Math.round(w * 1000)`) | nur Cache-Revision der Vorschau | **A** |
| `erweitert.tsx` Dom: Wand ≥ 0,8 mm, Höhe ≥ 1 mm | Generatorregel, jetzt mit Bestätigung (beta.3) | **D** |
| `druckpruefung_geom.py`, `eigenteil.kleine_details_hinweise` | Druckhinweise (0,4 mm Düse, 0,8 mm Wand) | **D** |
| `fc_worker.py` Kanten-/Messdaten (`round(…, 3/4)`) | Koordinaten der Kantenauswahl (Positionen) | **P** |
| `layout.py`, `montage.py`, `autofill.py` Rundungen (3 Stellen) | Schubladen-Planung in Rasterzellen | **P/D** |
| Generatoren (`ersatzteil`, `kabel`, `gehaeuse`) | Mindestwände 1,2 mm u. a. mit Meldung | **D** |

Gemeinsame Funktionen: Prüfung `pruefeMass`, Konstanten `MASS_MIN_MM`/`MIN_MASS_MM`, Rundung `bereinigenFein`, Anzeige `formatMm` bzw. `mm_text`. Keine werkzeugspezifische Eigenregel für Mindestmaße außer den hier genannten.

## 9. Kompatibilitätsstrategie für Bestandsprojekte (B3-03)

**Problem.** Beta 3 verschärfte für Kegel die Regel auf „Ø 0 oder ≥ 0,05 mm“ (B2-01). Ein in Beta 2 gespeichertes und exportiertes Projekt mit einem Kegelstumpf (oben Ø 0,025 mm) wurde dadurch beim Export gesperrt.

**Prinzip.** Die Mindestmaße gelten für **neue Eingaben**. Ein bestehendes Projekt wird nach seiner **geometrischen Gültigkeit** beurteilt; die Geometrie wird nie verändert, nicht vergrößert und nicht stillschweigend neu bewertet.

**Umsetzung (ohne neue Projektformatversion, Format v2).**
1. Beim Laden (`Eigenteil.from_dict`) markiert das Backend jeden Kegel, dessen Durchmesser zwischen `MIN_BESTAND_MM` (0,01 mm) und `MIN_MASS_MM` (0,05 mm) liegt, mit dem **optionalen** Feld `bestand_mass: true` (Kopie der Formdaten, Originale bleiben unverändert). Alte Programmversionen ignorieren das Feld.
2. `eigenteil_pruefen` wendet für markierte Kegel die Untergrenze 0,01 mm an, für alle anderen die aktuelle 0,05 mm. Unter 0,01 mm bleibt der Kegel ungültig (nicht als zuverlässig konstruierbar nachgewiesen; Messung in beta.1: 0,01 mm gültig).
3. Direkt konstruierte Teile (Tests, neue Eingaben über die Oberfläche) tragen die Markierung nicht und unterliegen der aktuellen Grenze. Die Oberfläche prüft jedes **geänderte** Maß gegen `pruefeMass`: Ø 0,03 mm im Feld „Oben-Ø“ wird abgewiesen, der gespeicherte Bestandswert bleibt.
4. Bearbeiten anderer Eigenschaften, Duplizieren, Undo/Redo, Speichern und Wiederöffnen lassen das Bestandsmaß unverändert (getestet). Skalieren mit Faktor ≥ 1 ist erlaubt, weil es kein kleineres Maß erzeugt; Verkleinern unter 0,05 mm wird gemeldet.
5. Die Geometrievalidierung wird **nicht pauschal umgangen**: Bauraum, Mindestwerte aller anderen Formen, Gültigkeit des Volumenkörpers, Kontaktprüfung und Exportprüfungen gelten unverändert.

**Historisch zulässige Maße.** Verglichen wurden die Prüfregeln aller Betas: Alle übrigen Mindestmaße wurden mit beta.1 (0,4 → 0,05 mm) und beta.3 (Vieleck-Mindestfläche) **großzügiger**, nicht strenger. Bestandsprojekte mit Maßen ≥ 0,4 mm bleiben daher unverändert gültig; der Kegel war die einzige Verschärfung. Tests: `BestandsprojekteB3` (Python), `test_bestandskegel_aus_frueheren_betas_bleiben_exportierbar` (nativ, Ø 0,01 bis 0,049 mm unten und oben, Volumen gegen die Kegelstumpfformel), `qa_final_durchmesser.test.tsx` (Bearbeiten, Duplizieren, Undo/Redo), Codex `Kegelstumpf-Alt.cadstudio.json` (Playwright).

## 10. Sackloch-Durchbruch und Kopplungsmaße (beta.5)

**Sackloch (B4-01).** Maßgeblich ist die Materialdicke unter dem Lochboden entlang der Bohrachse, nicht die Gesamthöhe oder die Bounding-Box. `fc_worker._boden_dicke` schneidet vor der Operation eine kurze Linie vom Lochboden (Achse, ggf. gedreht) mit dem Körper; Dicke ≤ `KONTAKT_TOL_MM` (1e-5 mm, Kategorie K) bedeutet Durchbruch. Ein Rest von 0,01 mm gilt als Boden (getestet), Tiefe = Materialdicke und mehr als Durchbruch. Gilt für Formen mit `sackloch: true` und Seitenlöcher mit `sackloch: true`; unmarkierte Bestands-Sacklöcher werden nicht verändert und nicht geprüft (Bestandsregel wie Abschnitt 9). Die Vorabprüfung der Oberfläche (`bodenDickeUnterLoch`) ist nur eine Komfortmeldung; verbindlich ist das Backend.

**Kopplungen (B4-04).** `breite_gleich`/`tiefe_gleich` begrenzen nicht mehr: ein Ergebnis unter `MASS_MIN_MM` ist ein Konflikt (`KopplungsKonflikt` bzw. Fehler in `bedingungenAnwenden`). Der Eckenradius eines gekoppelten Rechtecks wird weiterhin auf `min(radius, b/2, t/2)` begrenzt, weil der Radius geometrisch nicht größer sein kann (kein Mindestmaß, keine stille Maßänderung der Eingabe).

**Bestandsmaße in der Oberfläche (B4-02).** Kegel mit Ø > 0 und < 0,05 mm zeigen einen Hinweis (`istBestandsmass`).

## 11. Sackloch-Prüfverfahren (beta.6, durch Abschnitt 12 ersetzt)

**Verfahren.** (a) Beim Schnitt: R = Körper ∩ Lochwerkzeug; jede Berandungsfläche von R, die an die Oberfläche des Körpers grenzt (Abstand des inneren Punkts zur Körperhülle ≤ `KONTAKT_TOL_MM` / 2), muss zur Bohrungsöffnung zeigen (cos ≥ 0,25), sonst Durchbruch; Flächen ≤ 1e-9 mm² ignoriert. (b) Nach jedem späteren Schritt: Abstand des entfernten Materials zum Lochwerkzeug ≤ `KONTAKT_TOL_MM` (Kategorie K) ist ein Durchbruch. (c) Achsenprüfung als zusätzliche Schranke für exakt bündige Böden. Alle Toleranzen sind OpenCascade-Toleranzen (1e-7 mm) mit Sicherheitsfaktor, keine Druckgrenzen; die bisherigen Maßregeln gelten unverändert (Boden 0,002 mm, Wand 0,0115 mm bleiben gültig, getestet).

**Grenzen.** Das Verfahren bewertet Geometrie, nicht Druckbarkeit (Boden unter 0,4 mm erzeugt nur den Druckhinweis). Berührung ohne Fläche (Tangente) ist keine Öffnung. Die Flächenklassifikation nutzt einen inneren Punkt je Fläche; Flächen mit gemischter Lage (teils Außenhaut, teils Material) entstehen bei der Schnittbildung nicht. Spätere Operationen, die die Wand nur nahe (aber über 1e-5 mm entfernt) berühren, sind erlaubt. Kantenbearbeitungen (Fase, Rundung) werden nach den Ausschnitten angewandt und nicht als Öffnung gewertet. Die Prüfung gilt nur für Objekte mit `sackloch: true`.

**Pflichtfelder.** Ein markiertes Sackloch ohne gültige Lochtiefe (> 0) oder Z-Position wird nie zur Durchgangsbohrung ergänzt, sondern abgelehnt (`_sack_unvollstaendig`).

## 12. Sackloch-Prüfung am fertigen Körper (beta.7; seit beta.8 abgeschaltet, Code erhalten, siehe Abschnitt 13)

**Aufgabe.** Ein mit `sackloch: true` markiertes Werkzeug T (Achse vom Lochboden zur Öffnung) muss im fertigen Körper F ein Sackloch bleiben: Boden und Wand dürfen nicht in einen anderen Hohlraum oder nach außen durchbrochen sein. Bearbeitungen der Eintrittsseite (Senkung, Planschnitt, schräge oder gekrümmte Eintrittsfläche) sind zulässig. Entscheidend ist allein die Geometrie des Endkörpers; Reihenfolge und Entstehungsgeschichte spielen keine Rolle, ebenso wenig, ob Hohlräume in CAD Studio oder einem anderen CAD-System (STEP, STL) entstanden sind.

**Verfahren** (`fc_worker._sack_pruefen`, Endprüfung `_sack_endpruefung` nach allen Operationen, vor einer Gesamtdrehung). Bezeichnungen: aus = Einheitsvektor Boden → Öffnung, Kappe = ebene Bodenfläche von T, delta = Wandstärke, eps = Sondendicke.
1. **Boden (A).** Die Kappe, um 0,25·eps verschoben und eps dick unter den Boden gezogen, muss in F vollständig Material sein (Fehlvolumen ≤ SACK_REL der Sonde).
2. **Wandring am Boden (B).** Der Ring der Breite delta um die Kappe, in den ersten eps über dem Boden, muss Material sein. Das verhindert, dass ein Hohlraum oder die Außenseite die Wand schon am Boden öffnet.
3. **Wand darüber (C).** Der Ring der Breite delta um T bis zum Werkzeugende wird mit F geschnitten. Der verbleibende Leerraum darf keine **Decke** haben: Jede Randfläche des Leerraums, die an F grenzt (Abstand ≤ 0,3·delta zur Hülle von F), wird an einem inneren Punkt klassifiziert. Die Seite des Materials bestimmt eine Punktprobe (`isInside` im Abstand 0,2·delta), nicht die Flächenorientierung. Zeigt die Außennormale des Leerraums zur Öffnung (cos > 1e-4), liegt Material über Leerraum (Tasche, Querbohrung, Hinterschnitt): Durchbruch. Senkungen, Planschnitte, Stufen, schräge und gekrümmte Eintrittsflächen haben nur Flächen, deren Leerraum-Normale von der Öffnung wegzeigt oder senkrecht steht, und gelten als Bearbeitung der Eintrittsseite.
4. **Nicht prüfbar.** Scheitern eine Boolesche Operation, die Bodenfläche oder die Flächenklassifikation, meldet CAD Studio „Das Sackloch konnte geometrisch nicht zuverlässig geprüft werden (Grund)“ und gibt den Export nicht frei. Eine nicht durchführbare Prüfung gilt nie als bestanden.

**Toleranzen.** CAD-Körper (BREP, STEP): delta = 1e-5 mm (`KONTAKT_TOL_MM`, 10 nm, 100-fache OpenCascade-Toleranz), eps = 2e-5 mm, Fehlvolumen-Schwelle SACK_REL = 2e-3 der Prüffläche (Tangenten und Rechenrauschen zählen als Berührung, ein Streifen der Breite 2·sqrt(2·R·delta), bei R = 2 mm rund 6 µm), Mindestfläche 1e-14 mm². Importierte STL-Netze haben nur Netzgenauigkeit (float32-Koordinaten, Sewing mit 0,1 mm, Sehnenfehler): delta = eps = `SACK_NETZ_MM` = 2e-3 mm, Randflächen unter 4·delta² gelten als Netzrauschen, Boolesche Operationen mit Unschärfe 0,05·delta. Die bisherigen Maßregeln bleiben: Boden 0,0005 mm und Wand 0,0115 mm bleiben gültig, Ø 0,057 mm / 0,0567 mm Tiefe exportiert maßgetreu, Druckhinweise unter 0,4 mm sind nur Hinweise.

**Verworfene Ansätze** (jeweils an konkreten Geometrien geprüft; Referenz: unabhängige QA beta.5/beta.6):
| Ansatz | Ergebnis an konkreten Geometrien | Grund für die Verwerfung |
|---|---|---|
| Linie entlang der Bohrachse (beta.5) | Versetzte Tasche unter dem Lochrand (Platte 61 × 43 × 4, Tasche ab X 31,5) wird akzeptiert, obwohl der Boden offen ist | Prüft nur einen Punkt des Bodens |
| Entferntes Volumen R = F ∩ T mit Randflächen, feste Normalenschwelle cos 0,25, plus Abstandsprüfung jedes späteren Schritts (beta.6) | Senkung und Planschnitt nach dem Loch abgelehnt (Abstand null zum Werkzeug), Rampe mit cos 0,196 abgelehnt, Gegenbohrung von unten im selben Formobjekt nicht erkannt | Hängt von Reihenfolge und festem Winkel ab; unterscheidet Eintritt nicht von zweiter Öffnung; prüft nur das erste Werkzeug |
| Pauschale Ablehnung jeder späteren Berührung des Lochwerkzeugs | blockiert jede Senkung und jeden Planschnitt | zu streng, Reihenfolgeabhängigkeit |
| Void-Komponenten mit Deckel (Eintritt abdecken, Zusammenhang des Leerraums prüfen) | nicht umgesetzt | Ein Planschnitt entfernt die ganze Oberseite; ein Deckel müsste die frühere, unbekannte Oberfläche kennen |
| Sweep des Leerraums in Öffnungsrichtung („nach oben offen“) | nicht umgesetzt | Boolesche Sweeps beliebiger Leerräume sind unzuverlässig; die Decken-Klassifikation ist äquivalent und billiger |
| Punktraster mit `isInside` als Entscheidung | nur als unabhängiges Orakel der Tests | Stichproben können schmale Öffnungen verfehlen; zu langsam |

**Grenzen.**
- Öffnungen, die kleiner sind als die Schwellen (Tangenten, Streifen unter SACK_REL der Prüffläche, bei Netzen unter 4·delta²), gelten als Berührung. Eine Wand dünner als delta (10 nm, bei Netzen 2 µm) ist nicht von einer Öffnung unterscheidbar.
- Das Verfahren bewertet Geometrie, nicht Druckbarkeit.
- Ein Sackloch, das seitlich in eine nach oben offene Tasche mündet, deren Boden höher liegt als der Lochboden, gilt als Bearbeitung der Eintrittsseite (Ergebnis wie Stufe/Senkung). Reicht der Hohlraum bis auf Bodenhöhe, ist es ein Durchbruch.
- Ein Loch, das über die Kante des Bauteils ragt, ist ein Durchbruch (Boden unvollständig).
- Hohlräume, die nur über Netzrauschen entstehen (importierte STL mit unsauberer Fläche), können bei Netzkörpern zu „nicht prüfbar“ oder zu einer falschen Meldung führen. Bei STL-Teilen dauert die Prüfung im Mittel 1,3 s, höchstens 11 s je Sackloch.
- Unmarkierte Sacklöcher (Altprojekte, Programmierschnittstelle) werden nicht geprüft und nicht verändert.
- Ein Sackloch ohne Lochtiefe oder Z-Position ist nie eine Durchgangsbohrung, sondern eine Ablehnung (`_sack_unvollstaendig`).

**Testmatrix** (`tests/test_sackloch_matrix_native.py`, nativ in FreeCADCmd): 27 Fälle (17 gültig, 10 ungültig), je gerade, gedreht und ins negative Z verschoben, als STEP neu eingelesen und als STL-Netz (97 Bewertungen). Sollwert aus der Konstruktion, zusätzlich ein unabhängiges Punktraster-Orakel (Bodenraster und Spaltenfolge Material → Leerraum an der Lochwand mit `isInside`, ohne Boolesche Operationen). Konstruktion, Orakel und Prüfung stimmen in allen 97 Bewertungen überein. Dazu: Codex-Geometriematrix 36 von 36, die elf neuen UI-Sollwerttests von Codex, Projekttests mit den Codex-Fixtures, beiden Reihenfolgen von Senkung und Planschnitt (Volumen gleich auf 1e-6 mm³) und STL-Import durch den Worker (`tests/test_qa_sackloch_beta7.py`). Laufzeit des Gesamtexports: 15 Sacklöcher 2,55 s (beta.6: 3,27 s), ein Loch 1,30 s ohne messbaren Aufschlag (`docs/qa/beta7-nachweise/laufzeit-beta7.json`).

## 13. Anforderungsänderung 0.9.4-beta.8: Sackloch-Endkörperprüfung abgeschaltet

**Entscheidung des Nutzers.** Die automatische Sacklochprüfung des fertigen Körpers (Abschnitte 10 bis 12) wird vorerst nicht benötigt. Der Anwender entscheidet selbst, ob sich Bohrungen und Ausschnitte überschneiden; nachträgliche Durchbrüche sind zulässige Bearbeitungen. Abschnitt 12 beschreibt das Verfahren weiterhin als **erhaltenen, abgeschalteten Code** für eine optionale spätere Verwendung (Boden, Wandring, Decken; Toleranzen 10 nm für CAD-Körper, 2 µm für Netze). Die Grenzen des Verfahrens (Fehlvolumen-Schwelle von 0,2 % der Prüffläche, die den Befund B7-01 verursachte, Netzrauschen, „nicht prüfbar“) sind damit gegenstandslos, solange es abgeschaltet ist.

**Schalter.** Backend: `SACK_ENDPRUEFUNG_AKTIV` (Standard aus; einschaltbar mit der Umgebungsvariablen `CADSTUDIO_SACK_ENDPRUEFUNG=1`, die der FreeCAD-Worker erbt). Oberfläche: `SACKLOCH_VORABPRUEFUNG` in `lochkreis_panel.tsx` (Standard `false`).

**Was weiter gilt.** Maße (Mindestgrenze 0,05 mm, keine stille Rundung oder Größenänderung, Ø 0,057 mm / 0,0567 mm Tiefe exakt in STL, STEP, 3MF, FCStd), Pflichtfelder (kein markiertes Sackloch ohne Lochtiefe und Z-Position, nie Fallback auf Durchgangsbohrung), Bestandsprojekte, Abtragsprüfung („Ausschnitt berührt den Körper nicht“) und die allgemeine Exportvalidierung (gültiger einzelner Solid, geschlossenes Netz, FCStd in zweitem Lauf gültig, Volumenvergleich). Ein zu tiefes Sackloch ergibt bei Z-Position 0 eine Durchgangsbohrung; die Maße des Werkzeugs bleiben unverändert (Tiefe 4,7317 mm → `z_mm` 0, `h_mm` 5,7317 mm). Das Verhalten ist dokumentiert, nicht gewarnt.

**Testabsicherung.** Statt der Ablehnung prüfen die angepassten Tests Maßtreue und gültige Geometrie: exakt gerechnete Sollvolumen (unabhängig mit `Part`-Booleschen Operationen in `tests/test_sackloch_native.py`), Schranken aus den Werkzeugvolumina bei Überschneidungen, ein gültiger einzelner Solid.

## 14. Höhenbezug von Bohrungen (beta.9, B8-01)

**Regel.** Ein Sackloch beginnt an der Oberkante der **gewählten Form** (lokale Koordinate, `z_mm + Höhe`, `bohrungsOberkante` in `zeichnen.ts`): `z_mm = Oberkante − Tiefe` (nie negativ), `h_mm = Tiefe + 1`. `teil.hoehe_mm` ist nur die Voreinstellung für Formen ohne eigene Höhe und darf nie als Oberkante dienen. Tiefen über der Materialdicke ergeben eine durchgehende Bohrung (Anwender entscheidet, siehe Abschnitt 13); keine Kürzung, keine stille Änderung.

**Koordinatensysteme.** Lokal: Formkoordinaten `x`, `y`, `z_mm`, `h_mm` (Teil-Koordinatensystem, Z nach oben). Danach, nach dem Aufbau: globale Bauteilposition (`x_mm`, `y_mm`, `z_mm`), `drehung`, `dreh3d`. Flächen-Features arbeiten mit einer Ebene in Teilkoordinaten. Der Export legt den tiefsten Punkt auf Z = 0 (Druckbett). Eine Bohrung ist damit unabhängig von globaler Verschiebung, Drehung und Neigung, solange ihr lokaler Start stimmt.

**Geprüfte Werkzeuge.**

| Werkzeug | Höhenbezug | Ergebnis |
|---|---|---|
| Bohrungs-Panel, Sackloch (Start, Vorschau, Vorabprüfung) | `teil.hoehe_mm` | **Fehler B8-01, behoben** (`bohrungsOberkante`) |
| Bohrungs-Panel, Mittig-/Randabstand-Bedingung | erste Form statt gewählter | **Fehler, behoben** (Bedingung bindet an die gewählte Form) |
| Bohrungs-Panel, Durchgangsbohrung, Senkung, Schraube | keine Höhenangabe, Worker: Boden bis Oberkante + 1 | korrekt |
| Seitenbohrungen | `gesamthoehe(teil)` | korrekt |
| Lochkreis, Schnellform „Bohrung“ | keine Höhenangabe | korrekt |
| Flächenbohrung und -ausschnitt | Weltebene aus dem Treffer | korrekt |
| Skizzenformen mit `bezug_fid` | `formOberkante` des Bezugs | korrekt |

**Messverfahren der Tests.** Unabhängig von der Anwendung und ohne Koordinatenannahme: Zylinderfläche der Bohrung (Radius, Achse, axiale Ausdehnung = Tiefe), Abstand zur Oberseite (aus einer Markiernase bestimmt, damit „oben“ auch bei gedrehten Körpern eindeutig ist), Restboden aus Zylinder und aus dem Linienschnitt durch die Bohrachse, zusätzlich das Volumen (genügt allein nicht). Toleranz 1e-6 mm.


## 15. Bezüge, Kopplungen und Eingabetreue (beta.10)

**Bezugsauflösung.** `bohrungsBezug` (`zeichnen.ts`) bestimmt die Bezugsform einer Bohrung: die gewählte Form (jeder bohrbare Typ), bei gewähltem Loch dessen Bezugsform, sonst die erste aktive Materialform (sichtbar als „automatisch“ angezeigt). Eine andere Form wird nie still gewählt; nicht bohrbare Auswahl (Text) wird abgelehnt. Mittig-/Randabstand-Bedingungen unterstützen rechteck, kreis, ellipse, kegel, kugel (TS und Python übereinstimmend).

**Kopplung.** Gekoppelte Bohrungen speichern `bezug_fid` und `bezug_tiefe_mm`; `z_mm = Oberkante − Tiefe` mit `bereinigenFein` (keine 3-Stellen-Rundung der Tiefe). Verschieben in Z, das Z-Feld und Kopien erhalten die Kopplung; mitkopierte Bezugsformen werden neu verbunden (`kopienNeuVerbinden`). Keil: Oberkante an der Bohrstelle (`oberflaecheBei`).

**Flächentiefen.** Tiefe, Startwert und Höhe von Flächenskizzen werden mit `bereinigenFein` übernommen; 0 bedeutet durchgehend, jede positive Tiefe bleibt exakt.

**Bauraum.** Der Worker prüft den Bauraum des Druckprofils (`bauraum_mm` im Auftrag, Voreinstellung 256 mm) mit Toleranz 0,2 mm.

**Datenverlustschutz.** „Speichern“ in eine vorhandene fremde Datei verlangt Bestätigung (`existiert`, `ersetzen`); Kombinieren verwirft keine Features, sondern lehnt ab.

## 16. Zuordnung planarer Flächen zu einer Grundform (beta.13)

Die Erkennung vergleicht Normale und Lage der tessellierten Fläche mit planaren Seiten unterstützter Grundkörper. Die Ebenentoleranz von 0,001 mm und das Skalarproduktkriterium von 1 − 10⁻⁶ dienen nur diesem Vergleich. Eindeutigkeit und vollständige Abdeckung der gewählten Fläche sind erforderlich. Diese Toleranzen ändern weder gespeicherte Maße noch geometrische Mindestgrößen.

Die optionale Form-ID mit Achse und Vorzeichen identifiziert die Bezugsfläche. Die Kontur im Flächenkoordinatensystem und die Extrusionstiefe bleiben bei der starren Mitführung exakt erhalten. Historische und mehrdeutige Ebenen bleiben im Bauteilkoordinatensystem. Ein Hinweis vor dem Export fordert zur Kontrolle von Lage und Öffnung auf.
