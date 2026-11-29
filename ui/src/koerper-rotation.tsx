import { useMemo, useState } from "react";
import type { Netz } from "./ansicht3d";
import { neuesTeil } from "./zeichnen";
import { RotationEditor } from "./rotation-editor";
import type { Rotation3D } from "./rotation3d";

export type KoerperDrehungen = Record<string, Rotation3D[]>;
export function KoerperRotation({ projekt, modus, titel, freecadPfad, rotationen, onChange, onUndo, onRedo, kannUndo, kannRedo }: {
  projekt: unknown; modus?: "ersatz" | "kabel" | "gehaeuse"; titel: string; freecadPfad?: string;
  rotationen: KoerperDrehungen; onChange: (neu: KoerperDrehungen) => void;
  onUndo: () => void; onRedo: () => void; kannUndo: boolean; kannRedo: boolean;
}) {
  const [geometrie, setGeometrie] = useState<Array<{ id: string; name: string }>>([]);
  const teile = useMemo(() => (geometrie.length ? geometrie : [{ id: "wartet", name: "Körper werden geladen …" }]).map((g) => ({ ...neuesTeil([]), id: g.id, name: g.name, rotationen3d: rotationen[g.id] || [] })), [geometrie, rotationen]);
  function netze(neu: Netz[]) {
    const liste = [...new Map(neu.map((n) => [n.schluessel || n.teil, { id: n.schluessel || n.teil, name: n.name }])).values()];
    if (liste.length) setGeometrie((alt) => JSON.stringify(alt) === JSON.stringify(liste) ? alt : liste);
  }
  return <RotationEditor key={teile[0].id} teile={teile} aktiv={teile[0].id} formAuswahl={[]} projekt={projekt} modus={modus} titel={titel} freecadPfad={freecadPfad} onGeometrie={netze}
    onChange={(neu) => onChange({ ...rotationen, ...Object.fromEntries(neu.map((t) => [t.id, t.rotationen3d || []])) })}
    onUndo={onUndo} onRedo={onRedo} kannUndo={kannUndo} kannRedo={kannRedo} />;
}
