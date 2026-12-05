# -*- coding: utf-8 -*-
"""Auftragserzeugung, FreeCAD-Sitzung und Projektdateien.

Erfolg gibt es nur, wenn jede Exportdatei existiert und die Mesh-Prüfung
sowie das erneute Laden der FCStd-Datei bestanden haben.
"""

from __future__ import annotations

import json
import math
import copy
import hashlib
from collections import OrderedDict
import os
import socket
import subprocess
import tempfile
import threading
import time
from pathlib import Path

from sidecar.detect_freecad import detect, freecad_command
from sidecar.layout import (
    Projekt,
    auftrag_bauen,
    plan_ansicht,
    projekt_laden,
    projekt_speichern,
)
from sidecar.montage import _masse_g, schreibe_stueckliste, schreibe_uebersicht
from sidecar.paths import HAUSRASTER_SRC, KEIN_FENSTER, ROOT, app_home
from sidecar.stlcheck import pruefe_stl



def _stueckliste_mass(wert: float) -> float:
    """Maß für die Stückliste: zwei Nachkommastellen, bei Maßen unter 1 mm so viele, dass drei gültige Ziffern bleiben."""
    betrag = abs(float(wert))
    stellen = 2 if betrag >= 1 or betrag == 0 else min(6, max(2, int(-math.floor(math.log10(betrag))) + 2))
    return round(float(wert), stellen)


def _settings_path() -> Path:
    return app_home() / "settings.json"


_DATEI_SPERRE = threading.Lock()


def _schreibe_json_atomar(pfad: Path, daten: object) -> None:
    pfad.parent.mkdir(parents=True, exist_ok=True)
    inhalt = json.dumps(daten, ensure_ascii=False, indent=2) + "\n"
    fd, tmp_name = tempfile.mkstemp(dir=pfad.parent, prefix=".tmp_", suffix=".json")
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(inhalt)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, pfad)
    except Exception:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def _settings_laden_ohne_sperre() -> dict:
    pfad = _settings_path()
    daten = {
        "freecad_pfad": "",
        "material": "PLA",
        "schubladenspiel_mm": 1.0,
        "verbinder_spiel_mm": 0.20,
        "wandstaerke_mm": 1.2,
        "boden_platte_mm": 0.8,
        "bauraum_mm": [256, 256, 256],
        "nutzhoehe_mm": 80,
    }
    if pfad.is_file():
        try:
            geladen = json.loads(pfad.read_text(encoding="utf-8"))
            if isinstance(geladen, dict):
                daten.update(geladen)
        except (json.JSONDecodeError, OSError):
            pass
    return daten


def settings_laden() -> dict:
    with _DATEI_SPERRE:
        return _settings_laden_ohne_sperre()


def settings_speichern(daten: dict) -> dict:
    with _DATEI_SPERRE:
        aktuell = _settings_laden_ohne_sperre()
        aktuell.update(daten or {})
        _schreibe_json_atomar(_settings_path(), aktuell)
        return aktuell


def _recent_path() -> Path:
    return app_home() / "recent.json"


def _recent_liste_ohne_sperre() -> list[dict]:
    pfad = _recent_path()
    if not pfad.is_file():
        return []
    try:
        daten = json.loads(pfad.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    vorhanden = []
    for eintrag in daten:
        if eintrag.get("pfad") and Path(eintrag["pfad"]).is_file():
            vorhanden.append(eintrag)
    return vorhanden


def recent_liste() -> list[dict]:
    with _DATEI_SPERRE:
        return _recent_liste_ohne_sperre()


def recent_merken(pfad: Path, name: str) -> list[dict]:
    eintrag = {"pfad": str(Path(pfad).resolve()), "name": name, "geaendert": time.strftime("%Y-%m-%dT%H:%M:%S")}
    with _DATEI_SPERRE:
        alt = [e for e in _recent_liste_ohne_sperre() if e.get("pfad") != eintrag["pfad"]]
        neu = [eintrag, *alt][:8]
        _schreibe_json_atomar(_recent_path(), neu)
        return neu


class FreeCADSession:
    def __init__(self, befehl: list[str]):
        self.befehl = befehl
        self.proc = None
        self.sock = None
        self.datei = None
        self.portfile = None
        self._log: list[bytes] = []
        self._reader_thread: threading.Thread | None = None

    def __enter__(self) -> "FreeCADSession":
        self.start()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.close()

    def _letztes_log(self, max_chars: int = 2000) -> str:
        if not self._log:
            return ""
        text = b"".join(self._log).decode("utf-8", errors="replace").strip()
        return text[-max_chars:] if len(text) > max_chars else text

    def start(self, timeout: float = 180.0):
        import tempfile

        handle = tempfile.NamedTemporaryFile("w", delete=False, prefix="cadstudio-port-", suffix=".txt")
        self.portfile = Path(handle.name)
        handle.close()
        env = os.environ.copy()
        env["QT_QPA_PLATFORM"] = "offscreen"
        env["LIBGL_ALWAYS_SOFTWARE"] = "1"
        env["PYTHONUNBUFFERED"] = "1"
        env["CADSTUDIO_SRC"] = str(HAUSRASTER_SRC)
        env["CADSTUDIO_ROOT"] = str(ROOT)
        env["CADSTUDIO_PORTFILE"] = str(self.portfile)
        worker = ROOT / "sidecar" / "fc_worker.py"
        bootstrap = (
            "import os, runpy\n"
            "runpy.run_path(os.environ['CADSTUDIO_WORKER'], run_name='__main__')\n"
        )
        env["CADSTUDIO_WORKER"] = str(worker)
        self.proc = subprocess.Popen(
            self.befehl,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            env=env,
            creationflags=KEIN_FENSTER,
        )
        self._log = []

        def _lesen():
            try:
                if not self.proc or not self.proc.stdout:
                    return
                for zeile in self.proc.stdout:
                    self._log.append(zeile)
                    if len(self._log) > 400:
                        del self._log[:-200]
            except (ValueError, OSError):
                return

        self._reader_thread = threading.Thread(target=_lesen, daemon=True)
        self._reader_thread.start()
        try:
            assert self.proc.stdin is not None
            self.proc.stdin.write(bootstrap.encode("utf-8"))
            self.proc.stdin.close()
            deadline = time.time() + timeout
            port = None
            while time.time() < deadline:
                if self.proc.poll() is not None:
                    rest = self._letztes_log(4000)
                    raise RuntimeError("FreeCADCmd wurde beendet, bevor der Worker bereit war.\n" + rest)
                if self.portfile.is_file():
                    text = self.portfile.read_text(encoding="utf-8").strip()
                    if text.isdigit():
                        port = int(text)
                        break
                time.sleep(0.2)
            if port is None:
                raise TimeoutError("FreeCADCmd hat nicht rechtzeitig geantwortet.")
            self.sock = socket.create_connection(("127.0.0.1", port), timeout=30)
            self.sock.settimeout(None)
            self.datei = self.sock.makefile("rwb")
            ping = self.request({"cmd": "ping"}, timeout=180)
            if not ping.get("ok"):
                raise RuntimeError(ping.get("fehler") or "FreeCAD-Ping fehlgeschlagen")
            return ping["result"]
        except Exception:
            self.close()
            raise

    def request(self, payload: dict, timeout: float = 1200.0) -> dict:
        if self.datei is None or self.sock is None:
            raise RuntimeError("Keine aktive FreeCAD-Sitzung.")
        try:
            self.sock.settimeout(timeout)
            self.datei.write(json.dumps(payload, ensure_ascii=False).encode("utf-8") + b"\n")
            self.datei.flush()
            zeile = self.datei.readline()
        except TimeoutError as exc:
            raise TimeoutError("FreeCAD-Worker hat innerhalb von %.0f s nicht geantwortet." % timeout) from exc
        except OSError as exc:
            log = self._letztes_log(1500)
            zusatz = ("\n" + log) if log else ""
            raise RuntimeError("Verbindung zum FreeCAD-Worker unterbrochen: %s%s" % (exc, zusatz)) from exc
        if not zeile:
            log = self._letztes_log(1500)
            zusatz = ("\n" + log) if log else ""
            raise RuntimeError("FreeCAD-Worker hat die Verbindung unerwartet geschlossen.%s" % zusatz)
        try:
            return json.loads(zeile.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise RuntimeError("Ungültige Antwort vom FreeCAD-Worker: %s" % exc) from exc

    def close(self):
        try:
            if self.datei and self.proc and self.proc.poll() is None:
                self.request({"cmd": "shutdown"}, timeout=5)
        except Exception:
            pass
        for handle in (self.datei, self.sock):
            if handle is not None:
                try:
                    handle.close()
                except Exception:
                    pass
        self.datei = None
        self.sock = None
        if self.proc:
            if self.proc.poll() is None:
                try:
                    self.proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    try:
                        self.proc.terminate()
                        self.proc.wait(timeout=5)
                    except (OSError, subprocess.TimeoutExpired):
                        try:
                            self.proc.kill()
                            self.proc.wait(timeout=5)
                        except (OSError, subprocess.TimeoutExpired):
                            pass
            if self._reader_thread and self._reader_thread.is_alive():
                self._reader_thread.join(timeout=1.0)
            for pipe in (self.proc.stdin, self.proc.stdout, self.proc.stderr):
                if pipe is not None:
                    try:
                        pipe.close()
                    except Exception:
                        pass
        self.proc = None
        self._reader_thread = None
        if self.portfile and self.portfile.exists():
            try:
                self.portfile.unlink()
            except OSError:
                pass
        self.portfile = None


def freecad_befehl(user_path: str | None = None) -> tuple[list[str] | None, dict]:
    info = detect(user_path=user_path or None, probe=True)
    if not info.get("gefunden"):
        return None, info
    return freecad_command(Path(info["pfad"])), info


def generiere(projekt: Projekt, out_dir: Path, freecad_pfad: str | None = None, status_file: Path | None = None, abbrechen: threading.Event | None = None) -> dict:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    auftrag = auftrag_bauen(projekt)
    if not auftrag["ok"]:
        ergebnis = {
            "ok": False,
            "fehler": auftrag["fehler"],
            "hinweis": "Es wurde nichts als erfolgreich exportiert.",
            "teile": [],
        }
        (out_dir / "manifest.json").write_text(json.dumps(ergebnis, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return ergebnis
    for teil in auftrag["teile"]:
        soll = teil.get("soll_mm")
        zu_gross = soll and any(float(mass) > float(grenze) + 1e-6 for mass, grenze in zip(soll, projekt.schublade.bauraum_mm))
        if teil.get("passt_in_bauraum") is False or zu_gross:
            ergebnis = {
                "ok": False,
                "fehler": ["%s passt nicht in den Bauraum des Druckers." % teil["name"]],
                "teile": [],
            }
            (out_dir / "manifest.json").write_text(json.dumps(ergebnis, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            return ergebnis

    befehl, info = freecad_befehl(freecad_pfad or settings_laden().get("freecad_pfad") or None)
    if not befehl:
        ergebnis = {
            "ok": False,
            "fehler": [info.get("hinweis") or "FreeCAD fehlt."],
            "freecad": info,
            "teile": [],
        }
        (out_dir / "manifest.json").write_text(json.dumps(ergebnis, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return ergebnis

    session = FreeCADSession(befehl)
    fertig = threading.Event()
    def bewachen():
        while not fertig.wait(0.1):
            if abbrechen is not None and abbrechen.is_set():
                if session.proc and session.proc.poll() is None:
                    try:
                        session.proc.kill()
                    except OSError:
                        pass  # Der Worker kann gerade von selbst beendet worden sein.
                    return
    if abbrechen is not None:
        threading.Thread(target=bewachen, daemon=True).start()
    try:
        if abbrechen is not None and abbrechen.is_set():
            raise RuntimeError("Export abgebrochen.")
        version = session.start()
        if not str(version.get("freecad", "")).startswith("1.1"):
            return {
                "ok": False,
                "fehler": ["FreeCAD %s ist nicht 1.1.x." % version.get("freecad")],
                "teile": [],
            }
        roh = session.request(
            {
                "cmd": "build_all",
                "teile": auftrag["teile"],
                "bauraum_mm": list(projekt.schublade.bauraum_mm),
                "out_dir": str(out_dir),
                "status_file": str(status_file) if status_file else "",
            },
            timeout=3600,
        )
    finally:
        fertig.set()
        session.close()

    if abbrechen is not None and abbrechen.is_set():
        raise RuntimeError("Export abgebrochen. Bereits geschriebene Dateien sind kein vollständiger Export.")
    if not roh.get("ok"):
        ergebnis = {"ok": False, "fehler": [roh.get("fehler") or "FreeCAD-Auftrag fehlgeschlagen"], "teile": [], "freecad": info}
        (out_dir / "manifest.json").write_text(json.dumps(ergebnis, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return ergebnis

    gebaut = roh["result"]
    soll_zmin = {
        teil["id"]: float((teil.get("global_lage") or {}).get("z_mm") or 0.0)
        for teil in auftrag["teile"]
        if teil["rolle"] == "eigen"
    }
    teile_ausgabe = []
    fehler = []
    allgemein_fehler = not gebaut.get("ok")
    for teil in gebaut.get("teile") or []:
        if abbrechen is not None and abbrechen.is_set():
            raise RuntimeError("Export abgebrochen.")
        if not teil.get("ok"):
            fehler.extend(teil.get("fehler") or ["%s fehlgeschlagen" % teil.get("id")])
            if teil.get("trace"):
                fehler.append(teil["trace"][-1500:])
        dateien_ok = []
        for datei in teil.get("dateien") or []:
            stl = datei.get("stl")
            pruefung = None
            if stl and Path(stl).is_file():
                pruefung = pruefe_stl(
                    stl,
                    soll_groesse=tuple(datei["soll_mm"]) if datei.get("soll_mm") else None,
                    soll_zmin=soll_zmin.get(teil["id"], 0.0),
                )
                datei["mesh_unabhaengig"] = {k: pruefung.get(k) for k in ("ok", "wasserdicht", "mannigfaltig", "bbox_mm", "volumen_mm3", "fehler", "dreiecke")}
                if any(mass > grenze + 0.01 for mass, grenze in zip(pruefung.get("bbox_mm") or [], projekt.schublade.bauraum_mm)):
                    datei["ok"] = False
                    fehler.append("%s passt nicht in den eingestellten Bauraum." % datei.get("id"))
                if not pruefung["ok"]:
                    fehler.append("%s: %s" % (datei.get("id"), pruefung.get("fehler") or "unabhängige Mesh-Prüfung fehlgeschlagen"))
                    datei["ok"] = False
            else:
                datei["ok"] = False
                fehler.append("%s: STL fehlt." % datei.get("id"))
            fcstd = datei.get("fcstd")
            if not fcstd or not Path(fcstd).is_file() or Path(fcstd).stat().st_size < 200:
                datei["ok"] = False
                fehler.append("%s: FCStd fehlt." % datei.get("id"))
            if not datei.get("fcstd_erneut_geladen", {}).get("ok"):
                datei["ok"] = False
            dateien_ok.append(datei)
        teil["dateien"] = dateien_ok
        teil["ok"] = bool(teil.get("ok")) and all(d.get("ok") for d in dateien_ok) and len(dateien_ok) > 0
        if not teil["ok"] and not teil.get("fehler"):
            fehler.append("%s hat die Exportprüfung nicht bestanden." % teil.get("id"))
        teile_ausgabe.append(teil)

    if allgemein_fehler:
        # Die konkrete Ursache (z. B. „Form 2: Der Ausschnitt berührt den Körper nicht“) steht zuerst
        fehler.append("Mindestens ein Körper wurde nicht gültig erzeugt.")
    ok = not fehler and all(t.get("ok") for t in teile_ausgabe)
    stueck = []
    for teil in teile_ausgabe:
        for datei in teil.get("dateien") or []:
            solid = datei.get("solid") or {}
            bbox = solid.get("bbox_mm") or [None, None, None]
            masse = _masse_g(float(solid.get("volume_mm3") or 0), projekt.schublade.material)
            stueck.append(
                {
                    "Teil": datei.get("id"),
                    "Bezeichnung": "%s (%s)" % (teil.get("name") or "", datei.get("name") or ""),
                    "Anzahl": teil.get("anzahl", 1) if datei.get("name") in ("Plattenverbinder", "Rastclip", "Grundplatte", "Box") or teil["rolle"] not in ("verbinder", "rastclip") else 1,
                    "Breite_mm": None if bbox[0] is None else _stueckliste_mass(bbox[0]),
                    "Tiefe_mm": None if bbox[1] is None else _stueckliste_mass(bbox[1]),
                    "Hoehe_mm": None if bbox[2] is None else _stueckliste_mass(bbox[2]),
                    "Material": projekt.schublade.material,
                    "Masse_geschaetzt_g": masse if masse is not None else "",
                    "Bauraum": "ja" if all((mass or 0) <= grenze for mass, grenze in zip(bbox, projekt.schublade.bauraum_mm)) else "nein",
                    "STL": datei.get("stl") or "",
                    "FCStd": datei.get("fcstd") or "",
                    "Pruefung": "bestanden" if datei.get("ok") else "fehlgeschlagen",
                }
            )
    # Verbinder und Rastclip: Anzahl aus dem Auftrag, nicht je Datei 1
    for zeile in stueck:
        for teil in teile_ausgabe:
            if zeile["Teil"] == teil["id"] or str(zeile["Teil"]).startswith(str(teil["id"]) + "_"):
                if teil["rolle"] in ("verbinder", "rastclip") and zeile["Teil"] == teil["id"]:
                    zeile["Anzahl"] = teil.get("anzahl", 1)
    hinweise = list(auftrag["ansicht"].get("hinweise") or [])
    if auftrag["ansicht"].get("randstreifen"):
        hinweise.append(auftrag["ansicht"].get("randstreifen_hinweis") or "")
    for teil in teile_ausgabe:
        hinweise.extend(h for h in (teil.get("hinweise") or []) if h not in hinweise)
    hinweise.append("Masse in Gramm ist eine Schätzung über das CAD-Volumen, kein gewogenes Teil.")
    if any(t.get("anzahl_ist_vorschlag") for t in teile_ausgabe):
        hinweise.append("Die Anzahl der Rastclips ist ein Vorschlag, keine gemessene Empfehlung.")

    schreibe_stueckliste(out_dir / "Stueckliste.json", out_dir / "Stueckliste.csv", stueck, hinweise)
    if projekt.nur_eigene or projekt.nur_ersatz or projekt.nur_kabel or projekt.nur_gehaeuse:
        uebersicht = {}
    else:
        boxen_zeichnung = _boxen_zeichnung(projekt, auftrag["ansicht"])
        uebersicht = schreibe_uebersicht(
            out_dir,
            projekt.name,
            {
                "innenbreite_mm": projekt.schublade.innenbreite_mm,
                "innentiefe_mm": projekt.schublade.innentiefe_mm,
                "nutzhoehe_mm": projekt.schublade.nutzhoehe_mm,
                "spiel_mm": projekt.schublade.spiel_mm,
            },
            auftrag["ansicht"],
            boxen_zeichnung,
            hinweise,
        )
    ergebnis = {
        "ok": ok,
        "fehler": fehler,
        "freecad": {"pfad": info.get("pfad"), "version": version.get("freecad"), "hausraster": version.get("hausraster")},
        "teile": teile_ausgabe,
        "gesamt_3mf": gebaut.get("gesamt_3mf") or "",
        "stueckliste": str(out_dir / "Stueckliste.json"),
        "montage": uebersicht,
        "hinweise": hinweise,
        "ansicht": {
            "einheiten_x": auftrag["ansicht"]["einheiten_x"],
            "einheiten_y": auftrag["ansicht"]["einheiten_y"],
            "platten": len(auftrag["ansicht"]["platten"]),
            "verbinder": auftrag["ansicht"]["verbinder_anzahl"],
        },
    }
    (out_dir / "manifest.json").write_text(json.dumps(ergebnis, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return ergebnis


def _boxen_zeichnung(projekt: Projekt, ansicht: dict) -> list[dict]:
    from sidecar.layout import footprint
    from hausraster_const import RASTER_MM, kasten_aussen

    zeilen = []
    for box in projekt.boxen:
        x, y, ex, ey = footprint(box)
        if box.art == "besteck":
            breite = ex * RASTER_MM
            tiefe = ey * RASTER_MM
            links = ansicht["ursprung_x_mm"] + x * RASTER_MM
            vorne = ansicht["ursprung_y_mm"] + y * RASTER_MM
        else:
            breite = kasten_aussen(ex, 0.0)
            tiefe = kasten_aussen(ey, 0.0)
            links = ansicht["ursprung_x_mm"] + x * RASTER_MM + 0.25
            vorne = ansicht["ursprung_y_mm"] + y * RASTER_MM + 0.25
        zeilen.append(
            {
                "id": box.id,
                "name": box.name,
                "links_mm": links,
                "vorne_mm": vorne,
                "breite_mm": breite,
                "tiefe_mm": tiefe,
            }
        )
    for item in ansicht.get("eigene_mm") or []:
        zeilen.append({**item, "art": "eigen"})
    return zeilen


def externe_dateipruefung(freecad_pfad: str | None, dateien: list[dict]) -> dict:
    """Zweiter FreeCAD-Prozess, der die gespeicherten Dateien nur lädt."""
    befehl, info = freecad_befehl(freecad_pfad)
    if not befehl:
        return {"ok": False, "fehler": info.get("hinweis"), "dateien": []}
    session = FreeCADSession(befehl)
    try:
        session.start()
        antwort = session.request({"cmd": "verify_files", "dateien": dateien}, timeout=1200)
    finally:
        session.close()
    if not antwort.get("ok"):
        return {"ok": False, "fehler": antwort.get("fehler"), "dateien": []}
    return antwort["result"]


def plane(projekt_dict: dict) -> dict:
    projekt = Projekt.from_dict(projekt_dict)
    return plan_ansicht(projekt)


def projekt_ziel(pfad: str, name: str) -> Path:
    """Leere und relative Pfade liegen im Benutzerordner, nicht im Programmordner."""
    ordner = (app_home() / "projekte").resolve()
    ordner.mkdir(parents=True, exist_ok=True)
    text = (pfad or "").strip()
    if not text:
        basis = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in (name or ""))
        basis = basis.strip("_") or "schublade"
        kandidat = ordner / ("%s.cadstudio.json" % basis)
        nr = 2
        while kandidat.exists():
            kandidat = ordner / ("%s_%d.cadstudio.json" % (basis, nr))
            nr += 1
        return kandidat
    ziel = Path(text)
    if not ziel.is_absolute():
        aufgeloest = (ordner / ziel).resolve()
        if not aufgeloest.is_relative_to(ordner):
            raise ValueError("Ungültiger relativer Projektpfad.")
        return aufgeloest
    return ziel


_PROJEKT_SPEICHERSPERRE = threading.Lock()
_PROJEKT_SPEICHERFOLGEN: dict[str, int] = {}


def speichere_und_merke(projekt_dict: dict, pfad: str, speicher_id: str = "", speicher_folge: int = 0, eigener_pfad: str | None = None, ersetzen: bool = False) -> dict:
    projekt = Projekt.from_dict(projekt_dict)
    with _PROJEKT_SPEICHERSPERRE:
        if speicher_id and speicher_folge <= _PROJEKT_SPEICHERFOLGEN.get(speicher_id, 0):
            return {"ok": False, "fehler": "Dieser Speicherstand wurde durch eine neuere Speicherung ersetzt."}
        erster_speicherstand = not (pfad or "").strip()
        if eigener_pfad is not None and not erster_speicherstand and not ersetzen:
            fremd = projekt_ziel(pfad, projekt.name)
            eigen = Path(eigener_pfad).resolve() if (eigener_pfad or "").strip() else None
            if fremd.exists() and (eigen is None or fremd.resolve() != eigen):
                return {"ok": False, "existiert": True, "pfad": str(fremd.resolve()),
                        "fehler": "Die Datei „%s“ existiert bereits und gehört nicht zu diesem Projekt." % fremd.name}
        while True:
            ziel = projekt_ziel(pfad, projekt.name)
            try:
                projekt_speichern(projekt, ziel, ueberschreiben=not erster_speicherstand)
                break
            except FileExistsError:
                if not erster_speicherstand:
                    raise
        if speicher_id:
            _PROJEKT_SPEICHERFOLGEN[speicher_id] = speicher_folge
        recent_merken(ziel, projekt.name)
        return {"ok": True, "pfad": str(ziel.resolve())}


def lade_und_merke(pfad: str) -> dict:
    ziel = Path(pfad)
    projekt = projekt_laden(ziel)
    recent_merken(ziel, projekt.name)
    return {"ok": True, "pfad": str(ziel.resolve()), "projekt": projekt.to_dict()}


# --- 3D-Vorschau: eine FreeCAD-Sitzung bleibt kurz offen, damit Änderungen schnell erscheinen ---

_VORSCHAU = {"sitzung": None, "pfad": None, "timer": None}
_VORSCHAU_SPERRE = threading.Lock()
_VORSCHAU_LEERLAUF_S = 300.0
_VORSCHAU_CACHE = OrderedDict()
_VORSCHAU_ANFRAGEN = {}
_VORSCHAU_ANFRAGEN_SPERRE = threading.Lock()


def _vorschau_schliessen() -> None:
    with _VORSCHAU_SPERRE:
        _vorschau_schliessen_ohne_sperre()


def _vorschau_schliessen_ohne_sperre() -> None:
    sitzung = _VORSCHAU.get("sitzung")
    _VORSCHAU["sitzung"] = None
    if _VORSCHAU.get("timer"):
        _VORSCHAU["timer"].cancel()
        _VORSCHAU["timer"] = None
    if sitzung is not None:
        try:
            sitzung.close()
        except Exception:
            pass


def vorschau_bauen(projekt_dict: dict, teil_ids: list[str] | None = None, freecad_pfad: str | None = None, modus: str | None = None, kanal: str = "", folge: int = 0) -> dict:
    """Dreiecksnetze der Teile für die 3D-Ansicht. Prüft zuerst wie der Export; ohne FreeCAD gibt es eine Meldung."""
    if kanal:
        with _VORSCHAU_ANFRAGEN_SPERRE:
            if len(_VORSCHAU_ANFRAGEN) > 128:
                _VORSCHAU_ANFRAGEN.clear()
            _VORSCHAU_ANFRAGEN[kanal] = max(folge, _VORSCHAU_ANFRAGEN.get(kanal, 0))
    projekt = Projekt.from_dict(projekt_dict)
    if teil_ids:
        # Nur gezeichnete Teile: ein Teil allein, ohne Schublade, Platten und Montageplan
        projekt.eigene = [e for e in projekt.eigene if e.id in set(teil_ids)]
        projekt.nur_eigene, projekt.nur_ersatz, projekt.nur_kabel, projekt.nur_gehaeuse = True, False, False, False
    if modus in ("ersatz", "kabel", "gehaeuse"):
        projekt.nur_eigene = False
        projekt.nur_ersatz = modus == "ersatz"
        projekt.nur_kabel = modus == "kabel"
        projekt.nur_gehaeuse = modus == "gehaeuse"
    auftrag = auftrag_bauen(projekt)
    if not auftrag.get("ok"):
        return {"ok": False, "fehler": auftrag.get("fehler") or ["Ungültige Eingabe."], "netze": [], "hinweise": []}
    teile = auftrag["teile"]
    if not teile:
        return {"ok": False, "fehler": ["Es gibt nichts zu zeigen."], "netze": [], "hinweise": []}
    freecad_pfad = freecad_pfad or settings_laden().get("freecad_pfad") or None

    def _vorschau_ueberholt(k: str, f: int) -> bool:
        if not k:
            return False
        with _VORSCHAU_ANFRAGEN_SPERRE:
            return f < _VORSCHAU_ANFRAGEN.get(k, 0)

    def _vorschau_timer_neu_setzen() -> None:
        if _VORSCHAU.get("timer"):
            _VORSCHAU["timer"].cancel()
        zeitgeber = threading.Timer(_VORSCHAU_LEERLAUF_S, _vorschau_schliessen)
        zeitgeber.daemon = True
        zeitgeber.start()
        _VORSCHAU["timer"] = zeitgeber

    with _VORSCHAU_SPERRE:
        if _vorschau_ueberholt(kanal, folge):
            return {"ok": False, "fehler": ["Durch eine neuere Vorschau ersetzt."], "netze": [], "hinweise": []}
        sitzung = _VORSCHAU.get("sitzung")
        if sitzung is not None and (sitzung.proc is None or sitzung.proc.poll() is not None or _VORSCHAU.get("pfad") != (freecad_pfad or "")):
            _vorschau_schliessen_ohne_sperre()
            sitzung = None
        if sitzung is None:
            befehl, info = freecad_befehl(freecad_pfad)
            if not befehl:
                return {"ok": False, "fehler": [info.get("hinweis") or "FreeCAD wurde nicht gefunden."], "netze": [], "hinweise": [], "ohne_freecad": True}
            sitzung = FreeCADSession(befehl)
            try:
                sitzung.start()
            except Exception as exc:
                sitzung.close()
                return {"ok": False, "fehler": ["FreeCAD-Vorschau konnte nicht gestartet werden: %s" % str(exc).splitlines()[0]], "netze": [], "hinweise": []}
            _VORSCHAU["sitzung"], _VORSCHAU["pfad"] = sitzung, freecad_pfad or ""
        try:
            netze, hinweise = [], []
            for teil in teile:
                if _vorschau_ueberholt(kanal, folge):
                    _vorschau_timer_neu_setzen()
                    return {"ok": False, "fehler": ["Durch eine neuere Vorschau ersetzt."], "netze": [], "hinweise": []}
                key = hashlib.sha256(json.dumps([freecad_pfad, teil], sort_keys=True).encode()).hexdigest()
                if key in _VORSCHAU_CACHE:
                    result = copy.deepcopy(_VORSCHAU_CACHE[key])
                    _VORSCHAU_CACHE.move_to_end(key)
                else:
                    antwort = sitzung.request({"cmd": "vorschau", "teile": [teil]}, timeout=300)
                    if not antwort.get("ok"):
                        _vorschau_timer_neu_setzen()
                        return {"ok": False, "fehler": [str(antwort.get("fehler") or "Geometriefehler.").splitlines()[0]], "netze": [], "hinweise": []}
                    result = antwort["result"]
                    _VORSCHAU_CACHE[key] = copy.deepcopy(result)
                    while len(_VORSCHAU_CACHE) > 24:
                        _VORSCHAU_CACHE.popitem(last=False)
                netze.extend(result["netze"])
                hinweise.extend(result.get("hinweise") or [])
            antwort = {"ok": True, "result": {"netze": netze, "hinweise": hinweise, "teile_gesamt": len(teile), "teile_gezeigt": len(teile)}}
        except Exception as exc:
            _vorschau_schliessen_ohne_sperre()
            return {"ok": False, "fehler": ["Vorschau abgebrochen: %s" % exc], "netze": [], "hinweise": []}
        _vorschau_timer_neu_setzen()
    if not antwort.get("ok"):
        text = str(antwort.get("fehler") or "Die Geometrie lässt sich nicht berechnen.")
        return {"ok": False, "fehler": [text.splitlines()[0]], "netze": [], "hinweise": []}
    return {"ok": True, "fehler": [], **antwort["result"]}


import atexit  # noqa: E402

atexit.register(_vorschau_schliessen)
