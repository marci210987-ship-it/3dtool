# Entwicklungsstatus – CAD Studio 1.2

**Aktiver Branch:** `feature/cad-studio-1.2-ui`  
**Letzte Aktualisierung:** 25. November 2026

## Abgeschlossene Schwerpunkte (CAD Studio 1.2)
- **Layout- & Canvas-Kette:** Edge-to-edge Workbench (`100%` Breite, `100vh` Höhe), `ResizeObserver` in `ansicht3d.tsx`, 3D-Canvas beansprucht `>= 90%` der `.flaeche-3d`-Höhe.
- **Designsystem & Icons:** Einheitliche SVG-Icon-Bibliothek (`ui/src/icons.tsx`), horizontale Konstruktionsleiste, interaktiver grafischer 3D-Ansichtenwürfel (`ui/src/AnsichtenWuerfel.tsx`), kompakte Statusleiste (`workbench-statusleiste`), durchgängiger Dark Mode in beiden CAD-Arbeitsflächen (`#0d1219`).
- **Inspector-Reorganisation:** **Abmessungen** (`Breite`, `Tiefe`, `Höhe`) und **Position** (`X`, `Y`, `Z`) direkt oben, **Körperoperation** darunter, **Erweiterte Einstellungen** standardmäßig eingeklappt.
- **Startseite & Wiederherstellung:** Direkter **„Projekt öffnen“**-Knopf (`start-oeffnen`), kompaktes Wiederherstellungs-Modal (`rettung-modal`), leeres Projekt als ruhiger Normalzustand ohne rote Fehlermeldungen.
- **Qualitätssicherung:** `116` Vitest-Tests, `150/151` Python-/FreeCAD-Tests (`1` übersprungen), `tsc --noEmit && vite build` sowie `33/33` Playwright-Tests inklusive realer DOM-Layoutmessungen bestanden.
