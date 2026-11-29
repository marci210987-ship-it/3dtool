# Testbericht 3D-Rotation 0.7.0

Datum: 29. November 2026. Linux-Entwicklungsumgebung, Node 24, Python 3.12, unverändertes offizielles FreeCAD 1.1.4 AppImage (SHA256 vor Verwendung geprüft), Chromium/Playwright. Keine simulierte FreeCAD-Version. Das System-FreeCAD 1.0 wird nicht für die Geometrieabnahme verwendet.

## Lokal

- `npm test`: **113 Tests bestanden**, 16 Dateien.
- `npm run build`: **bestanden**, einschließlich TypeScript. Bestehender Vite-Hinweis auf die Größe des Hauptbundles.
- Vollständiger Python-Lauf (alle 17 Testmodule, `FREECADCMD` auf 1.1.4): **149 Tests bestanden**, keine übersprungen, 148,222 Sekunden.
- `FREECADCMD=… npx playwright test`: **alle 30 Bedienungstests bestanden**, keine übersprungen, 2,6 Minuten.

Die neuen Tests prüfen X/Y/Z, kombinierte und negative Dezimalwinkel, feste Drehpunkte, gemeinsamen Mehrfachauswahl-Drehpunkt und Matrixreihenfolge. Dazu kommen Projekt-Roundtrip, alte Dateien, tief kopierte Duplikate, bearbeitete frühere Schritte und der three.js-r169-Cleanup.

Die native Abnahme baut und exportiert tatsächliche FreeCAD-Körper: Rotationen um alle Achsen, gedrehte Ausschnittwerkzeuge, Bohrungen/Senkungen/Seitenlöcher am gedrehten Teil, Mehrfachauswahl, generierte Ersatzteile und den 20°-Handyhalter. Exportierte STL werden unabhängig auf geschlossene, mannigfaltige Netze geprüft; FCStd werden erneut und zusätzlich in einem unabhängigen Prozess geladen. Der Handyhalter wird als ein gültiger vereinigter Solid geprüft, einschließlich Volumen und erwarteter Höhe.

Ein zusätzlicher Fall dreht ein eigenes Teil in der Gesamtansicht und prüft anschließend Bearbeiten und Duplizieren im Zeichenblatt.

Die neuen Browserfälle prüfen Bestätigen/Abbrechen, signierte Dezimaleingaben, Bearbeiten, Zurücksetzen, Undo/Redo, Kantenwahl, Mehrfachauswahl, Duplizieren, Speichern/Laden, tatsächlichen STL-Export und Ziehen des Gizmos mit der Maus. Beim Gizmo-Test werden auch ungefangene JavaScript-Fehler überwacht.

## Behobene Befunde

- three.js r169 ruft bei `TransformControls.dispose()` eine nicht mehr vorhandene `traverse()`-Methode auf. Die Freigabe des Helpers und der Listener ist explizit implementiert und getestet.
- Der vorhandene FreeCAD-Erkennungstest hing von zufälligen Installationen im PATH ab. Er isoliert jetzt seine Testinstallation; produktive Erkennung und Versionsprüfung bleiben erhalten.
- FreeCAD-Prozessausgabe wird nach dem Beenden geschlossen, damit keine offenen Pipe-Handles zurückbleiben.
- Der Lade-Bedienungstest wählt das gespeicherte Projekt über den eindeutigen Dateinamen. Ein vorheriger Windows-Lauf scheiterte hier an einer mehrdeutigen Testauswahl in der asynchron geladenen Liste zuletzt geöffneter Projekte.
- Eigene Teile verwenden in Gesamtansicht und Zeichenblatt dieselbe Rotationsquelle. Wechsel, Vorlagen und Duplikate behalten dadurch die tatsächliche Orientierung.

## Windows und praktische Grenzen

Der Windows-Workflow erstellt Setup und MSI mit Version **0.7.0**, installiert das Setup und prüft App-Start, lokalen Dienst und mitgeliefertes Python. Der Installer-Job des [Windows-Laufs](https://github.com/marci210987-ship-it/3dtool/actions/runs/46273004147) ist erfolgreich abgeschlossen: Setup und MSI erstellt, Setup still installiert, App gestartet, `/health` erfolgreich und Dienstprozess mit dem mitgelieferten Python bestätigt. Getesteter Programmstand: `80a26f26cee74e77b9595f962872f64c62d70a1f`. Die Artefakt-ZIPs wurden heruntergeladen und ihre SHA256 mit den GitHub-Artefakt-Digests abgeglichen. Auch der vollständige Testjob dieses Laufs ist erfolgreich: **113 Frontend-Tests und Build**, **149 Python-Tests in 183,357 Sekunden (148 bestanden, 1 plattformbedingt übersprungen)** sowie **alle 30 Browsertests in 3,2 Minuten**. Übersprungen wird ausschließlich `test_registry_auf_dieser_vm_nicht_ausgefuehrt`, der das Verhalten auf Nicht-Windows-Systemen prüft. Ein Hardware-Test auf Marcels PC und physische Drucktests sind nicht ausgeführt. FreeCAD 1.1.x ist separat nötig; der Installer ist nicht code-signiert und SmartScreen kann warnen.

Bedienung, Transformationsreihenfolge und Grenzen der Einzelkörpervorschau: [ROTATION.md](ROTATION.md).


Installer-Dateien aus diesem Lauf (Artefakte bis 13.12.2026):

| Datei | SHA256 |
|---|---|
| [Setup 0.7.0](https://github.com/marci210987-ship-it/3dtool/actions/runs/46273004147/artifacts/15315031808) – `CAD Studio_0.7.0_x64-setup.exe` | `b46906e6e2b69cd4c8d46490ac64cba497f6525d949d8e1b1a35a1f17c1ce606` |
| [MSI 0.7.0](https://github.com/marci210987-ship-it/3dtool/actions/runs/46273004147/artifacts/15314702605) – `CAD Studio_0.7.0_x64_en-US.msi` | `0a55316fe30d5a4f07aec1d2dc552190a34041fb5d658b3722e11c59d71118ec` |

Zusätzlicher Beispiel-Export aus `examples/handyhalter_20grad.cadstudio.json`: BRep-Volumen 62.564,397328 mm³, ein gültiger Solid, BRep-Maße 70×60×90,624456731 mm; unabhängige STL-Prüfung geschlossen und mannigfaltig (32 Dreiecke), FCStd erneut gültig geladen. Die erzeugten Exportdateien sind gemäß Repository-Regel nicht eingecheckt.
