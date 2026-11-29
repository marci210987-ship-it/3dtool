/** Zeichnet Messlinien und Hervorhebungen in Szenenkoordinaten. Ändert die Körpergeometrie nicht. */

import * as THREE from "three";
import { szeneZuModell } from "./schnitt";
import {
  abmessungenEntlang,
  add,
  cross,
  merkmalAusTreffer,
  messToleranz,
  modellZuSzene,
  mul,
  norm,
  punkteAusNetz,
  szeneRichtungZuModell,
  type Hervorhebung,
  type MessLinie,
  type MessPick,
  type MessZustand,
  type Messergebnis,
  type NetzRoh,
  type V3,
  type Genau,
} from "./messen_kern";

export function leereGruppe(g: THREE.Group) {
  for (const kind of [...g.children]) {
    g.remove(kind);
    kind.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      const entsorgen = (x: THREE.Material) => {
        (x as THREE.Material & { map?: THREE.Texture | null }).map?.dispose();
        x.dispose();
      };
      if (Array.isArray(mat)) mat.forEach(entsorgen);
      else if (mat) entsorgen(mat);
    });
  }
}

function nachModell(v: THREE.Vector3, versatzX: number): V3 {
  return szeneZuModell([v.x, v.y, v.z], versatzX);
}

export function netzAusMesh(mesh: THREE.Mesh, versatzX: number): NetzRoh {
  const pos = mesh.geometry.getAttribute("position");
  const punkte = new Array<number>(pos.count * 3);
  const v = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    const m = nachModell(v, versatzX);
    punkte[i * 3] = m[0];
    punkte[i * 3 + 1] = m[1];
    punkte[i * 3 + 2] = m[2];
  }
  const index = mesh.geometry.getIndex();
  const dreiecke: number[] = [];
  if (index) {
    for (let i = 0; i < index.count; i++) dreiecke.push(index.getX(i));
  } else {
    for (let i = 0; i < pos.count; i++) dreiecke.push(i);
  }
  return { punkte, dreiecke };
}

export function pickAusHit(args: {
  mesh: THREE.Mesh;
  face: { a: number; b: number; c: number; normal: THREE.Vector3 };
  point: THREE.Vector3;
  versatzX: number;
  netz: NetzRoh | null;
  genau: Genau;
  teilSchluessel: string;
  achsen: [V3, V3, V3];
  flaecheDirekt?: boolean;
}): MessPick {
  const pos = args.mesh.geometry.getAttribute("position");
  const dreieck = [args.face.a, args.face.b, args.face.c].map((k) => {
    const v = new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(args.mesh.matrixWorld);
    return nachModell(v, args.versatzX);
  }) as [V3, V3, V3];
  const punkt = nachModell(args.point, args.versatzX);
  const nm = new THREE.Matrix3().getNormalMatrix(args.mesh.matrixWorld);
  const nS = args.face.normal.clone().applyMatrix3(nm).normalize();
  const normal = szeneRichtungZuModell([nS.x, nS.y, nS.z]);
  const netz = args.netz ?? netzAusMesh(args.mesh, args.versatzX);
  const achsen = args.achsen;
  const mass = abmessungenEntlang(punkteAusNetz(netz), achsen);
  return merkmalAusTreffer({
    punkt,
    normal,
    flaecheDirekt: args.flaecheDirekt,
    dreieck,
    netz,
    genau: args.genau,
    versatzX: args.versatzX,
    teilSchluessel: args.teilSchluessel,
    kontext: { ausdehnung: [mass.breite, mass.tiefe, mass.hoehe], achsen: mass.achsen },
    toleranz: messToleranz(Math.hypot(mass.breite, mass.tiefe, mass.hoehe) || 40),
  });
}

function material(farbe: number, opacity = 1): THREE.Material {
  return new THREE.MeshBasicMaterial({ color: farbe, transparent: opacity < 1, opacity, depthTest: false, side: THREE.DoubleSide });
}

function linie(von: V3, bis: V3, versatzVon: number, versatzBis: number, farbe: number): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(...modellZuSzene(von, versatzVon)),
    new THREE.Vector3(...modellZuSzene(bis, versatzBis)),
  ]);
  const obj = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: farbe, depthTest: false }));
  obj.renderOrder = 10;
  return obj;
}

function kugel(p: V3, versatz: number, radius: number, farbe: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), material(farbe));
  const s = modellZuSzene(p, versatz);
  mesh.position.set(s[0], s[1], s[2]);
  mesh.renderOrder = 11;
  return mesh;
}

function pfeile(gruppe: THREE.Group, von: V3, bis: V3, versatzVon: number, versatzBis: number, farbe: number, radius: number) {
  const a = new THREE.Vector3(...modellZuSzene(von, versatzVon));
  const b = new THREE.Vector3(...modellZuSzene(bis, versatzBis));
  const dir = b.clone().sub(a);
  const L = dir.length();
  if (L < 0.2) return;
  const kopf = Math.min(Math.max(radius * 3.2, 0.8), L * 0.22);
  for (const [ende, raus] of [[a, a.clone().sub(b)], [b, b.clone().sub(a)]] as const) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(kopf * 0.42, kopf, 8), material(farbe));
    cone.position.copy(ende);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), raus.normalize());
    cone.renderOrder = 11;
    gruppe.add(cone);
  }
}

function flaeche(punkte: V3[], versatz: number, farbe: number): THREE.Mesh | null {
  if (punkte.length < 3) return null;
  const pos: number[] = [];
  for (let i = 1; i < punkte.length - 1; i++) {
    for (const p of [punkte[0], punkte[i], punkte[i + 1]]) {
      pos.push(...modellZuSzene(p, versatz));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const mesh = new THREE.Mesh(geo, material(farbe, 0.28));
  mesh.renderOrder = 9;
  return mesh;
}

function kreisPunkte(mitte: V3, radius: number, achse: V3, n = 40): V3[] {
  const normal = norm(achse);
  const hilf: V3 = Math.abs(normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = norm(cross(hilf, normal));
  const v = cross(normal, u);
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(add(mitte, add(mul(u, Math.cos(a) * radius), mul(v, Math.sin(a) * radius))));
  }
  return pts;
}

function zug(gruppe: THREE.Group, pts: V3[], versatz: number, farbe: number) {
  if (pts.length < 2) return;
  const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...modellZuSzene(p, versatz))));
  const obj = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: farbe, depthTest: false }));
  obj.renderOrder = 10;
  gruppe.add(obj);
}

export function zeichneHervorhebung(gruppe: THREE.Group, h: Hervorhebung, versatz: number, farbe: number, radius: number) {
  for (const p of h.punkte) gruppe.add(kugel(p, versatz, radius, farbe));
  for (const [a, b] of h.linien) gruppe.add(linie(a, b, versatz, versatz, farbe));
  for (const poly of h.flaechen) {
    const mesh = flaeche(poly, versatz, farbe);
    if (mesh) gruppe.add(mesh);
    zug(gruppe, poly.length ? [...poly, poly[0]] : [], versatz, farbe);
  }
  for (const k of h.kreise) zug(gruppe, kreisPunkte(k.mitte, k.radius, k.achse), versatz, farbe);
}

function etikett(text: string, pos: V3, versatz: number, hoehe: number): THREE.Sprite | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const schrift = 42;
  ctx.font = `600 ${schrift}px sans-serif`;
  const breite = Math.ceil(ctx.measureText(text).width) + 32;
  canvas.width = Math.max(80, breite);
  canvas.height = schrift + 22;
  ctx.font = `600 ${schrift}px sans-serif`;
  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f8fafc";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 16, canvas.height / 2);
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const s = modellZuSzene(pos, versatz);
  sprite.position.set(s[0], s[1], s[2]);
  const h = Math.max(hoehe, 2.2);
  sprite.scale.set(h * (canvas.width / canvas.height), h, 1);
  sprite.renderOrder = 12;
  return sprite;
}

function etikettText(e: Messergebnis): string {
  if (e.art === "volumen") {
    const cm = e.beschriftung.match(/\(([^)]+)\)/);
    if (cm) return cm[1];
  }
  if (e.art === "durchmesser") return e.beschriftung.replace("Durchmesser ", "Ø ");
  if (e.art === "radius") return e.beschriftung.replace("Radius ", "R ");
  return e.beschriftung.split(" · ")[0].replace("Kantenlänge ", "").replace("Flächenabstand ", "").replace("Wandstärke ", "Wand ").replace("Abmessung ", "").replace("Abstand ", "").replace("Winkel ", "").replace("Volumen ", "V ");
}

function zeichneLinien(gruppe: THREE.Group, linien: MessLinie[], farbe: number, radius: number, pfeil: boolean) {
  for (const l of linien) {
    gruppe.add(linie(l.von, l.bis, l.versatzVon ?? 0, l.versatzBis ?? 0, farbe));
    if (pfeil) pfeile(gruppe, l.von, l.bis, l.versatzVon ?? 0, l.versatzBis ?? 0, farbe, radius);
  }
}

export function zeichneMessungen(gruppe: THREE.Group, z: MessZustand, massstab = 80) {
  leereGruppe(gruppe);
  if (!z.aktiv) return;
  const radius = Math.max(massstab / 150, 0.35);
  const schrift = Math.max(massstab / 28, 3.2);
  for (const p of z.picks) zeichneHervorhebung(gruppe, p.hervorhebung, p.versatzX, 0x0284c7, radius * 1.15);
  z.ergebnisse.forEach((e, i) => {
    const farbe = e.genau === "ungefaehr" ? 0xb45309 : 0xd4572b;
    zeichneLinien(gruppe, e.linien, farbe, radius, e.art !== "winkel" && e.art !== "volumen");
    for (const [a, b] of e.hilfe) gruppe.add(linie(a, b, e.versatzX, e.versatzX, farbe));
    if (e.bogen.length) zug(gruppe, e.bogen, e.versatzX, farbe);
    const label = etikett(etikettText(e), e.labelAn, e.versatzX, schrift);
    if (label) {
      label.position.y += i * schrift * 0.15;
      gruppe.add(label);
    }
  });
}

/** Leichte Vorschau nur am getroffenen Dreieck, ohne das Netz zu verändern. */
export function messHover(gruppe: THREE.Group, treffer: THREE.Intersection | undefined) {
  leereGruppe(gruppe);
  if (!treffer?.face) return;
  const mesh = treffer.object as THREE.Mesh;
  const pos = mesh.geometry.getAttribute("position");
  if (!pos) return;
  const face = treffer.face;
  const verts = [face.a, face.b, face.c].map((i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
  const p = treffer.point;
  const tol = 1.6;
  let best = 0;
  let dBest = p.distanceTo(verts[0]);
  for (let i = 1; i < 3; i++) {
    const d = p.distanceTo(verts[i]);
    if (d < dBest) {
      dBest = d;
      best = i;
    }
  }
  if (dBest <= tol) {
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), material(0x0284c7));
    k.position.copy(verts[best]);
    k.renderOrder = 11;
    gruppe.add(k);
    return;
  }
  let kante: [THREE.Vector3, THREE.Vector3] | null = null;
  let kDist = tol;
  for (let i = 0; i < 3; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % 3];
    const ab = b.clone().sub(a);
    const l2 = ab.lengthSq();
    const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / l2));
    const fuss = a.clone().add(ab.multiplyScalar(t));
    const d = p.distanceTo(fuss);
    if (d <= kDist) {
      kDist = d;
      kante = [verts[i], verts[(i + 1) % 3]];
    }
  }
  if (kante) {
    const geo = new THREE.BufferGeometry().setFromPoints(kante);
    const obj = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x0284c7, depthTest: false }));
    obj.renderOrder = 10;
    gruppe.add(obj);
    return;
  }
  const geo = new THREE.BufferGeometry().setFromPoints(verts);
  geo.setIndex([0, 1, 2]);
  const fl = new THREE.Mesh(geo, material(0x0284c7, 0.3));
  fl.renderOrder = 9;
  gruppe.add(fl);
}
