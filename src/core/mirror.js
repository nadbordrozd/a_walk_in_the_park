// Planar mirror for wet paths and the pond (oblique near-plane clip, blurred via mips).
import * as THREE from 'three';
export class Mirror {
  constructor(y) {
    this.y = y; this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(0);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
    this.matrix = new THREE.Matrix4(); this.uniforms = { tMirror: { value: this.rt.texture }, uMirrorM: { value: this.matrix } };
  }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(renderer, scene, cam) {
    const y = this.y, c = this.cam, p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    c.position.set(p.x, 2 * y - p.y, p.z); c.up.set(u.x, -u.y, u.z);
    c.lookAt(p.x + f.x, 2 * y - (p.y + f.y), p.z + f.z);
    c.near = cam.near; c.far = cam.far; c.projectionMatrix.copy(cam.projectionMatrix); c.updateMatrixWorld();
    this.matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y - .003).applyMatrix4(c.matrixWorldInverse), v = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    const e = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(v.x) + e[8]) / e[0], (Math.sign(v.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    v.multiplyScalar(2 / v.dot(q)); e[2] = v.x; e[6] = v.y; e[10] = v.z + 1; e[14] = v.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null);
  }
}
