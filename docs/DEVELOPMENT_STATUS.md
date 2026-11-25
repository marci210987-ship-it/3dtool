# Entwicklungsstatus – STL-Import (`feat/cad-studio-stl-import`)

**Aktiver Branch:** `feat/cad-studio-stl-import`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Schwerpunkte (STL-Import)
- **ASCII- & Binär-STL-Import:** Separater Import unter *„Import & eigene Vorlagen“* (`ui/src/stl_import.ts` über `THREE.STLLoader`) mit Originalmaßen in mm, lokalem Ursprung `(0, 0, 0)` und Fehlerbehandlung.
- **3D-Darstellung, Transformation & Export:** Verwaltung als eigenständiges `Eigenteil` (`mesh_stl`), Verschieben/Drehen via `TransformControls` & Inspector, Achsen-Skalierung (`X/Y/Z`) sowie Export als druckbare `STL`, `3MF` und `FCStd` über FreeCAD `Mesh`.
- **Qualitätssicherung:** `tsc --noEmit && vite build`, `120/120` Vitest-Tests, `46/46` Playwright-E2E-Tests und `154/155` Python/FreeCAD-Tests (`1` übersprungen) bestanden.

---

# Entwicklungsstatus – CAD Studio 1.4.2

**Aktiver Branch:** `fix/cad-studio-1.4.2-multi-selection`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Schwerpunkte (CAD Studio 1.4.2)
- **Mehrfachauswahl & Bauteiltransformation:** Einheitliche Welt-zu-Teil-Deltaberechnung (`weltZuTeilDelta`) für Einzel-, Gruppen- und bauteilübergreifende Formauswahl (`fremdZiele`), sauberes Zurücksetzen bei Auswahlwechsel.
- **Sichtbarkeits-Sync:** Ausgeblendete einzelne Formen werden in der FreeCAD-3D-Vorschau ausgefiltert, während das Datenmodell unverändert bleibt.
- **Qualitätssicherung:** `tsc --noEmit && vite build`, `117/117` Vitest-Tests, `45/45` Playwright-E2E-Tests (Szenarien A–F inkl. echter Maus-Drags und Mesh/Auswahl/Gizmo-Sync) sowie `152/153` Python/FreeCAD-Tests (`1` übersprungen) bestanden.

---

# Entwicklungsstatus – CAD Studio 1.4.1

**Aktiver Branch:** `fix/cad-studio-1.4.1-stabilization`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Schwerpunkte (CAD Studio 1.4.1)
- **XYZ-TransformControls & Auswahl-Sync:** `transformAnker` exakt auf Welt-Mittelpunkt (`boxMitte`), sofortiger Reset von `auswahlGruppe.position` nach Drag, gimbal-lock-freie Quaternion-Drehwinkelmessung und lokale Koordinatenumrechnung bei gedrehten Bauteilen.
- **Layout-Stabilisierung & `Mehr ▾`-Menü:** Automatisches Toolbar-Überlaufmenü (`< 1360 px`), `clamp(...)`-Seitenleisten und Header-Schutz gegen abgeschnittene Elemente über `1280×720` bis `2560×1440` und `100 %`–`150 %` Zoom.
- **Verbindliche Regression & Qualitätssicherung:** `tsc --noEmit && vite build`, `117/117` Vitest-Tests, `42/42` Playwright-E2E-Tests (inkl. echter Maus-Drags auf `TransformControls` und Mesh/Auswahl/Gizmo-Sync-Prüfung) sowie `152/153` Python/FreeCAD-Tests (`1` übersprungen) bestanden.

---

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
