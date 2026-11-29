# Testbericht 3D-Rotation 0.7.0

Datum: 29. November 2026. Linux-Entwicklungsumgebung, Node 24, Python 3.12, unverändertes offizielles FreeCAD 1.1.4 AppImage (SHA256 vor Verwendung geprüft), Chromium/Playwright. Keine simulierte FreeCAD-Version. Das System-FreeCAD 1.0 wird nicht für die Geometrieabnahme verwendet.

## Lokal

- `npm test`: **113 Tests bestanden**, 16 Dateien.
- `npm run build`: **bestanden**, einschließlich TypeScript. Bestehender Vite-Hinweis auf die Größe des Hauptbundles.
- Vollständiger Python-Lauf (alle 17 Testmodule, `FREECADCMD` auf 1.1.4): **149 Tests bestanden**, keine übersprungen, 148,222 Sekunden.
- `FREECADCMD=… npx playwright test`: **alle 29 Bedienungstests bestanden**, keine übersprungen, 2,5 Minuten.

Die neuen Tests prüfen X/Y/Z, kombinierte und negative Dezimalwinkel, feste Drehpunkte, gemeinsamen Mehrfachauswahl-Drehpunkt und Matrixreihenfolge. Dazu kommen Projekt-Roundtrip, alte Dateien, tief kopierte Duplikate, bearbeitete frühere Schritte und der three.js-r169-Cleanup.

Die native Abnahme baut und exportiert tatsächliche FreeCAD-Körper: Rotationen um alle Achsen, gedrehte Ausschnittwerkzeuge, Bohrungen/Senkungen/Seitenlöcher am gedrehten Teil, Mehrfachauswahl, generierte Ersatzteile und den 20°-Handyhalter. Exportierte STL werden unabhängig auf geschlossene, mannigfaltige Netze geprüft; FCStd werden erneut und zusätzlich in einem unabhängigen Prozess geladen. Der Handyhalter wird als ein gültiger vereinigter Solid geprüft, einschließlich Volumen und erwarteter Höhe.

Die neuen Browserfälle prüfen Bestätigen/Abbrechen, signierte Dezimaleingaben, Bearbeiten, Zurücksetzen, Undo/Redo, Kantenwahl, Mehrfachauswahl, Duplizieren, Speichern/Laden, tatsächlichen STL-Export und Ziehen des Gizmos mit der Maus. Beim Gizmo-Test werden auch ungefangene JavaScript-Fehler überwacht.

## Behobene Befunde

- three.js r169 ruft bei `TransformControls.dispose()` eine nicht mehr vorhandene `traverse()`-Methode auf. Die Freigabe des Helpers und der Listener ist explizit implementiert und getestet.
- Der vorhandene FreeCAD-Erkennungstest hing von zufälligen Installationen im PATH ab. Er isoliert jetzt seine Testinstallation; produktive Erkennung und Versionsprüfung bleiben erhalten.
- FreeCAD-Prozessausgabe wird nach dem Beenden geschlossen, damit keine offenen Pipe-Handles zurückbleiben.

## Windows und praktische Grenzen

Der Windows-Workflow erstellt Setup und MSI mit Version **0.7.0**, installiert das Setup und prüft App-Start, lokalen Dienst und mitgeliefertes Python. Das Ergebnis des tatsächlichen Windows-Laufs wird nach Abschluss ergänzt. Ein Hardware-Test auf Marcels PC und physische Drucktests sind nicht ausgeführt. FreeCAD 1.1.x ist separat nötig; der Installer ist nicht code-signiert und SmartScreen kann warnen.

Bedienung, Transformationsreihenfolge und Grenzen der Einzelkörpervorschau: [ROTATION.md](ROTATION.md).
