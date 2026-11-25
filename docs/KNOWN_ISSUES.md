# Bekannte Einschränkungen & offene Punkte (CAD Studio 1.1)

**Stand:** 25. November 2026 (`feature/cad-studio-1.1-ux`)

1. **Rust / Tauri-Desktop-Build lokal nicht ausführbar:**
   - Auf diesem Entwicklungsrechner sind `cargo` (Rust) und die MSVC-Build-Tools nicht installiert (`nicht ausgeführt`). Die Anwendung wird über [CAD-Studio-Starten.bat](../CAD-Studio-Starten.bat) vollständig im Browser gegen den lokalen Python-Sidecar gestartet.
2. **Externe FreeCAD-1.1.x-Abhängigkeit:**
   - FreeCAD 1.1.x wird aufgrund der LGPL-Lizenz nicht mitgeliefert und muss separat installiert sein (`C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe` wird automatisch erkannt).
3. **Parametrischer Feature-Baum (Einzel-Unterdrückung & Multi-Sketch):**
   - Formen lassen sich umbenennen, editieren, umordnen (`↑`/`↓`) und mit dauerhaften Abhängigkeiten (`🔗`) verknüpfen; ein separates Unterdrücken einzelner Features im FreeCAD-Worker sowie mehrere unabhängige 3D-Skizzierebenen sind noch nicht implementiert.
4. **3D-Vorschau von Kantenabrundungen/Fasen vor Bestätigung:**
   - Fasen und Rundungen werden über die echte FreeCAD-B-Rep-Vorschau berechnet; eine rein clientseitige Live-Vorschau vor der FreeCAD-Berechnung existiert nicht, da der B-Rep-Kern die Kantenauflösung durchführt.
5. **Schriftarten & physische Drucktests:**
   - Textextrusion nutzt die robuste 5×7-Pixelschrift (`sidecar/pixelschrift.py`). Physische Druck- und Passungstests neuer 1.1-Konstruktionen auf dem Bambu Lab P2S stehen noch aus (`nicht ausgeführt`).
