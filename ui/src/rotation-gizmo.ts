import type { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import type { BufferGeometry, Material, Mesh } from "three";

/** three.js r169: TransformControls.dispose() ruft noch this.traverse() auf,
 * obwohl Controls kein Object3D mehr ist. Der zugehörige Helper enthält die Ressourcen. */
export function rotationsGizmoFreigeben(controls: TransformControls): void {
  controls.disconnect();
  const geometrien = new Set<BufferGeometry>();
  const materialien = new Set<Material>();
  controls.getHelper().traverse((obj) => {
    const mesh = obj as Mesh;
    if (mesh.geometry) geometrien.add(mesh.geometry);
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => materialien.add(m));
    else if (mesh.material) materialien.add(mesh.material);
  });
  geometrien.forEach((g) => g.dispose());
  materialien.forEach((m) => m.dispose());
}
