@AGENTS.md

## Entwicklungsregeln (Kurzfassung, Details in AGENTS.md)
- Vor jeder Entwicklung den aktuellsten freigegebenen Entwicklungsstand prüfen (`git fetch --all`, Branches und Versionen vergleichen); die Basis steht in AGENTS.md unter „Aktuelle Basis“.
- Niemals ungeprüft `main` als Entwicklungsbasis verwenden (`main` ist 0.6.0 und veraltet).
- Vorhandene parallele Entwicklungen (andere Branches, Pull Requests, andere Agenten) berücksichtigen und gezielt übernehmen.
- Keine bestehenden Funktionen unbeabsichtigt entfernen; nach jeder Integration alle Tests ausführen.
- Erfolgreiche Entwicklungsstände immer auf GitHub sichern (Feature-Branch pushen). Kein Merge in `main`, kein Release ohne Freigabe.
- Versionsnummer, Branch und Commit bei jedem Build dokumentieren; Installer über GitHub Actions bauen und die Artefakte nennen.
- Keine ausschließlich lokal verfügbaren Entwicklungsstände als einzige Quelle behalten.
