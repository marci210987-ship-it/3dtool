# Abschlussbericht Phase 2.1: CAD-Workbench-Überarbeitung & Bedienbarkeit

**Branch:** `feature/phase-2-1-cad-workbench`  
**Datum:** 25. November 2026  
**Basis:** `feature/phase-2-central-editor-and-kernel`

---

## 1. Ursache der festgestellten Fehler (Untersuchung)

1. **Massive Darstellungsänderung bei manueller Positionsänderung:**
   - **Ursache A (`ui/src/felder.tsx`):** `Zahlfeld` war direkt an `value={String(wert)}` gebunden. Beim Leeren eines Feldes oder Tippen eines Dezimaltrennzeichens (`12,` / `12.`) sprang der Wert sofort auf `0` bzw. schnitt das Trennzeichen ab.
   - **Ursache B (`ui/src/zeichenblatt.tsx`):** `ausdehnung` berechnete bei jedem Tastendruck die SVG-`viewBox` (`0 0 W H`) dynamisch neu. Jede Koordinatenänderung skalierte dadurch die gesamte Zeichenfläche neu und ließ das Bauteil springen.
   - **Lösung:** `Zahlfeld` und `OptZahlfeld` halten während der Eingabe einen stabilen lokalen Textentwurf. Die Zeichenfläche nutzt nun eine feste CAD-Kamera (`cam: { x0, y0, w, h }`) mit Mausrad-Zoom, Alt+Ziehen/mittlerer Maustaste zum Verschieben und einem expliziten **„⊡ Einpassen“**-Knopf.
2. **Doppelte Durchmesser-/Radius-Anzeige & lange Eigenschaftenleiste:**
   - Kreise und Bohrungen zeigen in der Eigenschaftenleiste jetzt nur noch **Durchmesser Ø (mm)** statt Radius und Durchmesser gleichzeitig.
   - Sekundäre Optionen (Starthöhe `z`, Formhöhe `h`, Schräge, Keil, Kanten, Schraubdom, Seitenloch, Drehprofil) sind standardmäßig in `<details>` eingeklappt.
3. **Fehlende Warnung bei überstehenden Bohrungen:**
   - `bohrungsWarnungen()` in `ui/src/zeichnen.ts` prüft jede Bohrung gegen alle Material-Grundformen (inkl. Kreisradien und gedrehter Rechtecke), hebt betroffene Bohrungen rot hervor und zeigt einen deutschen Warnhinweis.

---

## 2. Umgesetzte CAD-Workbench-Neugestaltung

- **Startseite (`ui/src/start_ansichten.tsx`):** Der universelle CAD-Editor steht als Hauptaktion (**„Neues Bauteil konstruieren“**) im Vordergrund; die Spezialgeneratoren bleiben darunter verfügbar.
- **Bildschirmfüllender Arbeitsbereich ohne Seiten-Scrollen (`ui/src/styles.css`, `ui/src/zeichenblatt.tsx`):**
  - `100vh` Flexbox-Layout ohne vertikales Scrollen der gesamten Seite.
  - **Dauerhaft sichtbare Toolbar:** Ansichts-Umschalter (**`2D`** | **`Geteilt (2D + 3D)`** | **`3D`**), `⊡ Einpassen`, `Rückgängig`, `Wiederholen`, `Als Loch`, `Einrasten`, `Maße`, `Raster`, `Vollbild`, `Exportieren →`.
  - **Linke Objekt- & Werkzeugleiste (eigener Scrollbereich):** Werkzeuge mit Symbolen und deutschen Namen (`⌖ Auswählen`, `▭ Platte / Rechteck`, `◯ Zylinder / Kreis`, `◎ Bohrung`, `◌ Lochkreis`, `⬭ Langloch`, `⬠ Vieleck`, `T Text`), Bauteilliste und Formenliste.
  - **Zentrale Konstruktionsfläche:** In der Standard-Ansicht **Geteilt (2D + 3D)** stehen 2D-Zeichenblatt und Live-3D-Vorschau nebeneinander.
  - **Rechte kontextabhängige Eigenschaftenleiste (eigener Scrollbereich):** Zeigt ausschließlich die Eigenschaften des gewählten Elements bzw. des aktiven Werkzeugs (`BohrungPanel`, `LochkreisPanel`).
- **Eigenständiges Bohrungs- und Lochkreis-Werkzeug (`ui/src/lochkreis_panel.tsx`):**
  - **Lochkreis:** Eingabe von Anzahl, Bohrungs-Ø, Teilkreis-Ø und Startwinkel; automatische Übernahme des Mittelpunkts der gewählten (oder ersten) Grundform.
  - **Bohrung:** Bei runden Grundkörpern Auswahl zwischen **Mittig** und **Abstand vom Außenrand + Winkel** statt missverständlicher Links/Unten-Angaben.

---

## 3. Prüfergebnisse (25.11.2026)

| Prüfung | Ergebnis | Details |
|---|---|---|
| **Praktisches Abnahmeszenario (`tests/e2e/phase2_1_abnahme.spec.ts`)** | **Bestanden (11,4 s / 12,0 s gesamt)** | Ausschließlich über die UI (1920×1080) gegen Sidecar + FreeCAD 1.1.4: Flansch `Ø 90 × 5 mm` → Mittelloch `Ø 14 mm` → 10er Lochkreis `Ø 12 mm` auf Teilkreis `Ø 65 mm`, **ohne Seiten-Scrollen**, **ohne Koordinatenrechnen**, keine Geometrie-Warnung, automatische 3D-Vorschau (`90 × 90 × 5 mm`), gültiger **STL- und 3MF-Export**. |
| **Vitest (`npm.cmd test`)** | **Bestanden** | **17 Testdateien, 112 Tests bestanden** (inkl. `ui/src/phase2_1.test.tsx`). |
| **TypeScript & Build (`npm.cmd run build`)** | **Bestanden** | `tsc --noEmit` und `vite build` ohne Fehler (`index`: `330,78 kB`, `three`: `498,22 kB`). |
| **Python + FreeCAD 1.1.4** | **Unverändert grün** | CAD-Kern / Sidecar in Phase 2.1 nicht verändert (Phase-2-Stand: 146 Tests). |
| **Rust / Tauri-Desktop-App** | **Nicht ausgeführt** | `cargo` auf diesem System nicht installiert; Praxistest über [CAD-Studio-Starten.bat](../CAD-Studio-Starten.bat) im Browser. |
