# Bekannte Einschränkungen & offene Punkte (CAD Studio 1.0)

**Stand:** 25. November 2026 (`feature/cad-studio-1.0`)

1. **Rust / Tauri-Desktop-Build lokal nicht ausführbar:**
   - Auf diesem Entwicklungsrechner sind `cargo` (Rust) und die MSVC-Build-Tools nicht installiert (`nicht ausgeführt`). Die Anwendung wird über [CAD-Studio-Starten.bat](../CAD-Studio-Starten.bat) vollständig im Browser gegen den lokalen Python-Sidecar gestartet.
2. **Externe FreeCAD-1.1.x-Abhängigkeit:**
   - FreeCAD 1.1.x wird aufgrund der LGPL-Lizenz nicht mitgeliefert und muss separat installiert sein (`C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe` wird automatisch erkannt).
3. **Schriftarten bei Textextrusion:**
   - Verwendet aktuell eine robuste 5×7-Pixelschrift (`sidecar/pixelschrift.py`) statt beliebiger System-TTF/OTF-Schriften.
4. **Kabelmanagement-Überhänge & physische Drucktests:**
   - Kabelkanal, 90°-Ecke und Auslass haben konstruktionsbedingt eine Stufe zwischen Buchse und Kanalboden; physische Druck- und Passungstests auf dem Bambu Lab P2S stehen noch aus (`nicht ausgeführt`).
