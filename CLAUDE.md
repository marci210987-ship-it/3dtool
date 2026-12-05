@AGENTS.md

## Entwicklungsregeln (Kurzfassung, Details in AGENTS.md)
- Vor jeder Entwicklung den aktuellsten freigegebenen Entwicklungsstand prüfen (`git fetch --all`, Branches und Versionen vergleichen); die Basis steht in AGENTS.md unter „Aktuelle Basis“.
- Niemals ungeprüft `main` als Entwicklungsbasis verwenden (`main` ist 0.6.0 und veraltet).
- Vorhandene parallele Entwicklungen (andere Branches, Pull Requests, andere Agenten) berücksichtigen und gezielt übernehmen.
- Keine bestehenden Funktionen unbeabsichtigt entfernen; nach jeder Integration alle Tests ausführen.
- Erfolgreiche Entwicklungsstände immer auf GitHub sichern (Feature-Branch pushen). Kein Merge in `main`, kein Release ohne Freigabe.
- Versionsnummer, Branch und Commit bei jedem Build dokumentieren; Installer über GitHub Actions bauen und die Artefakte nennen.
- Keine ausschließlich lokal verfügbaren Entwicklungsstände als einzige Quelle behalten.

- **GitHub ist die verbindliche Entwicklungsgrundlage.** Neue Phasen gehen vom zuletzt freigegebenen oder ausdrücklich vereinbarten Integrationsstand aus, derzeit `integration/0.9.4-beta` (0.9.4-beta.12, Draft-PR #13). Phase 0.9.5 erst nach Freigabe durch den Nutzer; kein Merge in `main`, kein öffentliches Release.
- Unabhängige QA zu beta.10 bis beta.12 und Korrekturen auf dem QA-Branch: `docs/qa/0.9.4-beta.12-abschlusspruefung.md`.
- Maßeingaben: geometrische Mindestgrenze 0,05 mm (`MASS_MIN_MM`/`MIN_MASS_MM`), Druckempfehlung 0,4 mm nur als Hinweis. Ungültige Werte nie still durch Standardwerte ersetzen, gültige Werte nie klemmen oder runden (Radius = Durchmesser/2, `bereinigenFein`). Abziehende Operationen ohne Materialabtrag sind Fehler, nie überspringen; maßgeblich ist das Durchdringungsvolumen (`fc_worker._durchdringung`). Alle Grenzen, Toleranzen, Rundungsstellen und die Bestandsstrategie: `docs/qa/massaudit.md`. Zahlen nie mit `bereinigen` (3 Stellen) speichern, sondern `bereinigenFein`; Mindestmaße gelten für neue Eingaben, Bestandsprojekte bleiben gültig. Anzeige kleiner Maße mit `formatMm`, Exportprüfung relativ zur Netzgröße. Details in AGENTS.md.
