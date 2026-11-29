# 3D-Rotation (ab 0.7.0)

Im Zeichenblatt und in den Generator-Vorschauen unter **3D-Körper drehen**:

1. Ganze Teile oder Formkörper eines eigenen Teils auswählen. Mehrere Häkchen bilden eine gemeinsame Auswahl.
2. **Neue Drehung** oder einen vorhandenen Drehschritt **Bearbeiten** wählen.
3. X-, Y- und Z-Winkel in Grad eingeben (z. B. `-20,5` oder `12.25`) oder an den farbigen Ringen ziehen. Das Modell folgt sofort.
4. Als Drehpunkt die gemeinsame Mitte, den Koordinatenursprung oder eine Kante wählen. Kanten lassen sich im Modell anklicken oder anhand ihrer Endpunkte auswählen. Bei Kanten wird deren Mitte verwendet; die Drehachsen bleiben X/Y/Z. Für eine beliebig schräg verlaufende Kante sind entsprechend kombinierte Winkel nötig.
5. **Drehung bestätigen** übernimmt einen rückgängig machbaren Schritt. **Abbrechen** und Escape verwerfen die Vorschau. **Winkel zurücksetzen** setzt den aktuellen Entwurf auf null; **Alle 3D-Drehungen zurücksetzen** entfernt die Schritte der Auswahl. Auch das lässt sich rückgängig machen.

Winkel verwenden ein rechtshändiges Koordinatensystem, X → Y → Z (feste Achsen des jeweiligen Koordinatensystems). Formkörper werden im lokalen Teilkoordinatensystem bearbeitet. Ganze Teile einschließlich aller vorhandenen Features werden danach gedreht. Bei mehreren Teilen gilt ein gemeinsamer, gespeicherter Drehpunkt. Bestätigte Schritte sind in der Liste weiterhin bearbeitbar. Im Zeichenblatt gehören sie zum bestehenden Undo-/Redo-Verlauf; Generatoren haben einen eigenen Drehverlauf. Strg+Z und Strg+Umschalt+Z funktionieren im Rotationsbereich außerhalb der Eingabefelder. Der Verlauf selbst wird wie bisher nicht in Projektdateien gespeichert, die Drehschritte dagegen schon.

## Handyhalter mit 20° geneigter Rückenlehne

Die Zeichenvorlage **Handyhalter – Rückenlehne 20°** enthält eine Grundplatte 70×60×6 mm und eine Rückenlehne 70×6×90 mm. Die Lehne beginnt bei Z=4 mm und überlappt dadurch die Platte, sodass eine echte Vereinigung entsteht. Ihre untere Kante verläuft von `(0,45,4)` nach `(70,45,4)`; Drehpunkt `(35,45,4)`, X-Winkel `20°`. Unter **Formkörper dieses Teils** nur die zweite Form wählen, um diesen Drehschritt zu bearbeiten. Anschließend bestätigen und drucken/exportieren. Die fertige Geometrie ist ein einzelner gültiger Körper, ca. 70×60×90,624 mm. Die Vorlage ist geometrisch geprüft, nicht physisch gedruckt.

## Architektur und Dateiformat

Vorher gab es Rechteckwinkel in der 2D-Skizze, 90°-Lageplan-Drehungen und Kamerasteuerung, aber keine persistente freie Körperrotation und kein Körper-Gizmo.

- `rotationen3d` ist eine optionale geordnete Liste an eigenen Teilen und einzelnen Formen. Ein Schritt speichert Kennung, drei Gradwinkel, expliziten Drehpunkt und dessen Auswahlart; bei Kanten zusätzlich deren Endpunkte. `koerperrotationen` auf Projektebene speichert die Schritte erzeugter Körper, einschließlich separat wählbarer Deckel/Unterkörper.
- Eigene Teile verwenden auch bei Rotation in der Gesamtansicht ausschließlich ihre Teil-Drehschritte. Beim Laden werden zusätzliche globale Schritte eigener Teile in diese Liste übernommen; so bleiben Zeichenblatt, Duplizieren und Vorlagen konsistent.
- Fehlende Listen bedeuten Identität. Formatversion 1 bleibt erhalten. Speichern, Wiederherstellung und Duplizieren übernehmen die Daten.
- `sidecar/rotation3d.py` und `ui/src/rotation3d.ts` verwenden dieselben starren Matrizen. Eine Änderung an einem früheren Schritt wird für die Vorschau als `neue Gesamtmatrix × inverse alte Gesamtmatrix` angewendet.
- FreeCAD dreht die tatsächlichen BRep-Formen vor dem Vereinigen/Ausschneiden. Ganze Teile werden nach Bohrungen, Senkungen, Seitenlöchern und Kantenbearbeitung gedreht. STL und FCStd entstehen aus diesen Körpern. FCStd enthält die Rotationsdaten im Beschreibungsblatt; die parametrische Nachbearbeitung erfolgt über das CAD-Studio-Projekt.
- Während der Eingabe werden bereits geladene native Netze unmittelbar transformiert. Beim Bearbeiten von Formkörpern zeigt die Vorschau die einzelnen Material- und Schneidkörper (Schneidkörper transparent), damit verdeckte Teile auswählbar bleiben. Die endgültige boolesche Geometrie wird nach Bestätigung neu berechnet.
- Drehpunkte bleiben feste Modellkoordinaten; eine spätere Änderung der Skizzenmaße verschiebt einen gespeicherten Kantendrehpunkt nicht automatisch. Bei geänderter Kante den Drehpunkt erneut wählen.
- Der Lageplan verwendet konservative transformierte Hüllen eigener Teile; die endgültigen Maße und der Bauraum werden zusätzlich an der tatsächlichen Exportgeometrie geprüft. Wie bisher setzt der Export jeden fertigen Druckkörper auf Z=0. Die gemeinsame Lage mehrerer Teile wird während der Rotation in Modellkoordinaten gezeigt; separate STL-Dateien bleiben separate Druckteile.
- `TransformControls` ergänzt die vorhandene three.js-Ansicht. Eine lokale Freigabehilfe umgeht den `dispose()`-Fehler von three.js r169 und entfernt Listener sowie Helper-Ressourcen.
