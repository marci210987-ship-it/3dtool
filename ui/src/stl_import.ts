import { MASS_MIN_MM } from "./masspruefung";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { bereinigen, neuesTeil, type Eigenteil, type MeshStlDaten } from "./zeichnen";

function bytesZuBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * Liest eine binäre oder ASCII-STL-Datei über Three.js STLLoader,
 * prüft auf gültige Dreiecke und normalisiert den lokalen Ursprung auf (0, 0, 0)
 * bei Erhalt der Originalabmessungen in Millimetern.
 */
export function leseStlBuffer(buffer: ArrayBuffer, dateiname?: string): MeshStlDaten {
  if (!buffer || buffer.byteLength < 15) {
    throw new Error("Die STL-Datei ist leer oder beschädigt.");
  }
  let geo: THREE.BufferGeometry;
  try {
    geo = new STLLoader().parse(buffer);
  } catch {
    throw new Error("Die Datei ist keine gültige ASCII- oder binäre STL-Datei.");
  }
  const pos = geo.getAttribute("position");
  if (!pos || pos.count < 3 || pos.count % 3 !== 0) {
    geo.dispose();
    throw new Error("Die STL-Datei enthält keine gültigen Dreiecke.");
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      geo.dispose();
      throw new Error("Die STL-Datei enthält ungültige Koordinaten.");
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const breite = bereinigen(maxX - minX);
  const tiefe = bereinigen(maxY - minY);
  const hoehe = bereinigen(maxZ - minZ);
  if (breite < MASS_MIN_MM || tiefe < MASS_MIN_MM || hoehe < MASS_MIN_MM) {
    geo.dispose();
    throw new Error("Das STL-Modell hat keine gültigen 3D-Abmessungen (mindestens 0,05 mm je Achse).");
  }

  const dreiecke = pos.count / 3;
  const bin = new ArrayBuffer(84 + dreiecke * 50);
  const view = new DataView(bin);
  const titel = "CAD Studio STL-Import";
  for (let i = 0; i < titel.length; i += 1) view.setUint8(i, titel.charCodeAt(i));
  view.setUint32(80, dreiecke, true);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  let offset = 84;
  for (let t = 0; t < dreiecke; t += 1) {
    const i0 = t * 3;
    a.set(pos.getX(i0) - minX, pos.getY(i0) - minY, pos.getZ(i0) - minZ);
    b.set(pos.getX(i0 + 1) - minX, pos.getY(i0 + 1) - minY, pos.getZ(i0 + 1) - minZ);
    c.set(pos.getX(i0 + 2) - minX, pos.getY(i0 + 2) - minY, pos.getZ(i0 + 2) - minZ);
    cb.subVectors(c, b);
    ab.subVectors(a, b);
    cb.cross(ab).normalize();

    view.setFloat32(offset, cb.x, true);
    view.setFloat32(offset + 4, cb.y, true);
    view.setFloat32(offset + 8, cb.z, true);
    view.setFloat32(offset + 12, a.x, true);
    view.setFloat32(offset + 16, a.y, true);
    view.setFloat32(offset + 20, a.z, true);
    view.setFloat32(offset + 24, b.x, true);
    view.setFloat32(offset + 28, b.y, true);
    view.setFloat32(offset + 32, b.z, true);
    view.setFloat32(offset + 36, c.x, true);
    view.setFloat32(offset + 40, c.y, true);
    view.setFloat32(offset + 44, c.z, true);
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }
  geo.dispose();

  return {
    dateiname,
    stl_b64: bytesZuBase64(new Uint8Array(bin)),
    bbox_mm: [0, 0, 0, breite, tiefe, hoehe],
    dreiecke,
    skala: [1, 1, 1],
  };
}

export function stlZuEigenteil(stl: MeshStlDaten, vorhandene: Eigenteil[], dateiname?: string): Eigenteil {
  const basis = neuesTeil(vorhandene);
  const nameBereinigt = (dateiname || stl.dateiname || "").replace(/\.stl$/i, "").trim();
  return {
    ...basis,
    name: nameBereinigt || basis.name,
    hoehe_mm: Math.max(MASS_MIN_MM, bereinigen(stl.bbox_mm[5] - stl.bbox_mm[2])),
    formen: [],
    mesh_stl: stl,
    x_mm: 0,
    y_mm: 0,
    z_mm: 0,
    drehung: 0,
  };
}
