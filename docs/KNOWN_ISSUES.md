# Bekannte Einschränkungen & offene Punkte (CAD Studio 1.1)

**Stand:** 25. November 2026 (`feature/cad-studio-1.1-ux`)

1. **Rust / Tauri-Desktop-Build lokal nicht ausführbar:**
   - Auf diesem Entwicklungsrechner sind `cargo` (Rust) und die MSVC-Build-Tools nicht installiert (`nicht ausgeführt`). Die Anwendung wird über [CAD-Studio-Starten.bat](../CAD-Studio-Starten.bat) vollständig im Browser gegen den lokalen Python-Sidecar gestartet.
2. **Externe FreeCAD-1.1.x-Abhängigkeit:**
   - FreeCAD 1.1.x wird aufgrund der LGPL-Lizenz nicht mitgeliefert und muss separat installiert sein (`C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe` wird automatisch erkannt).
3. **Parametrischer Feature-Baum (Einzel-Unterdrückung & Multi-Sketch):**
   - Formen lassen sich umbenennen, editieren, umordnen (`↑`/`↓`) und mit dauerhaften Abhängigkeiten (`🔗`) verknüpfen; ein separates Unterdrücken einzelner Features im FreeCAD-Worker sowie mehrere unabhängige 3D-Skizzierebenen sind noch nicht implementiert.
4. **3D-Vorschau von Kantenabrundungen/Fasen vor Bestätigung:**
   - Fasen und Rundungen werden über die echte FreeCAD-B-Rep-Vorschau berechnet; eine rein clientseitige Live-Vorschau vor der FreeCAD-Berechnung existiert nicht, da der B-Rep-Kern die Kantenauflösung durchführt.
5. **Schriftarten & physische Drucktests:**
   - Textextrusion nutzt die robuste 5×7-Pixelschrift (`sidecar/pixelschrift.py`). Physische Druck- und Passungstests neuer 1.1-Konstruktionen auf dem Bambu Lab P2S stehen noch aus (`nicht ausgeführt`).
6. **3MF-Tesselierungstoleranz (späterer Optimierungspunkt, 0.9.4-beta.1):**
   - Das 3MF wird mit 0,08 mm Toleranz tesselliert (`shape.tessellate(0.08)` in `fc_worker.py`). Gekrümmte Details unter etwa 0,2 mm werden dort grob angenähert. STEP, FCStd und STL sind nicht betroffen. Der Exportalgorithmus wurde bewusst nicht geändert.
7. **Geometrische Mindestgröße 0,05 mm, Druckempfehlung 0,4 mm:**
   - Kleinere Details sind konstruierbar und exportierbar (`MIN_MASS_MM`), Maße unter dem Düsendurchmesser erzeugen nur einen Druckhinweis (`DRUCK_MIN_MM`). Ob solche Details gedruckt werden können, ist nicht geprüft.

8. **Sackloch-Prüfung (0.9.4-beta.7, seit beta.8 abgeschaltet):**
   - Die Prüfung bewertet den fertigen Körper (Boden, Wandring, Decken, `docs/qa/massaudit.md` Abschnitt 12). Öffnungen unterhalb der Toleranzen (CAD 10 nm, STL-Netz 2 µm) gelten als Berührung.
   - Bei STL-Teilen dauert die Prüfung im Mittel 1,3 s, höchstens rund 11 s je Sackloch.
   - Unmarkierte Sacklöcher aus Altprojekten werden nicht geprüft. Die lokale Starthöhe einer Form darf nicht negativ sein (Bauteilposition Z verwenden).
   - Verbesserungsvorschlag (P3): Im Fehlerzustand eines Pflichtfelds die Vorschau ausdrücklich als „letzte gültige Vorschau“ kennzeichnen.

9. **Sackloch-Endkörperprüfung abgeschaltet (0.9.4-beta.8, bewusste Anforderungsänderung):**
   - Durchbrüche und Überschneidungen von Sacklöchern mit Taschen, Bohrungen oder Gegenbohrungen sind zulässige Bearbeitungen und verhindern den Export nicht; es erscheint keine Warnung. Ein Sackloch, dessen Tiefe das Material übersteigt, wird zur Durchgangsbohrung (Maße unverändert).
   - Der Prüfcode ist erhalten (`CADSTUDIO_SACK_ENDPRUEFUNG=1`, siehe `docs/qa/massaudit.md` Abschnitt 13). Ein Sackloch ohne Lochtiefe oder Z-Position wird weiterhin abgelehnt.

10. **Höhenbezug der Bohrung (0.9.4-beta.9):**
   - Sacklöcher, die mit beta.1 bis beta.8 an einer lokal angehobenen oder abgesenkten Form gesetzt wurden, behalten ihre gespeicherten `z_mm`/`h_mm` (keine Migration, kein Projektformatwechsel). Für die richtige Geometrie Tiefe und Z im Eigenschaftenfeld korrigieren oder das Loch neu setzen: `z_mm = Oberkante der Form − Tiefe`.
   - Bei einem Keil gilt die vordere Oberkante (`z_mm + Höhe`) als Bohrungsstart.
   - Offener P2-Befund der QA beta.8: Das Außenmaß im Eigenschaftenfeld und in der Statusleiste zeigt für eine lokal angehobene Platte die Höhe bis zur Oberkante (61 × 43 × 6 mm), die Maßbeschriftung am Körper die Materialdicke (4 mm). Beide Angaben sind richtig (Gesamthöhe ab Teilnullpunkt gegen Dicke), können aber verwechselt werden. Nicht geändert (keine neuen Funktionen).

11. **Offene Punkte nach den Reviews von 0.9.4-beta.10 (nicht behoben, P1/P2):**
   - Flächenfeatures (Aufbau/Ausschnitt auf einer Fläche) speichern nur eine Ebene im Teilraum: Wird die Bezugsform danach verschoben, angehoben oder gedreht, folgt das Feature nicht (ein Ausschnitt kann dann einen eingeschlossenen Hohlraum ergeben, ein Aufbau frei schweben). Sie werden immer nach Formen, Seitenlöchern und Kantenbearbeitungen ausgewertet. Features lassen sich nicht bearbeiten, nur entfernen.
   - Flächenerkennung fasst fast koplanare Dreiecke (bis 2°, 0,08 mm) zu einer Ebene zusammen; Stufen unter etwa 0,1 mm verschmelzen.
   - Skalieren klemmt Text auf eine Mindestgröße und skaliert Fasen, Schrägen und Senkungen nicht mit.
   - „Ausrichten“ mit „dauerhaft“ setzt bei Kreis, Kegel, Kugel und Ellipse die Mitte statt der Außenkante.
   - Ein Auswahlklick leert den Wiederholen-Stapel; Tipp-Zusammenfassung (800 ms) gilt feldübergreifend.
   - Projekt- und Boxnotizen (`notiz`) gehen beim Öffnen und Speichern über die Oberfläche verloren.
   - Die Maßanzeige zeigt Gesamthöhe statt Dicke; Fase mit Bohrung kann Netz-Selbstüberschneidungen erzeugen; Gesamt-3MF kann ohne Hinweis fehlen, wenn die Erzeugung scheitert.
