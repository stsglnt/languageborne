// Buildings and walls that hide the player fade out, and fade back once the player is clear. So do those that hide somebody he can
// talk to not far away: a person nobody can see is a person nobody finds.
// Rays go from the player (head, chest and feet) toward the camera; any occluder they hit fades as a whole.
import * as THREE from 'three';

const FADED = 0.24;
const SPEED = 6;

interface Faded { mats: THREE.Material[]; glow: number[]; /** unlit panes shine by their colour alone */ hue: (THREE.Color | null)[]; opacity: number; target: number; fading: boolean }

export class Occlusion {
  private roots: THREE.Object3D[] = [];
  private meshes: THREE.Mesh[] = [];
  private state = new Map<THREE.Object3D, Faded>();
  private ray = new THREE.Raycaster();

  add(root: THREE.Object3D) {
    this.roots.push(root);
    const mats: THREE.Material[] = [];
    root.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // own copies of the materials, so fading one building doesn't fade every building sharing them
      m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => mats.push(x));
      m.userData.occRoot = root;
      this.meshes.push(m);
    });
    this.state.set(root, { mats, glow: mats.map(m => (m as THREE.MeshStandardMaterial).emissiveIntensity ?? 0), hue: mats.map(m => ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial ? (m as THREE.MeshBasicMaterial).color.clone() : null)), opacity: 1, target: 1, fading: false });
  }

  clear() { this.roots = []; this.meshes = []; this.state.clear(); }

  /** `people`: who is near enough to be looked for */
  update(dt: number, player: THREE.Vector3, camera: THREE.Camera, people: THREE.Vector3[] = []) {
    for (const s of this.state.values()) s.target = 1;
    const camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);
    const seen = [0.3, 1.0, 1.7].map(h => player.clone().setY(player.y + h));
    for (const p of people) seen.push(p.clone().setY(p.y + 1.2));
    for (const from of seen) {
      const dir = camPos.clone().sub(from);
      const far = dir.length();
      this.ray.set(from, dir.normalize());
      this.ray.far = far;
      for (const hit of this.ray.intersectObjects(this.meshes, false)) {
        const st = this.state.get(hit.object.userData.occRoot);
        // (many layers behind one another need to be clearer each: `faded` on the prop)
        if (st) st.target = hit.object.userData.occRoot.userData.faded ?? FADED;
      }
    }
    for (const s of this.state.values()) {
      if (Math.abs(s.opacity - s.target) < 0.001) continue;
      s.opacity += (s.target - s.opacity) * Math.min(1, dt * SPEED);
      if (Math.abs(s.opacity - s.target) < 0.01) s.opacity = s.target;
      const fading = s.opacity < 0.999;
      const changed = fading !== s.fading;
      s.fading = fading;
      s.mats.forEach((m, i) => {
        m.opacity = s.opacity;
        // lit windows dim with the walls, or they'd hang in the air
        if ('emissiveIntensity' in m) (m as THREE.MeshStandardMaterial).emissiveIntensity = s.glow[i] * s.opacity;
        if (s.hue[i]) (m as THREE.MeshBasicMaterial).color.copy(s.hue[i]!).multiplyScalar(s.opacity);
        if (!changed) return;
        // switching to and from transparent needs a shader rebuild: only on the switch, not every frame
        m.transparent = fading;
        m.depthWrite = !fading;
        m.needsUpdate = true;
      });
    }
  }
}
