import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { api } from "./api";
import { AnsichtenWuerfel } from "./AnsichtenWuerfel";
import { empfehlung, type Empfehlung } from "./ausrichtung";
import { bereichModell, fangen, messen, schnittEbene, schnittPosition, szeneZuModell, type Achse, type Messung, type Vek } from "./schnitt";

export interface Netz {
  teil: string;
  name: string;
  punkte: number[];
  dreiecke: number[];
  bbox_mm: number[];
  volumen_mm3: number;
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

type Blick = "iso" | "vorne" | "hinten" | "oben" | "links" | "rechts";

const FARBEN = ["#64748b", "#4c82a8", "#8b7355", "#6d6896"];

function istDunkel(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
}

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
export type Flaeche3D = "oben" | "unten" | "vorne" | "hinten" | "links" | "rechts";

export interface BohrVorschau3D {
  flaeche: Flaeche3D;
  x: number;
  y: number;
  z: number;
  d: number;
  tiefe: number;
}

export function Ansicht3D({
  projekt,
  teilIds,
  freecadPfad,
  modus,
  titel = "3D-Ansicht",
  onFlaecheKlick,
  onKanteKlick,
  bohrVorschau,
  onStatusInfo,
}: {
  projekt: unknown;
  teilIds?: string[];
  /** Bereich, aus dem gebaut wird: ersatz, kabel oder gehaeuse (sonst gezeichnete Teile aus teilIds) */
  modus?: "ersatz" | "kabel" | "gehaeuse";
  freecadPfad?: string;
  titel?: string;
  onFlaecheKlick?: (flaeche: Flaeche3D, punkt: Vek) => void;
  onKanteKlick?: (lage: "oben" | "unten") => void;
  bohrVorschau?: BohrVorschau3D | null;
  onStatusInfo?: (info: { status: "leer" | "rechnet" | "fertig" | "fehler"; volumenCm3: number }) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const szene = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    gruppe: THREE.Group;
    messGruppe: THREE.Group;
    hoverGruppe: THREE.Group;
    vorschauGruppe: THREE.Group;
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
  const [kanteModus, setKanteModus] = useState(false);
  const [auswahlInfo, setAuswahlInfo] = useState("");
  const [messPunkte, setMessPunkte] = useState<Array<{ szene: Vek; modell: Vek; teil: number }>>([]);
  const messModusRef = useRef(false);
  messModusRef.current = messModus;
  const kanteModusRef = useRef(false);
  kanteModusRef.current = kanteModus;
  const onFlaecheRef = useRef(onFlaecheKlick);
  onFlaecheRef.current = onFlaecheKlick;
  const onKanteRef = useRef(onKanteKlick);
  onKanteRef.current = onKanteKlick;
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
    const breite = Math.max(240, el.clientWidth || 600);
    const hoehe = Math.max(220, el.clientHeight || 420);
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(breite, hoehe);
    el.innerHTML = "";
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const dunkel = istDunkel();
    scene.background = new THREE.Color(dunkel ? "#0d1219" : "#eef2f6");
    const camera = new THREE.PerspectiveCamera(35, breite / hoehe, 0.5, 5000);
    camera.position.set(160, 140, 220);
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const licht = new THREE.DirectionalLight(0xffffff, 1.05);
    licht.position.set(150, 300, 200);
    scene.add(licht);
    const gegenlicht = new THREE.DirectionalLight(0xffffff, 0.35);
    gegenlicht.position.set(-200, 100, -150);
    scene.add(gegenlicht);
    // Druckbett 256 × 256 mm: x nach rechts, y (hinten) nach hinten
    let bett = new THREE.GridHelper(256, 25.6, dunkel ? 0x2b3a4f : 0xcbd5e1, dunkel ? 0x17202e : 0xe2e8f0);
    bett.position.set(128, 0, -128);
    scene.add(bett);
    const themeObs = typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          const d = istDunkel();
          scene.background = new THREE.Color(d ? "#0d1219" : "#eef2f6");
          scene.remove(bett);
          bett.geometry.dispose();
          (bett.material as THREE.Material).dispose();
          bett = new THREE.GridHelper(256, 25.6, d ? 0x2b3a4f : 0xcbd5e1, d ? 0x17202e : 0xe2e8f0);
          bett.position.set(128, 0, -128);
          scene.add(bett);
          renderer.render(scene, camera);
        })
      : null;
    themeObs?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const gruppe = new THREE.Group();
    gruppe.rotation.x = -Math.PI / 2; // Modell: z nach oben, y nach hinten
    scene.add(gruppe);
    const messGruppe = new THREE.Group();
    scene.add(messGruppe);
    const hoverGruppe = new THREE.Group();
    scene.add(hoverGruppe);
    const vorschauGruppe = new THREE.Group();
    vorschauGruppe.rotation.x = -Math.PI / 2;
    scene.add(vorschauGruppe);
    const ebene = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6); // ohne Schnitt: alles bleibt sichtbar
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(60, 10, -40);
    const zeichnen = () => renderer.render(scene, camera);
    controls.addEventListener("change", zeichnen);
    szene.current = { renderer, scene, camera, controls, gruppe, messGruppe, hoverGruppe, vorschauGruppe, ebene, zeichnen };
    const beobachter = new ResizeObserver(() => {
      const b = el.clientWidth || 600;
      const aktHoehe = Math.max(120, el.clientHeight || hoehe);
      renderer.setSize(b, aktHoehe);
      camera.aspect = b / aktHoehe;
      camera.updateProjectionMatrix();
      zeichnen();
    });
    beobachter.observe(el);
    zeichnen();
    return () => {
      themeObs?.disconnect();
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
      const kanten = new THREE.LineSegments(new THREE.EdgesGeometry(flach, 24), new THREE.LineBasicMaterial({ color: 0x162235, clippingPlanes: [s.ebene] }));
      const teilGruppe = new THREE.Group();
      teilGruppe.userData.teil = i;
      teilGruppe.add(mesh, innen, kanten);
      teilGruppe.position.x = dx[i];
      s.gruppe.add(teilGruppe);
    });
    if (netze.length) {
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
      if (!s || !start) return;
      if (!messModusRef.current && !onFlaecheRef.current && !onKanteRef.current) return;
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
      const teilIndex = Number((treffer.object.parent as THREE.Object3D).userData.teil ?? 0);
      const versatz = (treffer.object.parent as THREE.Object3D).position.x;

      if (!messModusRef.current) {
        const modellPunkt = szeneZuModell([treffer.point.x, treffer.point.y, treffer.point.z], versatz);
        if ((kanteModusRef.current || e.shiftKey) && onKanteRef.current) {
          const box = new THREE.Box3().setFromObject(treffer.object);
          const zMitte = (box.min.y + box.max.y) / 2; // Szenen-Y entspricht Modell-Z
          const lage: "oben" | "unten" = treffer.point.y >= zMitte ? "oben" : "unten";
          setAuswahlInfo(`Kante „${lage}“ gewählt (z ${modellPunkt[2]} mm).`);
          onKanteRef.current(lage);
          return;
        }
        if (onFlaecheRef.current) {
          const nm = new THREE.Matrix3().getNormalMatrix(treffer.object.matrixWorld);
          const n = treffer.face.normal.clone().applyMatrix3(nm).normalize();
          const [nx, ny, nz] = [n.x, -n.z, n.y];
          const ax = Math.abs(nx);
          const ay = Math.abs(ny);
          const az = Math.abs(nz);
          const flaeche: Flaeche3D =
            az >= ax && az >= ay ? (nz >= 0 ? "oben" : "unten") : ay >= ax ? (ny >= 0 ? "hinten" : "vorne") : nx >= 0 ? "rechts" : "links";
          setAuswahlInfo(`Fläche „${flaeche}“ gewählt (${modellPunkt[0]} / ${modellPunkt[1]} / ${modellPunkt[2]} mm).`);
          onFlaecheRef.current(flaeche, modellPunkt);
        }
        return;
      }

      const geo = (treffer.object as THREE.Mesh).geometry;
      const pos = geo.getAttribute("position");
      const ecken: Vek[] = [treffer.face.a, treffer.face.b, treffer.face.c].map((k) => {
        const v = new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(treffer.object.matrixWorld);
        return [v.x, v.y, v.z] as Vek;
      });
      const gefangen = fangen([treffer.point.x, treffer.point.y, treffer.point.z], ecken, 2);
      const neu = { szene: gefangen.punkt, modell: szeneZuModell(gefangen.punkt, versatz), teil: teilIndex };
      setMessPunkte((alt) => (alt.length === 1 && alt[0].teil === teilIndex ? [...alt, neu] : [neu]));
    };
    const bewegen = (e: PointerEvent) => {
      const s = szene.current;
      if (!s || messModusRef.current || (!onFlaecheRef.current && !onKanteRef.current)) return;
      if (e.buttons !== 0) return;
      const rect = s.renderer.domElement.getBoundingClientRect();
      const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const strahl = new THREE.Raycaster();
      strahl.setFromCamera(mausPos, s.camera);
      const treffer = strahl
        .intersectObjects(s.gruppe.children.filter((o) => o.visible), true)
        .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
        .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
      s.hoverGruppe.clear();
      if (!treffer || !treffer.face) {
        s.renderer.domElement.style.cursor = "grab";
        s.zeichnen();
        return;
      }
      s.renderer.domElement.style.cursor = "crosshair";
      const nm = new THREE.Matrix3().getNormalMatrix(treffer.object.matrixWorld);
      const n = treffer.face.normal.clone().applyMatrix3(nm).normalize();
      const scheibe = new THREE.Mesh(
        new THREE.CircleGeometry(3.2, 20),
        new THREE.MeshBasicMaterial({ color: kanteModusRef.current ? 0xf59e0b : 0x00b7ed, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthTest: false }),
      );
      scheibe.position.copy(treffer.point).addScaledVector(n, 0.15);
      scheibe.lookAt(treffer.point.clone().add(n));
      scheibe.renderOrder = 8;
      s.hoverGruppe.add(scheibe);
      s.zeichnen();
    };
    el.addEventListener("pointerdown", runter);
    el.addEventListener("pointermove", bewegen);
    el.addEventListener("pointerup", hoch);
    return () => {
      el.removeEventListener("pointerdown", runter);
      el.removeEventListener("pointermove", bewegen);
      el.removeEventListener("pointerup", hoch);
    };
  }, [offen]);

  // Berechnen nach kurzer Pause
  useEffect(() => {
    if (!offen) return;
    const p = projekt as { eigene?: Array<{ formen?: Array<{ loch?: boolean }>; profil?: unknown[] }> };
    if (!modus && Array.isArray(p?.eigene)) {
      const hatInhalt = p.eigene.some((t) => (t.formen ?? []).some((f) => !f.loch) || (t.profil ?? []).length > 0);
      if (!hatInhalt) {
        setNetze([]);
        setFehler([]);
        setHinweise([]);
        setStatus("leer");
        return;
      }
    }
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
      } catch (err) {
        if (nr !== zaehler.current) return;
        const meldung = err instanceof TypeError ? "Der Dienst antwortet nicht." : err instanceof Error ? err.message : "Die Vorschau ist fehlgeschlagen.";
        setFehler([meldung]);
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
      oben: [mitte.x, mitte.y + r, mitte.z + 0.001],
      vorne: [mitte.x, mitte.y, mitte.z + r],
      hinten: [mitte.x, mitte.y, mitte.z - r],
      links: [mitte.x - r, mitte.y, mitte.z],
      rechts: [mitte.x + r, mitte.y, mitte.z],
    }[b] as [number, number, number];
    s.controls.target.copy(mitte);
    s.camera.position.set(...pos);
    s.controls.update();
    s.zeichnen();
  }, []);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    s.vorschauGruppe.clear();
    if (!bohrVorschau || bohrVorschau.d <= 0) {
      s.zeichnen();
      return;
    }
    const zyl = new THREE.Mesh(
      new THREE.CylinderGeometry(bohrVorschau.d / 2, bohrVorschau.d / 2, Math.max(2, bohrVorschau.tiefe), 24),
      new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.48, depthTest: false }),
    );
    if (bohrVorschau.flaeche === "oben" || bohrVorschau.flaeche === "unten") {
      zyl.rotation.x = Math.PI / 2;
    } else if (bohrVorschau.flaeche === "links" || bohrVorschau.flaeche === "rechts") {
      zyl.rotation.z = Math.PI / 2;
    }
    zyl.position.set(bohrVorschau.x, bohrVorschau.y, bohrVorschau.z);
    zyl.renderOrder = 9;
    s.vorschauGruppe.add(zyl);
    s.zeichnen();
  }, [bohrVorschau, offen]);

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
  useEffect(() => {
    onStatusInfo?.({ status, volumenCm3: Math.round(gesamt / 100) / 10 });
  }, [status, gesamt, onStatusInfo]);
  // Druckausrichtung je Körper (rechnet auf dem Netz, nur nach neuer Geometrie)
  const ausrichtungen: Empfehlung[] = useMemo(() => netze.map((n) => empfehlung(n)), [netze]);
  const messung: Messung | null = messPunkte.length === 2 ? messen(messPunkte[0].modell, messPunkte[1].modell) : null;

  return (
    <div className="ansicht3d" data-testid="ansicht3d">
      <div className="buehne-wrap">
        {keinWebGL && <p className="hinweis">Diese Oberfläche kann kein WebGL darstellen. Die 3D-Ansicht ist nicht verfügbar.</p>}
        <div ref={host} className="buehne" style={{ opacity: status === "rechnet" ? 0.75 : 1 }} data-testid="ansicht3d-buehne" />
        <div className="overlay-oben-links">
          <span className="overlay-badge">
            {titel} · <span data-testid="ansicht3d-status">{status === "rechnet" ? "rechnet …" : status === "fertig" ? "aktuell" : status === "fehler" ? "nicht möglich" : "leer"}</span>
          </span>
          {auswahlInfo && !messModus && (
            <span className="overlay-badge overlay-akzent" data-testid="ansicht3d-auswahl">{auswahlInfo}</span>
          )}
          {status === "leer" && (
            <span className="overlay-badge" data-testid="ansicht3d-leer">Leeres Bauteil – Grundkörper hinzufügen</span>
          )}
        </div>
        <AnsichtenWuerfel onBlick={blick} />
        <div className="overlay-unten-links" data-testid="ansicht3d-werkzeuge">
          <label className="overlay-feld">
            Schnitt
            <select data-testid="schnitt-achse" value={schnittAchse} onChange={(e) => setSchnittAchse(e.target.value as Achse | "aus")}>
              <option value="aus">aus</option>
              <option value="z">Z (Höhe)</option>
              <option value="x">X (quer)</option>
              <option value="y">Y (längs)</option>
            </select>
          </label>
          {schnittAchse !== "aus" && (
            <>
              <input data-testid="schnitt-pos" type="range" min={0} max={1000} value={Math.round(schnittAnteil * 1000)} onChange={(e) => setSchnittAnteil(Number(e.target.value) / 1000)} aria-label="Schnittposition" />
              <span className="leise" data-testid="schnitt-mm">{schnittMm ? `${schnittMm.pos} mm` : ""}</span>
              <button type="button" data-testid="schnitt-umkehren" onClick={() => setSchnittUmkehr(!schnittUmkehr)}>
                Seite wechseln
              </button>
            </>
          )}
          <label className="check">
            <input type="checkbox" data-testid="messen-an" checked={messModus} onChange={(e) => { setMessModus(e.target.checked); if (e.target.checked) setKanteModus(false); setMessPunkte([]); }} />
            Messen
          </label>
          {onKanteKlick && (
            <label className="check">
              <input type="checkbox" data-testid="kante-waehlen-3d" checked={kanteModus} onChange={(e) => { setKanteModus(e.target.checked); if (e.target.checked) setMessModus(false); }} />
              Kante
            </label>
          )}
          {messPunkte.length > 0 && (
            <button type="button" data-testid="messen-loeschen" onClick={() => setMessPunkte([])}>
              Löschen
            </button>
          )}
        </div>
      </div>
      {(messModus || fehler.length > 0 || (netze.length > 0 && status !== "fehler") || hinweise.length > 0) && (
        <div className="ansicht3d-fuss">
          {messModus && (
            <p className="leise" data-testid="messen-info">
              {messung
                ? `Abstand ${messung.abstand} mm · Δx ${messung.dx} · Δy ${messung.dy} · Δz ${messung.dz} mm · Neigung ${messung.steigung}°`
                : messPunkte.length === 1
                  ? `Punkt 1: x ${messPunkte[0].modell[0]}, y ${messPunkte[0].modell[1]}, z ${messPunkte[0].modell[2]} mm. Zweiten Punkt anklicken.`
                  : "Zwei Punkte am Modell anklicken."}
            </p>
          )}
          {fehler.length > 0 && (
            <ul className="fehlerliste" data-testid="ansicht3d-fehler">
              {fehler.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          )}
          {netze.length > 0 && status !== "fehler" && (
            <p className="leise" data-testid="ansicht3d-info">
              {netze.map((n) => `${n.name}: ${Math.round((n.bbox_mm[3] - n.bbox_mm[0]) * 10) / 10} × ${Math.round((n.bbox_mm[4] - n.bbox_mm[1]) * 10) / 10} × ${Math.round((n.bbox_mm[5] - n.bbox_mm[2]) * 10) / 10} mm`).join(" · ")}
              {" · "}Volumen {Math.round(gesamt / 100) / 10} cm³
            </p>
          )}
          {netze.length > 1 && <fieldset><legend>Teile · {umfang}</legend>
            {netze.map((n, i) => <label key={i} className="check"><input type="checkbox" checked={!versteckt.includes(`${n.teil}:${n.name}`)} onChange={(e) => setVersteckt((alt) => e.target.checked ? alt.filter((x) => x !== `${n.teil}:${n.name}`) : [...alt, `${n.teil}:${n.name}`])} />{n.name}</label>)}
          </fieldset>}
          {ausrichtungen.length > 0 && status !== "fehler" && (
            <details className="ausrichtung" data-testid="ausrichtung">
              <summary>
                Druckausrichtung:{" "}
                <span className="leise" data-testid="ausrichtung-kurz">
                  {ausrichtungen.every((e) => e.bereitsBeste) ? "gezeichnete Lage ist gut" : "andere Lage wäre besser"}
                </span>
              </summary>
              {ausrichtungen.map((e, i) => (
                <div key={i} data-testid={`ausrichtung-${i}`}>
                  <p className="leise">
                    <strong>{netze[i].name}:</strong> {e.text}
                  </p>
                </div>
              ))}
            </details>
          )}
          {hinweise.map((h, i) => (
            <p key={i} className="hinweis" data-testid="ansicht3d-hinweis">{h}</p>
          ))}
        </div>
      )}
    </div>
  );
}
