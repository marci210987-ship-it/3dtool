import { useMemo, useState } from "react";
import { OptZahlfeld, Zahlfeld } from "./felder";
import {
  profileErkennen,
  skizzeLoesen,
  type SkizzeBedingung,
  type SkizzeDaten,
  type SkizzeElement,
} from "./skizze";
import { bereinigen, bereinigenFein, type Eigenteil, type Seite } from "./zeichnen";
import { formatMm } from "./masspruefung";

export function neueLeereSkizze(nummer = 1, flaeche: "oben" | Seite = "oben"): SkizzeDaten {
  return {
    id: crypto.randomUUID(),
    name: `Skizze ${nummer}`,
    flaeche,
    elemente: [],
    bedingungen: [],
    operation: "aufbauen",
    tiefe_mm: 10,
  };
}

export function SkizzePanel({
  teil,
  skizze,
  zeichenArt,
  onZeichenArt,
  onSkizzeAendern,
  onAnwenden,
  onAbbrechen,
}: {
  teil: Eigenteil;
  skizze: SkizzeDaten;
  zeichenArt: "wahl" | "linie" | "kreis" | "bogen" | "rechteck";
  onZeichenArt: (art: "wahl" | "linie" | "kreis" | "bogen" | "rechteck") => void;
  onSkizzeAendern: (neu: SkizzeDaten) => void;
  onAnwenden: (neu: SkizzeDaten) => void;
  onAbbrechen: () => void;
}) {
  const [auswahlId, setAuswahlId] = useState<string | null>(null);
  const [bezugId, setBezugId] = useState<string | null>(null);
  const [massWert, setMassWert] = useState("20");

  const geloest = useMemo(() => skizzeLoesen(skizze.elemente, skizze.bedingungen), [skizze.elemente, skizze.bedingungen]);
  const profil = useMemo(() => profileErkennen(geloest.elemente), [geloest.elemente]);
  const gespeicherte = teil.skizzen ?? [];

  const gewaehlt = geloest.elemente.find((e) => e.id === auswahlId) ?? null;
  const linien = geloest.elemente.filter((e): e is Extract<SkizzeElement, { typ: "linie" }> => e.typ === "linie");

  function setzeElementeUndLoesen(elemente: SkizzeElement[], bedingungen = skizze.bedingungen) {
    const res = skizzeLoesen(elemente, bedingungen);
    onSkizzeAendern({
      ...skizze,
      elemente: res.ok ? res.elemente : elemente,
      bedingungen,
    });
  }

  function elementHinzufuegen(typ: "linie" | "kreis" | "bogen" | "rechteck") {
    let neu: SkizzeElement;
    if (typ === "linie") {
      const letzte = linien.at(-1);
      const x1 = letzte ? letzte.x2 : 0;
      const y1 = letzte ? letzte.y2 : 0;
      neu = { id: crypto.randomUUID(), typ: "linie", x1, y1, x2: bereinigen(x1 + 20), y2: y1 };
    } else if (typ === "kreis") {
      neu = { id: crypto.randomUUID(), typ: "kreis", cx: 20, cy: 15, r: 5 };
    } else if (typ === "bogen") {
      neu = { id: crypto.randomUUID(), typ: "bogen", cx: 20, cy: 15, r: 10, startGrad: 0, endGrad: 90 };
    } else {
      neu = { id: crypto.randomUUID(), typ: "rechteck", x: 5, y: 5, b: 30, t: 20 };
    }
    setAuswahlId(neu.id);
    setzeElementeUndLoesen([...skizze.elemente, neu]);
  }

  function konturSchliessen() {
    if (linien.length < 2) return;
    const erste = linien[0];
    const letzte = linien[linien.length - 1];
    if (Math.hypot(letzte.x2 - erste.x1, letzte.y2 - erste.y1) <= 0.25) return;
    const schluss: SkizzeElement = {
      id: crypto.randomUUID(),
      typ: "linie",
      x1: letzte.x2,
      y1: letzte.y2,
      x2: erste.x1,
      y2: erste.y1,
    };
    setAuswahlId(schluss.id);
    setzeElementeUndLoesen([...skizze.elemente, schluss]);
  }

  function bedingungHinzu(b: SkizzeBedingung) {
    setzeElementeUndLoesen(skizze.elemente, [...skizze.bedingungen, b]);
  }

  const kannAnwenden = geloest.ok && profil.fehler.length === 0 && ((profil.aussen?.length ?? 0) > 0 || profil.kreiseAussen.length > 0);

  return (
    <div className="werkzeug-panel" data-testid="skizze-panel">
      <h3>Freie Skizze ({skizze.name})</h3>
      <div className="formular-kompakt">
        {gespeicherte.length > 0 && (
          <label>
            Gespeicherte Skizze laden
            <select
              data-testid="skizze-laden"
              value={gespeicherte.some((s) => s.id === skizze.id) ? skizze.id : ""}
              onChange={(e) => {
                const gef = gespeicherte.find((s) => s.id === e.target.value);
                if (gef) onSkizzeAendern(gef);
              }}
            >
              <option value="">Aktuelle neue Skizze</option>
              {gespeicherte.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.flaeche})</option>
              ))}
            </select>
          </label>
        )}
        <label>
          Skizzierebene / Fläche
          <select
            data-testid="skizze-flaeche"
            value={skizze.flaeche}
            onChange={(e) => onSkizzeAendern({ ...skizze, flaeche: e.target.value as "oben" | Seite })}
          >
            <option value="oben">Oberseite (2D-Ebene)</option>
            <option value="vorne">Seitenwand vorne</option>
            <option value="hinten">Seitenwand hinten</option>
            <option value="links">Seitenwand links</option>
            <option value="rechts">Seitenwand rechts</option>
          </select>
        </label>
      </div>

      <div className="knopfzeile" style={{ margin: "0.35rem 0" }}>
        <button type="button" className={zeichenArt === "linie" ? "aktiv" : undefined} data-testid="skizze-tool-linie" onClick={() => onZeichenArt(zeichenArt === "linie" ? "wahl" : "linie")}>
          Zeichnen: Linie
        </button>
        <button type="button" data-testid="skizze-add-linie" onClick={() => elementHinzufuegen("linie")}>+ Linie</button>
        <button type="button" data-testid="skizze-add-rechteck" onClick={() => elementHinzufuegen("rechteck")}>+ Rechteck</button>
        <button type="button" data-testid="skizze-add-kreis" onClick={() => elementHinzufuegen("kreis")}>+ Kreis</button>
        <button type="button" data-testid="skizze-add-bogen" onClick={() => elementHinzufuegen("bogen")}>+ Bogen</button>
        <button type="button" data-testid="skizze-kontur-schliessen" disabled={linien.length < 2} onClick={konturSchliessen}>
          Kontur schließen
        </button>
      </div>

      {geloest.elemente.length > 0 && (
        <ul className="formliste" data-testid="skizze-elemente-liste">
          {geloest.elemente.map((el, i) => (
            <li key={el.id} className={auswahlId === el.id ? "aktiv" : undefined}>
              <button type="button" onClick={() => setAuswahlId(el.id)}>
                {el.typ === "linie"
                  ? `Linie ${i + 1} (${formatMm(Math.hypot(el.x2 - el.x1, el.y2 - el.y1), 2)} mm)`
                  : el.typ === "kreis"
                    ? `Kreis ${i + 1} (Ø ${formatMm(el.r * 2, 2)} mm)`
                    : el.typ === "bogen"
                      ? `Bogen ${i + 1} (R ${el.r} mm)`
                      : `Rechteck ${i + 1} (${el.b}×${el.t} mm)`}
              </button>
              <button
                type="button"
                aria-label="Element löschen"
                onClick={() => {
                  const rest = skizze.elemente.filter((x) => x.id !== el.id);
                  const restBed = skizze.bedingungen.filter((b) => {
                    if ("ziel" in b && b.ziel === el.id) return false;
                    if ("bezug" in b && b.bezug === el.id) return false;
                    if ("a" in b && (b.a === el.id || b.b === el.id)) return false;
                    return true;
                  });
                  if (auswahlId === el.id) setAuswahlId(null);
                  setzeElementeUndLoesen(rest, restBed);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {gewaehlt && (
        <div className="prop-gruppe" data-testid="skizze-element-edit">
          <p className="prop-titel">Element &amp; Bemaßung</p>
          {gewaehlt.typ === "linie" && (
            <>
              <Zahlfeld label="X1" wert={gewaehlt.x1} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "linie" ? { ...e, x1: v } : e)))} />
              <Zahlfeld label="Y1" wert={gewaehlt.y1} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "linie" ? { ...e, y1: v } : e)))} />
              <Zahlfeld label="X2" wert={gewaehlt.x2} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "linie" ? { ...e, x2: v } : e)))} />
              <Zahlfeld label="Y2" wert={gewaehlt.y2} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "linie" ? { ...e, y2: v } : e)))} />
              <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                <button type="button" className="mini-knopf" data-testid="skizze-bed-horizontal" onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "horizontal", ziel: gewaehlt.id })}>
                  Horizontal
                </button>
                <button type="button" className="mini-knopf" data-testid="skizze-bed-vertikal" onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "vertikal", ziel: gewaehlt.id })}>
                  Vertikal
                </button>
              </div>
              <label>
                Maß / Winkel
                <input data-testid="skizze-mass-wert" inputMode="decimal" value={massWert} onChange={(e) => setMassWert(e.target.value)} />
              </label>
              <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid="skizze-bed-laenge"
                  onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "laenge", ziel: gewaehlt.id, wert: Number(massWert.replace(",", ".")) })}
                >
                  Länge setzen
                </button>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid="skizze-bed-winkel"
                  onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "winkel", ...(bezugId ? { bezug: bezugId } : {}), ziel: gewaehlt.id, wert: Number(massWert.replace(",", ".")) || 0 })}
                >
                  Winkel (°)
                </button>
              </div>
              {linien.length >= 2 && (
                <>
                  <label style={{ gridColumn: "1 / -1" }}>
                    Bezugslinie
                    <select data-testid="skizze-bezug" value={bezugId ?? ""} onChange={(e) => setBezugId(e.target.value || null)}>
                      <option value="">Bezug wählen …</option>
                      {linien.filter((l) => l.id !== gewaehlt.id).map((l, idx) => (
                        <option key={l.id} value={l.id}>Linie ({idx + 1})</option>
                      ))}
                    </select>
                  </label>
                  {bezugId && (
                    <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
                      <button type="button" className="mini-knopf" data-testid="skizze-bed-parallel" onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "parallel", bezug: bezugId, ziel: gewaehlt.id })}>Parallel</button>
                      <button type="button" className="mini-knopf" data-testid="skizze-bed-rechtwinklig" onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "rechtwinklig", bezug: bezugId, ziel: gewaehlt.id })}>Rechtwinklig</button>
                      <button type="button" className="mini-knopf" data-testid="skizze-bed-gleiche-laenge" onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "gleiche_laenge", bezug: bezugId, ziel: gewaehlt.id })}>Gleiche Länge</button>
                      <button type="button" className="mini-knopf" data-testid="skizze-bed-abstand" onClick={() => bedingungHinzu({ id: crypto.randomUUID(), art: "abstand", bezug: bezugId, ziel: gewaehlt.id, wert: Number(massWert.replace(",", ".")) })}>Abstand</button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {gewaehlt.typ === "kreis" && (
            <>
              <Zahlfeld label="Mitte X" wert={gewaehlt.cx} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "kreis" ? { ...e, cx: v } : e)))} />
              <Zahlfeld label="Mitte Y" wert={gewaehlt.cy} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "kreis" ? { ...e, cy: v } : e)))} />
              <Zahlfeld art="laenge" label="Durchmesser Ø (mm)" wert={bereinigenFein(gewaehlt.r * 2)} testid="skizze-kreis-d" onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "kreis" ? { ...e, r: bereinigenFein(v / 2) } : e)))} />
            </>
          )}
          {gewaehlt.typ === "rechteck" && (
            <>
              <Zahlfeld label="X" wert={gewaehlt.x} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "rechteck" ? { ...e, x: v } : e)))} />
              <Zahlfeld label="Y" wert={gewaehlt.y} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "rechteck" ? { ...e, y: v } : e)))} />
              <Zahlfeld art="laenge" label="Breite" wert={gewaehlt.b} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "rechteck" ? { ...e, b: v } : e)))} />
              <Zahlfeld art="laenge" label="Tiefe" wert={gewaehlt.t} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "rechteck" ? { ...e, t: v } : e)))} />
            </>
          )}
          {gewaehlt.typ === "bogen" && (
            <>
              <Zahlfeld art="laenge" label="Radius" wert={gewaehlt.r} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "bogen" ? { ...e, r: v } : e)))} />
              <OptZahlfeld label="Startwinkel (°)" wert={gewaehlt.startGrad} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "bogen" ? { ...e, startGrad: v ?? 0 } : e)))} />
              <OptZahlfeld label="Endwinkel (°)" wert={gewaehlt.endGrad} onChange={(v) => setzeElementeUndLoesen(skizze.elemente.map((e) => (e.id === gewaehlt.id && e.typ === "bogen" ? { ...e, endGrad: v ?? 90 } : e)))} />
            </>
          )}
        </div>
      )}

      {skizze.bedingungen.length > 0 && (
        <ul className="formliste" data-testid="skizze-bedingungen-liste">
          {skizze.bedingungen.map((b) => (
            <li key={b.id}>
              <span>{b.art}{"wert" in b ? `: ${b.wert}` : ""}</span>
              <button type="button" aria-label="Bedingung löschen" onClick={() => setzeElementeUndLoesen(skizze.elemente, skizze.bedingungen.filter((x) => x.id !== b.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="hinweis" data-testid="skizze-profil-status">
        {!geloest.ok ? (
          <span style={{ color: "#dc2626" }}>{geloest.fehler[0]}</span>
        ) : profil.fehler.length > 0 ? (
          <span style={{ color: "#dc2626" }}>{profil.fehler[0]}</span>
        ) : kannAnwenden ? (
          <span>
            Geschlossenes Profil erkannt
            {profil.kreiseInnen.length + profil.innen.length > 0 ? ` (inkl. ${profil.kreiseInnen.length + profil.innen.length} Innenkontur)` : ""}
          </span>
        ) : (
          <span>Elemente hinzufügen oder Linien zu einer geschlossenen Kontur verbinden.</span>
        )}
      </div>

      <div className="formular-kompakt" style={{ marginTop: "0.35rem" }}>
        <label>
          Extrusion / Aktion
          <select
            data-testid="skizze-op"
            value={skizze.operation}
            onChange={(e) => onSkizzeAendern({ ...skizze, operation: e.target.value as "aufbauen" | "abziehen" })}
          >
            <option value="aufbauen">Aufbauen / Extrudieren</option>
            <option value="abziehen">Ausschneiden / Tasche</option>
          </select>
        </label>
        <Zahlfeld art={skizze.operation === "aufbauen" ? "laenge" : "nichtnegativ"}
          label={skizze.operation === "aufbauen" ? "Extrusionshöhe (mm)" : "Schnitttiefe (mm, 0 = durch)"}
          wert={skizze.tiefe_mm}
          testid="skizze-tiefe"
          onChange={(v) => onSkizzeAendern({ ...skizze, tiefe_mm: v })}
        />
      </div>

      <div className="knopfzeile">
        <button
          type="button"
          className="primaer"
          data-testid="skizze-anwenden"
          disabled={!kannAnwenden}
          onClick={() => onAnwenden({ ...skizze, elemente: geloest.elemente })}
        >
          Profil extrudieren
        </button>
        <button type="button" data-testid="skizze-abbrechen" onClick={onAbbrechen}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}
