import { useEffect, useMemo, useState } from "react";
import { Ansicht3D, type Netz } from "./ansicht3d";
import { type Eigenteil } from "./zeichnen";
import { formSchluessel, gemeinsameMitte, gradWert, koerperBox, rotationsDelta, rotationsErsetzen, type DrehVorschau, type Kante3D, type Rotation3D, type Vektor3 } from "./rotation3d";

type Ziel = "formen" | "teile";

/** Eine Transaktion: Ziehen und Tippen bleiben lokal, erst Bestätigen erzeugt einen Undo-Schritt. */
export function RotationEditor({ teile, aktiv, formAuswahl, onChange, freecadPfad, projekt, modus, titel, onGeometrie, onUndo, onRedo, kannUndo, kannRedo }: {
  projekt?: unknown; modus?: "ersatz" | "kabel" | "gehaeuse"; titel?: string; onGeometrie?: (netze: Netz[]) => void;
  onUndo?: () => void; onRedo?: () => void; kannUndo?: boolean; kannRedo?: boolean;
  teile: Eigenteil[]; aktiv: string; formAuswahl: number[]; onChange: (teile: Eigenteil[]) => void; freecadPfad?: string;
}) {
  const teil = teile.find((t) => t.id === aktiv)!;
  const [offen, setOffen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [ziel, setZiel] = useState<Ziel>("teile");
  const [ids, setIds] = useState<string[]>([aktiv]);
  const [formen, setFormen] = useState<number[]>([]);
  const [werte, setWerte] = useState<[string, string, string]>(["0", "0", "0"]);
  const [drehpunkt, setDrehpunkt] = useState<Rotation3D["drehpunkt"]>("mitte");
  const [punkt, setPunkt] = useState<Vektor3>([0, 0, 0]);
  const [kante, setKante] = useState<Kante3D | null>(null);
  const [id, setId] = useState<string>(() => crypto.randomUUID());
  const [bestehend, setBestehend] = useState(false);
  const [netze, setNetze] = useState<Netz[]>([]);
  const [meldung, setMeldung] = useState("");
  const projektdaten = JSON.stringify(teile);
  useEffect(() => { setEdit(false); }, [projektdaten]);
  useEffect(() => {
    if (!edit) return;
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setEdit(false); setMeldung("Drehung abgebrochen."); } };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [edit]);
  const ausgewaehlt = ziel === "teile" ? ids : formen.map((i) => formSchluessel(aktiv, i));
  const zahlen = werte.map(gradWert);
  const gueltig = zahlen.every((x) => x !== null) && ausgewaehlt.length > 0 && (drehpunkt !== "kante" || Boolean(kante));
  const winkel: Vektor3 = zahlen.map((x) => x ?? 0) as Vektor3;
  const geaendert = werte.some((v) => (gradWert(v) ?? 0) !== 0);
  const quellBoxen = useMemo(() => {
    const fromMeshes = netze.filter((n) => ausgewaehlt.includes(n.schluessel || n.teil)).map((n) => n.bbox_mm);
    if (fromMeshes.length) return fromMeshes;
    return ziel === "teile"
      ? teile.filter((t) => ids.includes(t.id)).map((t) => koerperBox(t)).filter((b): b is number[] => Boolean(b))
      : formen.map((i) => koerperBox(teil, [i])).filter((b): b is number[] => Boolean(b));
  }, [netze, ziel, ids.join(","), formen.join(","), projektdaten]);
  const mitte = gemeinsameMitte(quellBoxen);
  useEffect(() => {
    if (edit && drehpunkt === "mitte" && !bestehend && !geaendert) setPunkt(mitte);
  }, [mitte.join(","), edit, drehpunkt, bestehend, geaendert]);
  const r: Rotation3D = { id, winkel, punkt, drehpunkt, ...(kante ? { kante: { von: kante.von, bis: kante.bis } } : {}) };
  const deltas: DrehVorschau["deltas"] = {};
  if (edit && gueltig) {
    if (ziel === "teile") {
      for (const t of teile.filter((t) => ids.includes(t.id))) deltas[t.id] = rotationsDelta(t.rotationen3d || [], rotationsErsetzen(t.rotationen3d, r));
    } else {
      for (const i of formen) {
        const f = teil.formen[i];
        if (f) deltas[formSchluessel(aktiv, i)] = rotationsDelta(f.rotationen3d || [], rotationsErsetzen(f.rotationen3d, r));
      }
    }
  }
  const vorschau: DrehVorschau | undefined = edit ? {
    auswahl: ausgewaehlt, deltas, punkt, winkel, aktiv: true, gizmoAktiv: netze.length > 0 && gueltig, kanteWaehlen: drehpunkt === "kante" && !kante,
    onWinkel: (neu) => netze.length > 0 && setWerte(neu.map((n) => String(Math.round(n * 1e6) / 1e6)) as [string, string, string]),
    onKante: (k) => { setKante(k); setPunkt(k.mitte); },
  } : undefined;
  function aendern(fn: (liste: Rotation3D[]) => Rotation3D[]) {
    onChange(teile.map((t) => {
      if (ziel === "teile") return ids.includes(t.id) ? { ...t, rotationen3d: fn(t.rotationen3d || []) } : t;
      return t.id === aktiv ? { ...t, formen: t.formen.map((f, i) => formen.includes(i) ? { ...f, rotationen3d: fn(f.rotationen3d || []) } : f) } : t;
    }));
  }
  const schritte = ziel === "teile"
    ? teile.filter((t) => ids.includes(t.id)).flatMap((t) => t.rotationen3d || [])
    : formen.flatMap((i) => teil.formen[i]?.rotationen3d || []);
  const einmalig = [...new Map(schritte.map((r) => [r.id, r])).values()];
  return <div className="rotation-arbeitsbereich" tabIndex={0} onKeyDown={(e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || (e.target as HTMLElement).matches("input,textarea,select")) return;
    e.preventDefault(); setEdit(false); if (e.shiftKey) onRedo?.(); else onUndo?.();
  }}>
    <details className="rotation-panel" open={offen} data-testid="rotation-panel">
      <summary onClick={(e) => { e.preventDefault(); setOffen(!offen); if (offen) setEdit(false); }}>3D-Körper drehen</summary>
      <p className="leise">Formkörper drehen vor dem Vereinigen/Ausschneiden. Ganze Teile drehen mitsamt Bohrungen, Ausschnitten und Kanten. Bei Mehrfachauswahl gilt ein gemeinsamer Drehpunkt.</p>
      <label>Ziel der Rotation<select data-testid="rotation-ziel" value={ziel} disabled={edit} onChange={(e) => { setZiel(e.target.value as Ziel); setFormen(formAuswahl.length ? formAuswahl : [0]); setNetze([]); }}><option value="teile">Ganze Teile</option>{!projekt && <option value="formen">Formkörper dieses Teils</option>}</select></label>
      <fieldset disabled={edit}><legend>Auswahl</legend>
        {ziel === "teile" ? teile.map((t) => <label className="check" key={t.id}><input type="checkbox" checked={ids.includes(t.id)} onChange={(e) => { setIds((alt) => e.target.checked ? [...alt, t.id] : alt.filter((x) => x !== t.id)); setNetze([]); }} />{t.name}</label>)
          : teil.formen.map((f, i) => <label className="check" key={i}><input type="checkbox" data-testid={`rotation-form-${i}`} checked={formen.includes(i)} onChange={(e) => { setFormen((alt) => e.target.checked ? [...alt, i] : alt.filter((x) => x !== i)); setNetze([]); }} />{i + 1}: {f.typ}{f.loch ? " (Bohrung/Ausschnitt)" : ""}</label>)}
      </fieldset>
      {onUndo && <div className="knopfzeile"><button type="button" disabled={!kannUndo} onClick={onUndo} data-testid="koerper-rotation-undo">Drehung rückgängig</button><button type="button" disabled={!kannRedo} onClick={onRedo} data-testid="koerper-rotation-redo">Drehung wiederholen</button></div>}
      {!edit && <div className="knopfzeile">
        <button type="button" disabled={!ausgewaehlt.length} data-testid="rotation-start" onClick={() => { setId(crypto.randomUUID()); setBestehend(false); setWerte(["0", "0", "0"]); setDrehpunkt("mitte"); setPunkt(mitte); setKante(null); setNetze([]); setEdit(true); setMeldung(""); }}>Neue Drehung</button>
        <button type="button" disabled={!einmalig.length} onClick={() => { aendern(() => []); setMeldung("3D-Drehungen zurückgesetzt. Rückgängig stellt sie wieder her."); }} data-testid="rotation-alle-zuruecksetzen">Alle 3D-Drehungen zurücksetzen</button>
      </div>}
      {edit && <>
        <div className="formular">{(["X", "Y", "Z"] as const).map((achse, i) => <label key={achse}>Winkel {achse} (°)<input data-testid={`rotation-${achse.toLowerCase()}`} inputMode="decimal" disabled={!netze.length} value={werte[i]} onChange={(e) => setWerte((alt) => alt.map((v, j) => j === i ? e.target.value : v) as [string, string, string])} /></label>)}</div>
        <label>Drehpunkt<select data-testid="rotation-drehpunkt" value={drehpunkt} onChange={(e) => {
          const art = e.target.value as Rotation3D["drehpunkt"]; setDrehpunkt(art); setKante(null);
          setPunkt(art === "ursprung" ? [0, 0, 0] : mitte);
        }}><option value="mitte">Körpermittelpunkt / gemeinsame Mitte</option><option value="kante">Ausgewählte Kante (Kantenmitte)</option><option value="ursprung">Koordinatenursprung</option></select></label>
        <p data-testid="rotation-punkt">Drehpunkt: {punkt.map((x) => Math.round(x * 1000) / 1000).join(" / ")} mm</p>
        {drehpunkt === "kante" && <label>Kante wählen<select data-testid="rotation-kante" value={kante ? `${kante.koerper || ""}:${kante.id}` : ""} onChange={(e) => {
          const k = netze.filter((n) => ausgewaehlt.includes(n.schluessel || n.teil)).flatMap((n) => (n.kanten || []).map((k) => ({ ...k, koerper: n.schluessel || n.teil }))).find((k) => `${k.koerper}:${k.id}` === e.target.value);
          if (k) { setKante(k); setPunkt(k.mitte); }
        }}><option value="">Kante im Modell anklicken oder hier wählen …</option>{netze.filter((n) => ausgewaehlt.includes(n.schluessel || n.teil)).flatMap((n) => (n.kanten || []).map((k) => <option key={`${n.schluessel || n.teil}-${k.id}`} value={`${n.schluessel || n.teil}:${k.id}`}>Kante {k.id + 1}: {k.von.join(" / ")} → {k.bis.join(" / ")}</option>))}</select></label>}
        {zahlen.some((x) => x === null) && <p role="alert">Bitte gültige Winkel eingeben, zum Beispiel −20,5 oder 12.25.</p>}
        <div className="knopfzeile">
          <button type="button" className="primaer" data-testid="rotation-bestaetigen" disabled={!gueltig || !netze.length} onClick={() => { aendern((alt) => rotationsErsetzen(alt, r)); setEdit(false); setMeldung("Drehung übernommen. Die Geometrie wird in FreeCAD neu berechnet."); }}>Drehung bestätigen</button>
          <button type="button" data-testid="rotation-abbrechen" onClick={() => { setEdit(false); setMeldung("Drehung abgebrochen."); }}>Abbrechen</button>
          <button type="button" data-testid="rotation-null" onClick={() => setWerte(["0", "0", "0"])}>Winkel zurücksetzen</button>
          {bestehend && <button type="button" onClick={() => { aendern((alt) => alt.filter((x) => x.id !== id)); setEdit(false); }}>Drehschritt entfernen</button>}
        </div>
        <p className="leise">Rechtshändig, Reihenfolge X → Y → Z. Formkörper im lokalen Teilkoordinatensystem. Die Extrusionsmaße bleiben bearbeitbar. Der Export verschiebt die fertige Geometrie anschließend auf Z=0.</p>
      </>}
      {!edit && einmalig.length > 0 && <ul>{einmalig.map((r, i) => <li key={r.id}>Drehung {i + 1}: {r.winkel.join(" / ")}° <button type="button" data-testid={`rotation-bearbeiten-${i}`} onClick={() => {
        setId(r.id); setBestehend(true); setWerte(r.winkel.map(String) as [string, string, string]); setPunkt(r.punkt); setDrehpunkt(r.drehpunkt); setKante(r.kante ? { id: -1, von: r.kante.von, bis: r.kante.bis, mitte: r.punkt, punkte: [r.kante.von, r.kante.bis] } : null); setNetze([]); setEdit(true);
      }}>Bearbeiten</button></li>)}</ul>}
      {meldung && <p role="status">{meldung}</p>}
    </details>
    <Ansicht3D projekt={projekt || { eigene: edit && ziel === "teile" ? teile : [teil] }} modus={modus} teilIds={projekt ? undefined : edit && ziel === "teile" ? teile.map((t) => t.id) : [teil.id]} freecadPfad={freecadPfad} titel={edit ? "3D-Rotationsvorschau" : titel || "3D-Ansicht dieses Teils"} drehung={vorschau} einzelformen={edit && ziel === "formen"} onNetze={(neu) => { setNetze(neu); onGeometrie?.(neu); }} />
  </div>;
}
