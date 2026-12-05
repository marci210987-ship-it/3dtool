import { drehungZ, koerperMitte, matrixMal, matrixVek, transformation, type Matrix } from "./drehung";
import { add, punktVonUv, skalar, sub, type FlaechenFeature, type PlanareFlaeche, type V3 } from "./flaeche";
import { formHoehen, formMitte, type Eigenteil, type Form } from "./zeichnen";

type FlaechenSeite = { achse: 0 | 1 | 2; vorzeichen: 1 | -1 };
export type FlaechenFormbezug = FlaechenSeite & { fid: string };

type Bezugsform = Extract<Form, { typ: "rechteck" | "kreis" | "kegel" | "ellipse" }>;

function istBezugsform(form: Form): form is Bezugsform {
  if (form.schraege_mm) return false;
  return (form.typ === "rechteck" && !form.keil_mm) ||
    form.typ === "kreis" || form.typ === "kegel" || form.typ === "ellipse";
}

function rahmen(form: Bezugsform, hoehe: number) {
  const { z, h } = formHoehen(form, hoehe);
  const [x, y] = formMitte(form);
  const mitte: V3 = [x, y, z + h / 2];
  const winkel = "winkel" in form ? form.winkel ?? 0 : 0;
  const { R, t } = transformation(form.dreh3d, koerperMitte(form, hoehe));
  const lage = matrixMal(R, drehungZ(winkel));
  const ursprung = add(matrixVek(R, mitte), t);
  const halbmasse: V3 = form.typ === "rechteck" ? [form.b / 2, form.t / 2, h / 2] : [0, 0, h / 2];
  return { lage, ursprung, halbmasse };
}

function inLokal(lage: Matrix, v: V3): V3 {
  return [
    skalar([lage[0][0], lage[1][0], lage[2][0]], v),
    skalar([lage[0][1], lage[1][1], lage[2][1]], v),
    skalar([lage[0][2], lage[1][2], lage[2][2]], v),
  ];
}

function flaechenMitte({ lage, ursprung, halbmasse }: ReturnType<typeof rahmen>, seite: FlaechenSeite): V3 {
  const offset: V3 = [0, 0, 0];
  offset[seite.achse] = halbmasse[seite.achse] * seite.vorzeichen;
  return add(ursprung, matrixVek(lage, offset));
}

// Die Ebene stammt aus der tessellierten Vorschau. Die Toleranz deckt deren Gleitkommarundung ab.
const EBENEN_TOL_MM = 0.001;

function liegtAufSeite(form: Bezugsform, halbmasse: V3, seite: FlaechenSeite, p: V3): boolean {
  const { achse, vorzeichen } = seite;
  if (form.typ === "rechteck") {
    if (!p.every((wert, i) => i === achse || Math.abs(wert) <= halbmasse[i] + EBENEN_TOL_MM)) return false;
    const r = form.radius ?? 0;
    if (!r) return true;
    const dx = Math.max(0, Math.abs(p[0]) - (halbmasse[0] - r));
    const dy = Math.max(0, Math.abs(p[1]) - (halbmasse[1] - r));
    return Math.hypot(dx, dy) <= r + EBENEN_TOL_MM;
  }
  const r = form.typ === "kegel" ? (vorzeichen > 0 ? form.r2 ?? 0 : form.r) : form.typ === "kreis" ? form.r : 0;
  if (form.typ === "ellipse") {
    return Math.hypot(p[0] / (form.rx + EBENEN_TOL_MM), p[1] / (form.ry + EBENEN_TOL_MM)) <= 1;
  }
  return r > 0 && Math.hypot(p[0], p[1]) <= r + EBENEN_TOL_MM;
}

/** Nur eine eindeutig zuordenbare Primitivebene erhält einen Formbezug. */
export function flaechenFormbezug(
  teil: Eigenteil,
  flaeche: Pick<PlanareFlaeche, "ebene" | "umriss">,
): { index: number; seite: FlaechenSeite } | undefined {
  if (
    teil.mesh_stl || teil.profil?.length ||
    teil.seitenloecher?.some((loch) => loch.aktiv !== false && loch.operation === "aufbauen") ||
    teil.flaechen_features?.some((feature) => feature.aktiv !== false && feature.operation === "hinzufuegen")
  ) return;
  const aktive = teil.formen
    .map((form, index) => ({ form, index }))
    .filter(({ form }) => form.aktiv !== false && !form.loch && form.operation !== "abziehen");
  if (flaeche.umriss.length < 3 || aktive.some(({ form }) => !istBezugsform(form) || form.operation === "schnittmenge" || form.bool_gruppe)) return;
  const { ebene, umriss } = flaeche;
  const modellpunkte = umriss.map(([u, v]) => punktVonUv(ebene, u, v));
  const kandidaten: Array<{ index: number; seite: FlaechenSeite; vollstaendig: boolean }> = [];
  for (const { form, index } of aktive) {
    if (!istBezugsform(form)) continue;
    const basis = rahmen(form, teil.hoehe_mm);
    const normal = inLokal(basis.lage, ebene.normal);
    const lokal = inLokal(basis.lage, sub(ebene.ursprung, basis.ursprung));
    const achsen = form.typ === "rechteck" ? [0, 1, 2] as const : [2] as const;
    for (const achse of achsen) {
      const vorzeichen = normal[achse] > 0 ? 1 : -1;
      if (normal[achse] * vorzeichen < 1 - 1e-6) continue;
      if (Math.abs(lokal[achse] - vorzeichen * basis.halbmasse[achse]) > EBENEN_TOL_MM) continue;
      const seite = { achse, vorzeichen } as const;
      const vollstaendig = modellpunkte.every((p) => liegtAufSeite(form, basis.halbmasse, seite, inLokal(basis.lage, sub(p, basis.ursprung))));
      kandidaten.push({ index, seite, vollstaendig });
    }
  }
  if (kandidaten.length !== 1 || !kandidaten[0].vollstaendig) return;
  const [{ index, seite }] = kandidaten;
  return { index, seite };
}

export function hatFesteFlaechenbearbeitungen(teil: Eigenteil): boolean {
  return Boolean(teil.flaechen_features?.some((feature) => {
    if (feature.aktiv === false) return false;
    const fid = feature.formbezug?.fid;
    const form = fid ? teil.formen.find((f) => f.fid === fid) : undefined;
    return !form || !istBezugsform(form) || form.aktiv === false || form.loch ||
      form.operation === "abziehen" || form.operation === "schnittmenge";
  }));
}


/** Die starre Lage der Kontur bleibt relativ zur Bezugsfläche erhalten, auch bei Maßänderungen. */
export function flaechenBezuegeAktualisieren(vorher: Eigenteil | undefined, teil: Eigenteil): Eigenteil {
  if (!vorher || !teil.flaechen_features?.length) return teil;
  let geaendert = false;
  const features = teil.flaechen_features.map((feature): FlaechenFeature => {
    const bezug = feature.formbezug;
    if (!bezug || !vorher.flaechen_features?.some((alt) => alt.id === feature.id)) return feature;
    const alt = vorher.formen.find((f) => f.fid === bezug.fid);
    const neu = teil.formen.find((f) => f.fid === bezug.fid);
    if (!neu || !istBezugsform(neu) || neu.loch || neu.operation === "abziehen" || neu.operation === "schnittmenge") {
      geaendert = true;
      return { ...feature, formbezug: undefined };
    }
    if (!alt || !istBezugsform(alt)) return feature;
    if (alt === neu && vorher.hoehe_mm === teil.hoehe_mm) return feature;
    const a = rahmen(alt, vorher.hoehe_mm);
    const b = rahmen(neu, teil.hoehe_mm);
    const altMitte = flaechenMitte(a, bezug);
    const neuMitte = flaechenMitte(b, bezug);
    const selbeLage = a.lage.every((zeile, i) => zeile.every((wert, j) => wert === b.lage[i][j]));
    if (selbeLage && altMitte.every((wert, i) => wert === neuMitte[i])) return feature;
    const drehe = (v: V3) => matrixVek(b.lage, inLokal(a.lage, v));
    const { ursprung, normal, u, v } = feature.ebene;
    geaendert = true;
    return {
      ...feature,
      ebene: {
        ursprung: add(neuMitte, drehe(sub(ursprung, altMitte))),
        normal: drehe(normal),
        u: drehe(u),
        v: drehe(v),
      },
    };
  });
  return geaendert ? { ...teil, flaechen_features: features } : teil;
}
