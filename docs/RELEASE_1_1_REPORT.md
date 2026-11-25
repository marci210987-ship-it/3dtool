# Release-Bericht: CAD Studio 1.1

**Branch:** `feature/cad-studio-1.1-ux`  
**Datum:** 25. November 2026  
**Status:** Softwareseitig abgenommen (`AP1–AP10` umgesetzt, alle automatisierten Testsuiten bestanden)

---

## 1. Umgesetzte Funktionen (AP1–AP8)

- **AP1 – Individuelle Körperhöhe & Starthöhe:** Jeder per Schnell-Einfügen erstellte Grundkörper (`Platte/Quader`, `Zylinder`, `Rohr/Ring`, `Kugel`, `Kegel`, `Ellipse`) erhält seine eigene `h_mm`- und optionale `z_mm`-Starthöhe in [grundkoerper.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/grundkoerper.tsx).
- **AP2 – Visuelles Redesign & Themes:** Einheitliches Desktop-CAD-Designsystem (`15 px` Basis, klare Hierarchie, **Hell-, Dunkel- und System-Design** über `cadstudio_theme` in [styles.css](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/styles.css) und [App.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/App.tsx)), kompakte Status-Badges im Header ohne Platzverlust über der Workbench.
- **AP3 – Professionelle Workbench:** Gruppierte linke Werkzeugleiste und rechte Eigenschaftenleiste jeweils einklappbar (`links-klappen`, `rechts-klappen`) und per Maus verstellbar (`resizer-links`, `resizer-rechts`, Breiten gespeichert), verschiebbarer 2D/3D-Splitter (`resizer-split`), kein horizontales Scrollen in der Eigenschaftenleiste (`repeat(auto-fit, minmax(120px, 1fr))`), vollflächige 3D-Ansicht (`flex: 1`).
- **AP4 – Verbesserte 3D-Bedienung:** Flächen-Hover-Hervorhebung (`pointermove` Raycast), erweiterter Ansichtenwürfel (`Schräg`, `Oben`, `Vorne`, `Hinten`, `Links`, `Rechts`), schärfere Kantenlinien (`EdgesGeometry(..., 24)`) und 3D-Bohrvorschau in [ansicht3d.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/ansicht3d.tsx).
- **AP5 – Intuitivere Werkzeuge:** Gestrichelter Teilkreis + Live-Bohrungspositionen in 2D (`lochkreis-vorschau`), Erklär-SVG, Überlappungs-/Überstandswarnung (`lk-warnung`), nachträgliche Bearbeitung bestehender Lochkreise (`lochkreis_id`) und `Abbrechen`-Schaltflächen in [lochkreis_panel.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/lochkreis_panel.tsx).
- **AP6 – Feature- & Objektverwaltung:** Manuelles Umbenennen (`form-name`), Reihenfolge-Steuerung (`↑` / `↓`), Abhängigkeits-Badges (`🔗`) und synchronisierte Auswahl in [zeichenblatt.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/zeichenblatt.tsx).
- **AP7 & AP8 – Startseite & Exportdialog:** Startseite sauber in CAD-Editor, Zuletzt geöffnete Projekte und Spezialgeneratoren getrennt ([start_ansichten.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/start_ansichten.tsx)); moderner Exportdialog mit 3D-Vorschau, eingeklappten Technik-Details und prominenter **„In Bambu Studio öffnen“**-Schaltfläche (`bambu-oeffnen`).

---

## 2. Behobene Fehler & Ursachen

1. **Zweiter Quader übernahm Höhe `40 mm` nicht (AP1):**
   - *Ursache:* `ui/src/grundkoerper.tsx` setzte `h_mm` bei `platte`, `zylinder`, `ellipse` und `ring` nicht auf der Form selbst, sondern passte nur `teil.hoehe_mm` an, solange `formen.length === 1` war. Ab dem 2. Körper wurde deshalb immer `teil.hoehe_mm` (z. B. `5 mm`) verwendet.
   - *Fix:* `h_mm: hoehe` und optional `z_mm` werden jetzt immer direkt auf der erzeugten Form gesetzt.
2. **Horizontales Scrollen in der Eigenschaftenleiste (AP3):**
   - *Ursache:* `.formular-kompakt` nutzte ein starres `grid-template-columns: 1fr 1fr` ohne `min-width: 0` auf Eingabefeldern/Labels.
   - *Fix:* Responsives `repeat(auto-fit, minmax(120px, 1fr))`, `min-width: 0; max-width: 100%` auf allen Feldern und `overflow-x: hidden`.
3. **Weiße Inputs im Dark-Mode & gequetschte Feature-Namen in `.formliste` (AP2/AP6):**
   - *Ursache:* Spezifischere Regeln (`input, select { background: #fff; }` bzw. `.teileliste li button { width: 100%; }`) überschrieben das Dark-Theme bzw. die `↑`/`↓`/`×`-Knöpfe.
   - *Fix:* Umstellung auf Theme-Variablen (`var(--karte)`, `var(--tinte)`) und Eingrenzung auf `.teileliste > ul li button`.

---

## 3. Vorher-Nachher-Screenshots

- **CAD Studio 1.0 (Vorher):** [v1-workbench-split.png](screenshots/v1-workbench-split.png)
- **CAD Studio 1.1 Startseite:** [v1_1-startseite.png](screenshots/v1_1-startseite.png)
- **CAD Studio 1.1 Workbench (Hell):** [v1_1-workbench-hell.png](screenshots/v1_1-workbench-hell.png)
- **CAD Studio 1.1 Workbench (Dunkel):** [v1_1-workbench-dunkel.png](screenshots/v1_1-workbench-dunkel.png)

---

## 4. Automatisierte Testergebnisse (nach dem letzten Code-Edit)

| Testsuite | Befehl | Ergebnis |
| :--- | :--- | :--- |
| **Vitest (Unit & UI)** | `npm.cmd test` | **19 Testdateien, 116 Tests bestanden**, **0 Fehler** (`11.86 s`) |
| **TypeScript & Build** | `npm.cmd run build` (`tsc --noEmit && vite build`) | **Erfolgreich** (`1.43 s`) |
| **Python + FreeCAD 1.1.4** | `python.exe -m unittest discover -s tests -p "test_*.py" -v` | **150 bestanden**, 1 plattformbedingt übersprungen (`test_registry_auf_dieser_vm_nicht_ausgefuehrt`), **0 Fehler** (`184.2 s`) |
| **Playwright E2E** | `npx.cmd playwright test --timeout=90000` | **32 / 32 Tests bestanden**, **0 Fehler** (`1.9 m`) |

---

## 5. Bekannte Einschränkungen & Nicht ausgeführte Prüfungen

- **Nativer Tauri-Desktop-Build (`cargo` / MSVC):** Auf diesem Rechner nicht installiert → **nicht ausgeführt**.
- **Physischer Testdruck auf Bambu Lab P2S:** → **nicht ausgeführt**.
- Weitere Details in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

---

## 6. Startanleitung (Windows)

Doppelklick auf [CAD-Studio-Starten.bat](../CAD-Studio-Starten.bat) (Voraussetzung: FreeCAD 1.1.x, Python und Node.js; Details in [STARTANLEITUNG_WINDOWS.md](STARTANLEITUNG_WINDOWS.md)).
