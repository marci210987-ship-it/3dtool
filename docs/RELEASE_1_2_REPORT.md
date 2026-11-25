# Release-Bericht: CAD Studio 1.2

**Branch:** `feature/cad-studio-1.2-ui`  
**Datum:** 25. November 2026  
**Status:** Visuell und per DOM-Layoutmessung abgenommen (`33/33` Playwright, `116/116` Vitest, `150/151` Python/FreeCAD)

---

## 1. Behobene Layout- & Designprobleme (Vorher → Nachher)

1. **3D-Canvas nur ~1/3 der Höhe / Leerfläche unterhalb:**
   - *Ursache:* `<details className="ansicht3d">` mit `minHeight: 380` und unterhalb gestapelten Text-/Tabellenblöcken sowie `Math.max(320, ...)` im `ResizeObserver`.
   - *Lösung:* Volle Flex-Höhenkette (`.cad-workbench` → `.workbench-koerper` → `.workbench-mitte-wrap` → `.workbench-mitte` → `.flaeche-3d` → `.ansicht3d` → `.buehne-wrap`), schwebende Overlay-Steuerung und interaktiver grafischer [AnsichtenWuerfel.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/AnsichtenWuerfel.tsx) direkt im 3D-Viewport. Gemessener Canvas-Anteil: **`>= 90 %`** von `.flaeche-3d`.
2. **Ungenutzter Platz rechts neben der Eigenschaftenleiste:**
   - *Ursache:* `.zeichnen` setzte `align-items: start;` auf der Flex-Spalte `.cad-workbench`, wodurch `.workbench-koerper` auf Content-Breite (`1454 px` bei `1920 px` Fenster) schrumpfte.
   - *Lösung:* `align-items: stretch; width: 100%;` in [styles.css](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/styles.css); rechte Seitenleiste schließt bündig am rechten Fensterrand ab (`>= 1904 px` bei `1920 px`).
3. **2D- und 3D-Arbeitsflächen im Dark Mode weiß:**
   - *Ursache:* Hardcodiertes `scene.background = "#eef0f3"` in [ansicht3d.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/ansicht3d.tsx) und `background: "#fff"` inline auf `<svg>` in [zeichenblatt.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/zeichenblatt.tsx).
   - *Lösung:* `MutationObserver` auf `data-theme` in Three.js (`#0d1219` + dunkles Grid) und CSS-Variablen (`--canvas-bg`, `--grid-minor`, `--grid-major`) im 2D-SVG.
4. **Leeres Projekt zeigte rote Fehlermeldung:**
   - *Lösung:* Leere Bauteile überspringen die FreeCAD-Vorschauabfrage und zeigen einen ruhigen Hinweis (`ansicht3d-leer`) ohne rote Fehlerbanner.
5. **Abmessungen/Position verstreut, Dauer-Banner & fehlendes „Projekt öffnen“:**
   - *Lösung:* Einheitliche SVG-Icons ([icons.tsx](file:///C:/Users/frohn/.gemini/antigravity/scratch/3dtool/ui/src/icons.tsx)), **Abmessungen** + **Position** oben im Inspector, Statusleiste am unteren Rand (`workbench-statusleiste`), Wiederherstellung als kompaktes Modal (`rettung-modal`), Startseite mit **„Projekt öffnen“** (`start-oeffnen`) ohne redundanten Einzel-Button „Neue Schublade“.

---

## 2. Vorher-Nachher-Screenshots

- **Vorher (1.1):** [v1_1-workbench-dunkel.png](screenshots/v1_1-workbench-dunkel.png)
- **Nachher (1.2 Startseite Dunkel):** [v1_2-startseite-dunkel.png](screenshots/v1_2-startseite-dunkel.png)
- **Nachher (1.2 3D-Ansicht Hell):** [v1_2-3d-hell.png](screenshots/v1_2-3d-hell.png)
- **Nachher (1.2 3D-Ansicht Dunkel):** [v1_2-3d-dunkel.png](screenshots/v1_2-3d-dunkel.png)
- **Nachher (1.2 Geteilte Ansicht Dunkel):** [v1_2-split-dunkel.png](screenshots/v1_2-split-dunkel.png)
- **Nachher (1.2 2D-Ansicht Dunkel):** [v1_2-2d-dunkel.png](screenshots/v1_2-2d-dunkel.png)
- **Nachher (1.2 Bohrungswerkzeug):** [v1_2-bohrung-hell.png](screenshots/v1_2-bohrung-hell.png)
- **Nachher (1.2 Exportdialog):** [v1_2-export-hell.png](screenshots/v1_2-export-hell.png)

---

## 3. Automatisierte Testergebnisse (nach dem letzten Code-Edit)

| Testsuite | Befehl | Ergebnis |
| :--- | :--- | :--- |
| **Vitest (Unit & UI)** | `npm.cmd test` | **19 Testdateien, 116 Tests bestanden**, **0 Fehler** (`12.17 s`) |
| **TypeScript & Build** | `npm.cmd run build` (`tsc --noEmit && vite build`) | **Erfolgreich** (`1.44 s`) |
| **Python + FreeCAD 1.1.4** | `python.exe -m unittest discover -s tests -p "test_*.py" -v` | **150 bestanden**, 1 plattformbedingt übersprungen (`test_registry_auf_dieser_vm_nicht_ausgefuehrt`), **0 Fehler** (`183.3 s`) |
| **Playwright E2E + DOM-Layout** | `npx.cmd playwright test --timeout=90000` | **33 / 33 Tests bestanden**, **0 Fehler** (`1.9 m`) |

---

## 4. Bekannte Einschränkungen & Nicht ausgeführte Prüfungen

- **Nativer Tauri-Desktop-Build (`cargo` / MSVC):** Auf diesem Rechner nicht installiert → **nicht ausgeführt**.
- **Physischer Testdruck auf Bambu Lab P2S:** → **nicht ausgeführt**.
- Weitere Details in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).
