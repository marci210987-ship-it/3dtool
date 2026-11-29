import { expect, it, vi } from "vitest";
import { PerspectiveCamera } from "three";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { rotationsGizmoFreigeben } from "./rotation-gizmo";

it("gibt den echten r169-Helper und DOM-Listener ohne traverse-Fehler frei", () => {
  const canvas = document.createElement("canvas");
  const entfernen = vi.spyOn(canvas, "removeEventListener");
  const controls = new TransformControls(new PerspectiveCamera(), canvas);
  const dispose = vi.fn();
  controls.getHelper().traverse((obj) => {
    const mesh = obj as import("three").Mesh;
    mesh.geometry?.addEventListener("dispose", dispose);
  });
  expect(() => rotationsGizmoFreigeben(controls)).not.toThrow();
  expect(entfernen).toHaveBeenCalledWith("pointerdown", expect.any(Function));
  expect(dispose).toHaveBeenCalled();
});
