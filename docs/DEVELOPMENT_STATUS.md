# Entwicklungsstatus – CAD Studio 1.4

**Aktiver Branch:** `feature/cad-studio-1.4-unified-workspace`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Schwerpunkte (CAD Studio 1.4)
- **Einheitliche 3D-Szene:** Alle sichtbaren Bauteile (`Eigenteil`) werden gleichzeitig mit ihrer globalen Lage (`x_mm`, `y_mm`, `z_mm`, `drehung`) in einer gemeinsamen 3D-Ansicht dargestellt (`Alle einpassen` & `Auswahl einpassen`, kein Kamera-Reset bei Auswahlwechsel).
- **Kontextabhängiges Duplizieren (`Strg+D` / Toolbar):** Form-Auswahl dupliziert nur die Form, Bauteil-Auswahl das vollständige Bauteil inkl. remappter `fid`/`bedingungen`, jeweils mit direkter Aktivierung von `TransformControls` (`verschieben`).
- **Mehrfachauswahl, Gruppieren & Boolesche Operationen:** `Strg+Klick` / `Umschalt+Klick`, `Alle`/`Keine`, Gruppen (`[G]`), `Vereinigen`, `Subtrahieren` und `Schnittmenge`.
- **Hierarchischer Objektbaum & Mehrteil-Export:** Einklappbare Bauteile mit Sichtbarkeits-Augen, Doppelklick-Umbenennen und Kontextmenü sowie `Exportumfang`-Auswahl inkl. kombinierter `projekt.3mf` (`gesamt_3mf`).
- **Viewport-CSS-Fix & Qualitätssicherung:** `tsc --noEmit && vite build`, `117/117` Vitest-Tests, `152/153` Python/FreeCAD-Tests (`1` übersprungen) und `40/40` Playwright-E2E-Tests (inkl. `1280×720`–`2560×1440` und `100 %`–`150 %` Zoom) bestanden.

---

# Entwicklungsstatus – CAD Studio 1.3

**Aktiver Branch:** `feature/cad-studio-1.3-interaction`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Schwerpunkte (CAD Studio 1.3)
- **3D-Auswahl & Werkzeugmodi:** Saubere Trennung zwischen Auswahl/Verschieben/Drehen und dem expliziten Bohrungswerkzeug (`interaktionModus`), parametrische 3D-Form-Proxies und Auswahlhervorhebung (`auswahlGruppe`), `Escape`-Abbruch und Freiflächen-Deselektion.
- **Grafische 3D-Transformationen:** `THREE.TransformControls` (`X` Rot, `Y` Grün, `Z` Blau + Ebenengriffe, Rasterfang, Live-Positionsanzeige, `OrbitControls`-Sperre beim Ziehen), Z-Drehen (`R`) für unterstützte Formen sowie `Duplizieren` (`Strg+D`).
- **Ausrichten & Stapeln:** Direkte Ausrichtungsaktionen (`Mittig X/Y`, `Aufsetzen (Z)`, Kantenbündig, Nebeneinander mit Abstand) optional als dauerhafte parametrische Bedingung.
- **Objektbaum, Inspector & Feinschliff:** Typ-Icons, automatische Namen (`Quader 1`, `Quader 2`, `Bohrung (Kreis) 1`), Doppelklick-Umbenennen, Kontextmenü, größerer Ansichtenwürfel (`104px`), `15px`-Basisschrift, neutrale `Schnell einfügen`-Leiste und konsistente Auswahlfarben.
- **Qualitätssicherung:** `117` Vitest-Tests, `150/151` Python-/FreeCAD-Tests (`1` übersprungen), `tsc --noEmit && vite build` sowie `36/36` Playwright-E2E-Tests bestanden.
