import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { api } from "./api";
import { empfehlung, type Empfehlung } from "./ausrichtung";
import { winkelDifferenz, winkelUmAchse } from "./drehung";
import { bereichModell, fangen, messen, schnittEbene, schnittPosition, szeneZuModell, type Achse, type Messung, type Vek } from "./schnitt";

export interface Netz {
  teil: string;
  name: string;
  punkte: number[];
  dreiecke: number[];
  bbox_mm: number[];
  volumen_mm3: number;
  /** Verschiebung der Drucklage in z (die Ansicht zeigt das Teil mit dem tiefsten Punkt auf z = 0) */
  versatz_z_mm?: number;
}

/** Dreh-Hilfe (Gizmo) für das Werkzeug „Drehen“: Ringe um den Drehpunkt in den Achsenfarben, Ziehen ändert den Winkel. */
export interface Drehhilfe {
  /** Drehpunkt in Modellkoordinaten (wie gezeichnet, vor der Drucklage) */
  pivot: [number, number, number];
  radius: number;
  aktiv: "x" | "y" | "z" | "kante";
  winkel: { x: number; y: number; z: number; w: number };
  /** Gewählte Kante: Mitte p und Richtung r */
  kante?: { p: [number, number, number]; r: [number, number, number] };
  /** Neuer Wert (Grad) für die Achse, die am Ring gezogen wird */
  onWinkel: (achse: "x" | "y" | "z" | "kante", grad: number) => void;
}

const GIZMO_FARBE = { x: 0xd93636, y: 0x2a9d4a, z: 0x2f6fe0, kante: 0xe0a100 } as const;
type GizmoAchse = keyof typeof GIZMO_FARBE;
const NORMALE: Record<"x" | "y" | "z", [number, number, number]> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
// Nullrichtung des Winkels je Achse (so dreht +Winkel von u nach n × u: x: y→z, y: z→x, z: x→y)
const NULLRICHTUNG: Record<"x" | "y" | "z", [number, number, number]> = { x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] };

function achsenBasis(a: GizmoAchse, kante?: { r: [number, number, number] }): { n: [number, number, number]; u: [number, number, number] } {
  if (a !== "kante") return { n: NORMALE[a], u: NULLRICHTUNG[a] };
  const r = kante?.r ?? [1, 0, 0];
  const l = Math.hypot(r[0], r[1], r[2]) || 1;
  const n: [number, number, number] = [r[0] / l, r[1] / l, r[2] / l];
  // beliebige Senkrechte zur Kante
  const hilf: [number, number, number] = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u: [number, number, number] = [n[1] * hilf[2] - n[2] * hilf[1], n[2] * hilf[0] - n[0] * hilf[2], n[0] * hilf[1] - n[1] * hilf[0]];
  const lu = Math.hypot(u[0], u[1], u[2]) || 1;
  return { n, u: [u[0] / lu, u[1] / lu, u[2] / lu] };
}

interface VorschauAntwort {
  ok: boolean;
  fehler: string[];
  netze: Netz[];
  hinweise: string[];
  ohne_freecad?: boolean;
  teile_gesamt?: number;
  teile_gezeigt?: number;
}

type Blick = "iso" | "vorne" | "oben" | "seite";

const FARBEN = ["#00ae42", "#3b82c4", "#d98a1f", "#8a5fc7"];

/** Teile nebeneinander legen (nur bei mehreren Körpern, z. B. Gehäuse und Deckel). Liefert den x-Versatz je Netz. */
export function versaetze(netze: Pick<Netz, "bbox_mm">[], abstand = 10): number[] {
  if (netze.length <= 1) return netze.map(() => 0);
  let x = 0;
  return netze.map((n) => {
    const versatz = x - n.bbox_mm[0];
    x += n.bbox_mm[3] - n.bbox_mm[0] + abstand;
    return versatz;
  });
}

/**
 * Echte Geometrie als 3D-Ansicht. Der Dienst baut die Körper in FreeCAD (wie beim Export) und liefert Dreiecksnetze.
 * Änderungen werden nach kurzer Pause neu berechnet. Ohne FreeCAD oder bei ungültigen Eingaben steht die Meldung da.
 */
export function Ansicht3D({
  projekt,
  teilIds,
  freecadPfad,
  modus,
  titel = "3D-Ansicht",
  drehhilfe,
  kameraFest = false,
}: {
  /** Dreh-Gizmo anzeigen (Werkzeug „Drehen“) */
  drehhilfe?: Drehhilfe;
  /** Die Kamera bei neuen Netzen nicht neu ausrichten (Live-Vorschau beim Drehen) */
  kameraFest?: boolean;
  projekt: unknown;
  teilIds?: string[];
  /** Bereich, aus dem gebaut wird: ersatz, kabel oder gehaeuse (sonst gezeichnete Teile aus teilIds) */
  modus?: "ersatz" | "kabel" | "gehaeuse";
  freecadPfad?: string;
  titel?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const szene = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    gruppe: THREE.Group;
    messGruppe: THREE.Group;
    hilfGruppe: THREE.Group;
    ebene: THREE.Plane;
    zeichnen: () => void;
  } | null>(null);
  const [offen, setOffen] = useState(true);
  const [status, setStatus] = useState<"leer" | "rechnet" | "fertig" | "fehler">("leer");
  const [fehler, setFehler] = useState<string[]>([]);
  const [hinweise, setHinweise] = useState<string[]>([]);
  const [netze, setNetze] = useState<Netz[]>([]);
  const [keinWebGL, setKeinWebGL] = useState(false);
  // Schnittebene: Achse, Anteil entlang der Achse (0 bis 1) und Seite
  const [schnittAchse, setSchnittAchse] = useState<Achse | "aus">("aus");
  const [schnittAnteil, setSchnittAnteil] = useState(0.5);
  const [schnittUmkehr, setSchnittUmkehr] = useState(false);
  const [schnittMm, setSchnittMm] = useState<{ pos: number; von: number; bis: number } | null>(null);
  // Messen: zwei Punkte, je mit Szenen- und Modellkoordinaten
  const [messModus, setMessModus] = useState(false);
  const [messPunkte, setMessPunkte] = useState<Array<{ szene: Vek; modell: Vek; teil: number }>>([]);
  const messModusRef = useRef(false);
  messModusRef.current = messModus;
  const drehhilfeRef = useRef<Drehhilfe | undefined>(undefined);
  drehhilfeRef.current = drehhilfe;
  const kameraFestRef = useRef(false);
  kameraFestRef.current = kameraFest;
  const kameraGesetzt = useRef(false);
  const szeneVersatzZ = useRef(0);
  // Prüfmarken: Position eines Punkts auf jedem Ring relativ zur Zeichenfläche in CSS-Pixeln (Attribute data-gizmo-x/y/z/kante,
  // nur für automatische Bedientests)
  const gizmoMarken = useRef<Array<{ achse: GizmoAchse; punkt: THREE.Vector3 }>>([]);
  const gizmoZiehen = useRef<{ achse: GizmoAchse; start: number; letzter: number; summe: number; ausgang: number } | null>(null);
  const zaehler = useRef(0);
  const kanal = useRef(crypto.randomUUID());
  const [versteckt, setVersteckt] = useState<string[]>([]);
  const [umfang, setUmfang] = useState("");
  const schluessel = JSON.stringify([projekt, teilIds, freecadPfad, modus]);

  // Bühne einmal aufbauen
  useEffect(() => {
    const el = host.current;
    if (!el || !offen) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setKeinWebGL(true);
      return;
    }
    setKeinWebGL(false);
    const hoehe = 380;
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth || 600, hoehe);
    el.innerHTML = "";
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#eef0f3");
    const camera = new THREE.PerspectiveCamera(35, (el.clientWidth || 600) / hoehe, 0.5, 5000);
    camera.position.set(160, 140, 220);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const licht = new THREE.DirectionalLight(0xffffff, 1.1);
    licht.position.set(150, 300, 200);
    scene.add(licht);
    const gegenlicht = new THREE.DirectionalLight(0xffffff, 0.35);
    gegenlicht.position.set(-200, 100, -150);
    scene.add(gegenlicht);
    // Druckbett 256 × 256 mm: x nach rechts, y (hinten) nach hinten
    const bett = new THREE.GridHelper(256, 25.6, 0xb8bec8, 0xdde1e7);
    bett.position.set(128, 0, -128);
    scene.add(bett);
    const gruppe = new THREE.Group();
    gruppe.rotation.x = -Math.PI / 2; // Modell: z nach oben, y nach hinten
    scene.add(gruppe);
    const messGruppe = new THREE.Group();
    scene.add(messGruppe);
    const hilfGruppe = new THREE.Group();
    hilfGruppe.rotation.x = -Math.PI / 2; // wie die Modellgruppe: z nach oben
    scene.add(hilfGruppe);
    const ebene = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6); // ohne Schnitt: alles bleibt sichtbar
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(60, 10, -40);
    const zeichnen = () => {
      renderer.render(scene, camera);
      // Bildschirmposition der Ring-Marken als Attribute (nur für Bedientests und Hilfen)
      camera.updateMatrixWorld();
      // Position relativ zur Zeichenfläche (unabhängig vom Scrollen)
      const breite = renderer.domElement.clientWidth;
      const hoehe = renderer.domElement.clientHeight;
      for (const m of gizmoMarken.current) {
        const v = m.punkt.clone().applyMatrix4(hilfGruppe.matrixWorld).project(camera);
        el.setAttribute(`data-gizmo-${m.achse}`, `${Math.round(((v.x + 1) / 2) * breite)},${Math.round(((1 - v.y) / 2) * hoehe)}`);
      }
    };
    controls.addEventListener("change", zeichnen);
    szene.current = { renderer, scene, camera, controls, gruppe, messGruppe, hilfGruppe, ebene, zeichnen };
    const beobachter = new ResizeObserver(() => {
      const breite = el.clientWidth || 600;
      renderer.setSize(breite, hoehe);
      camera.aspect = breite / hoehe;
      camera.updateProjectionMatrix();
      zeichnen();
    });
    beobachter.observe(el);
    zeichnen();
    return () => {
      beobachter.disconnect();
      controls.dispose();
      renderer.dispose();
      szene.current = null;
    };
  }, [offen]);

  // Netze in die Bühne setzen
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    for (const kind of [...s.gruppe.children]) {
      s.gruppe.remove(kind);
      kind.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    }
    const dx = versaetze(netze);
    netze.forEach((netz, i) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(netz.punkte, 3));
      geo.setIndex(netz.dreiecke);
      const flach = geo.toNonIndexed();
      flach.computeVertexNormals();
      geo.dispose();
      const mesh = new THREE.Mesh(flach, new THREE.MeshStandardMaterial({ color: FARBEN[i % FARBEN.length], roughness: 0.6, metalness: 0.05, clippingPlanes: [s.ebene] }));
      mesh.userData.teil = i;
      // Schnittfläche: im aufgeschnittenen Körper sieht man die Rückseiten, die in Signalfarbe erscheinen
      const innen = new THREE.Mesh(flach, new THREE.MeshBasicMaterial({ color: 0xd4572b, side: THREE.BackSide, clippingPlanes: [s.ebene] }));
      const kanten = new THREE.LineSegments(new THREE.EdgesGeometry(flach, 28), new THREE.LineBasicMaterial({ color: 0x1b2a3f, clippingPlanes: [s.ebene] }));
      const teilGruppe = new THREE.Group();
      teilGruppe.userData.teil = i;
      teilGruppe.add(mesh, innen, kanten);
      teilGruppe.position.x = dx[i];
      s.gruppe.add(teilGruppe);
    });
    if (netze.length && kameraFestRef.current && kameraGesetzt.current) {
      // Live-Vorschau beim Drehen: die Ansicht des Benutzers bleibt stehen
    } else if (netze.length) {
      kameraGesetzt.current = true;
      const box = new THREE.Box3().setFromObject(s.gruppe);
      const mitte = box.getCenter(new THREE.Vector3());
      const groesse = box.getSize(new THREE.Vector3());
      s.controls.target.copy(mitte);
      const radius = Math.max(groesse.length() / 2, 10);
      const abstand = (radius / Math.tan((s.camera.fov * Math.PI) / 360)) * 0.9;
      const richtung = new THREE.Vector3(0.55, 0.45, 0.75).normalize();
      s.camera.position.copy(mitte).addScaledVector(richtung, abstand);
      s.camera.near = Math.max(0.5, abstand / 200);
      s.camera.far = abstand * 40;
      s.camera.updateProjectionMatrix();
      s.controls.update();
    }
    s.messGruppe.clear();
    setMessPunkte([]);
    s.zeichnen();
  }, [netze, offen]);

  // Schnittebene setzen
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    if (schnittAchse === "aus" || !netze.length) {
      s.ebene.set(new THREE.Vector3(0, -1, 0), 1e6);
      setSchnittMm(null);
      s.zeichnen();
      return;
    }
    const box = new THREE.Box3().setFromObject(s.gruppe);
    const bereich = bereichModell([box.min.x, box.min.y, box.min.z], [box.max.x, box.max.y, box.max.z], schnittAchse);
    const pos = schnittPosition(bereich, schnittAnteil);
    const e = schnittEbene(schnittAchse, pos, schnittUmkehr);
    s.ebene.set(new THREE.Vector3(...e.normal), e.konstante);
    setSchnittMm({ pos, von: bereich[0], bis: bereich[1] });
    s.zeichnen();
  }, [schnittAchse, schnittAnteil, schnittUmkehr, netze, offen]);

  // Messpunkte zeichnen
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    s.messGruppe.clear();
    if (!messPunkte.length) {
      s.zeichnen();
      return;
    }
    const box = new THREE.Box3().setFromObject(s.gruppe);
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 150, 0.4);
    const punktFarbe = new THREE.MeshBasicMaterial({ color: 0xd4572b, depthTest: false });
    for (const p of messPunkte) {
      const kugel = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 12), punktFarbe);
      kugel.position.set(...p.szene);
      kugel.renderOrder = 10;
      s.messGruppe.add(kugel);
    }
    if (messPunkte.length === 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(messPunkte.map((p) => new THREE.Vector3(...p.szene)));
      const linie = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xd4572b, depthTest: false }));
      linie.renderOrder = 10;
      s.messGruppe.add(linie);
    }
    s.zeichnen();
  }, [messPunkte, offen]);

  // Klick zum Messen: Treffer auf dem Modell, bei Nähe an die Ecke des Dreiecks gefangen
  useEffect(() => {
    const el = host.current;
    if (!el || !offen) return;
    let start: { x: number; y: number } | null = null;
    const runter = (e: PointerEvent) => {
      start = { x: e.clientX, y: e.clientY };
    };
    const hoch = (e: PointerEvent) => {
      const s = szene.current;
      if (!s || !messModusRef.current || !start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return; // gezogen = gedreht, nicht geklickt
      const rect = s.renderer.domElement.getBoundingClientRect();
      const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const strahl = new THREE.Raycaster();
      strahl.setFromCamera(mausPos, s.camera);
      const treffer = strahl
        .intersectObjects(s.gruppe.children.filter((o) => o.visible), true)
        .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
        .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
      if (!treffer || !treffer.face) return;
      const geo = (treffer.object as THREE.Mesh).geometry;
      const pos = geo.getAttribute("position");
      const ecken: Vek[] = [treffer.face.a, treffer.face.b, treffer.face.c].map((k) => {
        const v = new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(treffer.object.matrixWorld);
        return [v.x, v.y, v.z] as Vek;
      });
      const gefangen = fangen([treffer.point.x, treffer.point.y, treffer.point.z], ecken, 2);
      const teilIndex = Number((treffer.object.parent as THREE.Object3D).userData.teil ?? 0);
      const versatz = (treffer.object.parent as THREE.Object3D).position.x;
      const neu = { szene: gefangen.punkt, modell: szeneZuModell(gefangen.punkt, versatz), teil: teilIndex };
      setMessPunkte((alt) => (alt.length === 1 && alt[0].teil === teilIndex ? [...alt, neu] : [neu]));
    };
    el.addEventListener("pointerdown", runter);
    el.addEventListener("pointerup", hoch);
    return () => {
      el.removeEventListener("pointerdown", runter);
      el.removeEventListener("pointerup", hoch);
    };
  }, [offen]);

  // Dreh-Gizmo: Ringe in den Achsenfarben um den Drehpunkt (Modellkoordinaten, z nach oben)
  szeneVersatzZ.current = netze[0]?.versatz_z_mm ?? 0;
  const gizmoSchluessel = drehhilfe ? JSON.stringify([drehhilfe.pivot, drehhilfe.radius, drehhilfe.aktiv, drehhilfe.winkel, drehhilfe.kante, netze[0]?.versatz_z_mm ?? 0]) : "";
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    const alt = [...s.hilfGruppe.children];
    s.hilfGruppe.clear();
    for (const o of alt) {
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        mesh.geometry?.dispose();
        (mesh.material as THREE.Material | undefined)?.dispose?.();
      });
    }
    const h = drehhilfeRef.current;
    const el = host.current;
    if (el) for (const k of ["x", "y", "z", "kante"]) el.removeAttribute(`data-gizmo-${k}`);
    gizmoMarken.current = [];
    if (!h) {
      s.zeichnen();
      return;
    }
    const dz = netze[0]?.versatz_z_mm ?? 0;
    const mitte = new THREE.Vector3(h.pivot[0], h.pivot[1], h.pivot[2] + dz);
    const achsen: GizmoAchse[] = h.aktiv === "kante" ? ["kante"] : ["x", "y", "z"];
    const grundRad = Math.max(h.radius, 8);
    const material = (farbe: number, deckkraft: number) => new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: deckkraft, depthTest: false });
    const kugel = new THREE.Mesh(new THREE.SphereGeometry(grundRad * 0.04, 12, 12), material(0x1b2a3f, 1));
    kugel.position.copy(mitte);
    kugel.renderOrder = 20;
    s.hilfGruppe.add(kugel);
    if (h.kante) {
      // Gewählte Kante als gelbe Achse, deutlich über das Teil hinaus
      const r = new THREE.Vector3(...h.kante.r);
      const richtung = r.clone().normalize();
      const halb = Math.max(r.length() / 2, grundRad) * 1.3;
      const p = new THREE.Vector3(h.kante.p[0], h.kante.p[1], h.kante.p[2] + dz);
      const geo = new THREE.BufferGeometry().setFromPoints([p.clone().addScaledVector(richtung, -halb), p.clone().addScaledVector(richtung, halb)]);
      const linie = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: GIZMO_FARBE.kante, depthTest: false }));
      linie.renderOrder = 20;
      s.hilfGruppe.add(linie);
    }
    for (const a of achsen) {
      const { n, u } = achsenBasis(a, h.kante);
      const aktiv = a === h.aktiv || (a !== "kante" && h.aktiv === "kante");
      const farbe = GIZMO_FARBE[a];
      const radius = a === "kante" && h.kante ? grundRad : grundRad;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * (aktiv ? 0.025 : 0.015), 8, 72), material(farbe, aktiv ? 1 : 0.55));
      // Torus liegt in der xy-Ebene (Normale z): auf die Achse n drehen
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...n));
      ring.position.copy(a === "kante" && h.kante ? new THREE.Vector3(h.kante.p[0], h.kante.p[1], h.kante.p[2] + dz) : mitte);
      ring.renderOrder = 19;
      ring.userData.gizmoAchse = a;
      s.hilfGruppe.add(ring);
      // Unsichtbarer, dickerer Ring zum Greifen
      const griff = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.07, 6, 48), new THREE.MeshBasicMaterial({ visible: false }));
      griff.quaternion.copy(ring.quaternion);
      griff.position.copy(ring.position);
      griff.userData.gizmoAchse = a;
      griff.userData.griff = true;
      s.hilfGruppe.add(griff);
      // Zeiger: Punkt auf dem Ring bei aktuellem Winkel
      const grad = a === "kante" ? h.winkel.w : h.winkel[a];
      const v = new THREE.Vector3().crossVectors(new THREE.Vector3(...n), new THREE.Vector3(...u));
      const winkel = (grad * Math.PI) / 180;
      const punkt = ring.position.clone().addScaledVector(new THREE.Vector3(...u), Math.cos(winkel) * radius).addScaledVector(v, Math.sin(winkel) * radius);
      const nullpunkt = ring.position.clone().addScaledVector(new THREE.Vector3(...u), radius);
      const nullLinie = new THREE.Line(new THREE.BufferGeometry().setFromPoints([ring.position, nullpunkt]), new THREE.LineBasicMaterial({ color: farbe, transparent: true, opacity: 0.35, depthTest: false }));
      nullLinie.renderOrder = 19;
      s.hilfGruppe.add(nullLinie);
      if (Math.abs(grad) > 1e-6) {
        const zeiger = new THREE.Line(new THREE.BufferGeometry().setFromPoints([ring.position, punkt]), new THREE.LineBasicMaterial({ color: farbe, depthTest: false }));
        zeiger.renderOrder = 21;
        s.hilfGruppe.add(zeiger);
      }
      gizmoMarken.current.push({ achse: a, punkt: ring.position.clone().addScaledVector(new THREE.Vector3(...u), Math.cos(Math.PI / 4) * radius).addScaledVector(v, Math.sin(Math.PI / 4) * radius) });
      const knopf = new THREE.Mesh(new THREE.SphereGeometry(radius * (aktiv ? 0.05 : 0.035), 10, 10), material(farbe, 1));
      knopf.position.copy(punkt);
      knopf.renderOrder = 22;
      s.hilfGruppe.add(knopf);
    }
    s.zeichnen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gizmoSchluessel, offen]);

  // Ziehen am Ring ändert den Winkel. Der Strahl wird mit der Ringebene geschnitten und der Winkel um die Achse gemessen.
  useEffect(() => {
    const el = host.current;
    if (!el || !offen) return;
    const strahlImModell = (e: PointerEvent): THREE.Ray | null => {
      const s = szene.current;
      if (!s) return null;
      const rect = s.renderer.domElement.getBoundingClientRect();
      const maus = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const rc = new THREE.Raycaster();
      rc.setFromCamera(maus, s.camera);
      s.hilfGruppe.updateMatrixWorld(true);
      const zurueck = s.hilfGruppe.matrixWorld.clone().invert();
      return rc.ray.clone().applyMatrix4(zurueck);
    };
    const winkelAm = (e: PointerEvent, achse: GizmoAchse): number | null => {
      const h = drehhilfeRef.current;
      const s = szene.current;
      const ray = strahlImModell(e);
      if (!h || !s || !ray) return null;
      const { n, u } = achsenBasis(achse, h.kante);
      const c = achse === "kante" && h.kante ? new THREE.Vector3(h.kante.p[0], h.kante.p[1], h.kante.p[2]) : new THREE.Vector3(h.pivot[0], h.pivot[1], h.pivot[2]);
      const versatz = szeneVersatzZ.current;
      const mittelpunkt = c.clone().add(new THREE.Vector3(0, 0, versatz));
      const ebene = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...n), mittelpunkt);
      const treffer = ray.intersectPlane(ebene, new THREE.Vector3());
      if (!treffer) return null;
      return winkelUmAchse([treffer.x, treffer.y, treffer.z], [mittelpunkt.x, mittelpunkt.y, mittelpunkt.z], n, u);
    };
    const runter = (e: PointerEvent) => {
      const h = drehhilfeRef.current;
      const s = szene.current;
      if (!h || !s || messModusRef.current || e.button !== 0) return;
      const rect = s.renderer.domElement.getBoundingClientRect();
      const maus = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const rc = new THREE.Raycaster();
      rc.setFromCamera(maus, s.camera);
      const griffe = s.hilfGruppe.children.filter((o) => o.userData.griff);
      const treffer = rc.intersectObjects(griffe, false)[0];
      if (!treffer) return;
      const achse = treffer.object.userData.gizmoAchse as GizmoAchse;
      const w0 = winkelAm(e, achse);
      if (w0 === null) return;
      e.stopPropagation();
      e.preventDefault();
      s.controls.enabled = false;
      const ausgang = achse === "kante" ? h.winkel.w : h.winkel[achse];
      gizmoZiehen.current = { achse, start: w0, letzter: w0, summe: 0, ausgang };
    };
    const bewegt = (e: PointerEvent) => {
      const z = gizmoZiehen.current;
      const h = drehhilfeRef.current;
      if (!z || !h) return;
      const w = winkelAm(e, z.achse);
      if (w === null) return;
      z.summe += winkelDifferenz(w, z.letzter);
      z.letzter = w;
      const roh = z.ausgang + z.summe;
      const schritt = e.shiftKey ? 15 : 1;
      h.onWinkel(z.achse, Math.round(roh / schritt) * schritt);
    };
    const hoch = () => {
      if (!gizmoZiehen.current) return;
      gizmoZiehen.current = null;
      const s = szene.current;
      if (s) s.controls.enabled = true;
    };
    el.addEventListener("pointerdown", runter, true);
    window.addEventListener("pointermove", bewegt);
    window.addEventListener("pointerup", hoch);
    return () => {
      el.removeEventListener("pointerdown", runter, true);
      window.removeEventListener("pointermove", bewegt);
      window.removeEventListener("pointerup", hoch);
    };
  }, [offen]);

  // Berechnen nach kurzer Pause
  useEffect(() => {
    if (!offen) return;
    const nr = ++zaehler.current;
    const controller = new AbortController();
    setStatus("rechnet");
    const timer = window.setTimeout(async () => {
      try {
        const antwort = await api<VorschauAntwort>("vorschau", { projekt, teil_ids: teilIds ?? [], freecad_pfad: freecadPfad ?? "", modus: modus ?? "", kanal: kanal.current, folge: nr }, controller.signal);
        if (nr !== zaehler.current) return;
        const r = antwort.result;
        if (antwort.ok && r) {
          setNetze(r.netze);
          setUmfang(`${r.teile_gezeigt ?? r.netze.length} von ${r.teile_gesamt ?? r.netze.length} Teilen berechnet`);
          setFehler([]);
          setHinweise(r.hinweise || []);
          setStatus("fertig");
        } else {
          setFehler(r?.fehler?.length ? r.fehler : [antwort.fehler || "Die Vorschau ist fehlgeschlagen."]);
          setHinweise([]);
          setNetze([]);
          setStatus("fehler");
        }
      } catch {
        if (nr !== zaehler.current) return;
        setFehler(["Der Dienst antwortet nicht."]);
        setNetze([]);
        setStatus("fehler");
      }
    }, 700);
    return () => { window.clearTimeout(timer); ++zaehler.current; controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schluessel, offen]);

  const blick = useCallback((b: Blick) => {
    const s = szene.current;
    if (!s) return;
    const box = new THREE.Box3().setFromObject(s.gruppe);
    const mitte = box.isEmpty() ? new THREE.Vector3(60, 10, -40) : box.getCenter(new THREE.Vector3());
    const gr = box.isEmpty() ? new THREE.Vector3(100, 20, 100) : box.getSize(new THREE.Vector3());
    const radius = Math.max(gr.length() / 2, 10);
    const r = (radius / Math.tan((s.camera.fov * Math.PI) / 360)) * 0.9;
    const pos = {
      iso: [mitte.x + r * 0.55 * 0.78, mitte.y + r * 0.45 * 0.78, mitte.z + r * 0.75 * 0.78],
      vorne: [mitte.x, mitte.y, mitte.z + r],
      oben: [mitte.x, mitte.y + r, mitte.z + 0.001],
      seite: [mitte.x + r, mitte.y, mitte.z],
    }[b] as [number, number, number];
    s.controls.target.copy(mitte);
    s.camera.position.set(...pos);
    s.controls.update();
    s.zeichnen();
  }, []);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    s.gruppe.children.forEach((obj) => {
      const index = obj.userData.teil;
      if (typeof index === "number") obj.visible = !versteckt.includes(`${netze[index]?.teil}:${netze[index]?.name}`);
    });
    setMessPunkte([]);
    s.zeichnen();
  }, [versteckt, netze, offen]);

  const gesamt = netze.reduce((a, n) => a + n.volumen_mm3, 0);
  // Druckausrichtung je Körper (rechnet auf dem Netz, nur nach neuer Geometrie)
  const ausrichtungen: Empfehlung[] = useMemo(() => netze.map((n) => empfehlung(n)), [netze]);
  const messung: Messung | null = messPunkte.length === 2 ? messen(messPunkte[0].modell, messPunkte[1].modell) : null;

  return (
    <details className="ansicht3d" open={offen} onToggle={(e) => setOffen((e.currentTarget as HTMLDetailsElement).open)} data-testid="ansicht3d">
      <summary>
        {titel} <span className="leise" data-testid="ansicht3d-status">{status === "rechnet" ? "rechnet …" : status === "fertig" ? "aktuell" : status === "fehler" ? "nicht möglich" : ""}</span>
      </summary>
      {keinWebGL && <p className="hinweis">Diese Oberfläche kann kein WebGL darstellen. Die 3D-Ansicht ist nicht verfügbar.</p>}
      <div ref={host} className="buehne" style={{ width: "100%", minHeight: 380, opacity: status === "rechnet" ? 0.7 : 1 }} data-testid="ansicht3d-buehne" />
      <div className="knopfzeile">
        {(["iso", "vorne", "oben", "seite"] as Blick[]).map((b) => (
          <button key={b} type="button" onClick={() => blick(b)}>
            {b === "iso" ? "Schräg" : b === "vorne" ? "Vorne" : b === "oben" ? "Oben" : "Seite"}
          </button>
        ))}
      </div>
      <div className="knopfzeile" data-testid="ansicht3d-werkzeuge" style={{ alignItems: "end" }}>
        <label>
          Schnitt
          <select data-testid="schnitt-achse" value={schnittAchse} onChange={(e) => setSchnittAchse(e.target.value as Achse | "aus")}>
            <option value="aus">aus</option>
            <option value="z">waagerecht (Höhe)</option>
            <option value="x">senkrecht quer (x)</option>
            <option value="y">senkrecht längs (y)</option>
          </select>
        </label>
        {schnittAchse !== "aus" && (
          <>
            <label>
              Position
              <input data-testid="schnitt-pos" type="range" min={0} max={1000} value={Math.round(schnittAnteil * 1000)} onChange={(e) => setSchnittAnteil(Number(e.target.value) / 1000)} />
            </label>
            <span className="leise" data-testid="schnitt-mm">{schnittMm ? `${schnittMm.pos} mm (von ${Math.round(schnittMm.von * 10) / 10} bis ${Math.round(schnittMm.bis * 10) / 10})` : ""}</span>
            <button type="button" data-testid="schnitt-umkehren" onClick={() => setSchnittUmkehr(!schnittUmkehr)}>
              Seite wechseln
            </button>
          </>
        )}
        <label className="check">
          <input type="checkbox" data-testid="messen-an" checked={messModus} onChange={(e) => { setMessModus(e.target.checked); setMessPunkte([]); }} />
          Messen
        </label>
        {messPunkte.length > 0 && (
          <button type="button" data-testid="messen-loeschen" onClick={() => setMessPunkte([])}>
            Messpunkte löschen
          </button>
        )}
      </div>
      {messModus && (
        <p className="leise" data-testid="messen-info">
          {messung
            ? `Abstand ${messung.abstand} mm · Δx ${messung.dx} · Δy ${messung.dy} · Δz ${messung.dz} mm · Neigung ${messung.steigung}°`
            : messPunkte.length === 1
              ? `Punkt 1: x ${messPunkte[0].modell[0]}, y ${messPunkte[0].modell[1]}, z ${messPunkte[0].modell[2]} mm. Zweiten Punkt anklicken (beide am selben Teil).`
              : "Zwei Punkte am Modell anklicken. Ecken werden gefangen, wenn sie nahe sind."}
        </p>
      )}
      {netze.length > 0 && <fieldset><legend>Teile einblenden · {umfang}</legend>
        {netze.map((n, i) => <label key={i} className="check"><input type="checkbox" checked={!versteckt.includes(`${n.teil}:${n.name}`)} onChange={(e) => setVersteckt((alt) => e.target.checked ? alt.filter((x) => x !== `${n.teil}:${n.name}`) : [...alt, `${n.teil}:${n.name}`])} />{n.name}</label>)}
      </fieldset>}
      {fehler.length > 0 && (
        <ul className="fehlerliste" data-testid="ansicht3d-fehler" style={{ color: "#b3434b" }}>
          {fehler.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      )}
      {netze.length > 0 && status !== "fehler" && (
        <p className="leise" data-testid="ansicht3d-info">
          {netze.map((n) => `${n.name}: ${Math.round((n.bbox_mm[3] - n.bbox_mm[0]) * 10) / 10} × ${Math.round((n.bbox_mm[4] - n.bbox_mm[1]) * 10) / 10} × ${Math.round((n.bbox_mm[5] - n.bbox_mm[2]) * 10) / 10} mm`).join(" · ")}
          {" · "}Volumen {Math.round(gesamt / 100) / 10} cm³. Echte Geometrie wie beim Export; ziehen dreht, Rad zoomt, rechte Maustaste verschiebt.
        </p>
      )}
      {ausrichtungen.length > 0 && status !== "fehler" && (
        <details className="ausrichtung" data-testid="ausrichtung">
          <summary>
            Druckausrichtung{" "}
            <span className="leise" data-testid="ausrichtung-kurz">
              {ausrichtungen.every((e) => e.bereitsBeste) ? "gezeichnete Lage ist gut" : "andere Lage wäre besser"}
            </span>
          </summary>
          {ausrichtungen.map((e, i) => (
            <div key={i} data-testid={`ausrichtung-${i}`}>
              <p className="leise">
                <strong>{netze[i].name}:</strong> {e.text}
                {!e.bereitsBeste && " Im Slicer (Bambu Studio) die Fläche mit „Auf Fläche legen“ nach unten legen."}
              </p>
              <table className="lagentabelle" style={{ fontSize: 13 }}>
                <thead>
                  <tr>
                    <th align="left">Lage</th>
                    <th align="right">Überhang mm²</th>
                    <th align="right">Auflage mm²</th>
                    <th align="right">Höhe mm</th>
                  </tr>
                </thead>
                <tbody>
                  {e.lagen.map((l) => (
                    <tr key={l.id} style={l.id === e.beste.id ? { fontWeight: 600 } : undefined}>
                      <td>{l.name}{l.id === e.beste.id ? " ✓" : ""}</td>
                      <td align="right">{l.ueberhang_mm2}</td>
                      <td align="right">{l.auflage_mm2}</td>
                      <td align="right">{l.hoehe_mm}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <p className="leise">Faustregel: Flächen, die steiler als 45° von der Senkrechten nach unten zeigen, brauchen Stützen. Das ist keine Slicer-Simulation.</p>
        </details>
      )}
      {hinweise.map((h, i) => (
        <p key={i} className="hinweis" data-testid="ansicht3d-hinweis">
          {h}
        </p>
      ))}
    </details>
  );
}
