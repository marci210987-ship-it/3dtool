# Entwicklungsstatus – CAD Studio 1.3

**Aktiver Branch:** `feature/cad-studio-1.3-interaction`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Schwerpunkte (CAD Studio 1.3)
- **3D-Auswahl & Werkzeugmodi:** Saubere Trennung zwischen Auswahl/Verschieben/Drehen und dem expliziten Bohrungswerkzeug (`interaktionModus`), parametrische 3D-Form-Proxies und Auswahlhervorhebung (`auswahlGruppe`), `Escape`-Abbruch und Freiflächen-Deselektion.
- **Grafische 3D-Transformationen:** `THREE.TransformControls` (`X` Rot, `Y` Grün, `Z` Blau + Ebenengriffe, Rasterfang, Live-Positionsanzeige, `OrbitControls`-Sperre beim Ziehen), Z-Drehen (`R`) für unterstützte Formen sowie `Duplizieren` (`Strg+D`).
- **Ausrichten & Stapeln:** Direkte Ausrichtungsaktionen (`Mittig X/Y`, `Aufsetzen (Z)`, Kantenbündig, Nebeneinander mit Abstand) optional als dauerhafte parametrische Bedingung.
- **Objektbaum, Inspector & Feinschliff:** Typ-Icons, automatische Namen (`Quader 1`, `Quader 2`, `Bohrung (Kreis) 1`), Doppelklick-Umbenennen, Kontextmenü, größerer Ansichtenwürfel (`104px`), `15px`-Basisschrift, neutrale `Schnell einfügen`-Leiste und konsistente Auswahlfarben.
- **Qualitätssicherung:** `117` Vitest-Tests, `150/151` Python-/FreeCAD-Tests (`1` übersprungen), `tsc --noEmit && vite build` sowie `36/36` Playwright-E2E-Tests bestanden.
