// The inside of Pan Bogdan's tram. On the street a tram is a closed box with lit windows (props.ts); for the ride
// (game/tramride.ts) this one takes its place: the same size and colours, with glass one can see through, seats and a cab.
import * as THREE from 'three';

/** metres: the floor above the street, a seat above the floor, half the width of the gangway */
export const FLOOR = 0.5, SEAT_H = 0.45;
/** the seats' middles along the tram (its front at +x), and how far they are from its middle line */
export const ROWS = [-1.95, -0.7, 0.55, 1.8], SEAT_Z = 0.7;
/** where the driver sits, from the front end */
export const CAB = 1.15;

const paint = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...extra });

/** a tram along x, its front at +x, standing on y = 0 */
export function openTram(len: number, wid: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const red = paint(0xa8232e), cream = paint(0xe2d3b4), wood = paint(0x7a5232, { roughness: 0.5 }), dark = paint(0x222531, { metalness: 0.5 });
  const floor = paint(0x4a3a30), chrome = paint(0xb8bcc4, { metalness: 0.4, roughness: 0.55 }), leather = paint(0x5a2a24, { roughness: 0.45 });
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a0).multiplyScalar(0.85) }), tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a20).multiplyScalar(1.6) }), head = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2d0).multiplyScalar(3) });
  const glass = new THREE.MeshStandardMaterial({ color: 0xbcd0d8, transparent: true, opacity: 0.07, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide });
  const box = (w: number, hh: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m);
    b.position.set(x, y + hh / 2, z);
    b.castShadow = m !== glass && m !== lamp;
    b.receiveShadow = true;
    g.add(b);
    return b;
  };
  // the same heights as the closed one: red up to the windows, the windows, a cream band, the roof
  const sill = 0.35 + h * 0.42, top = sill + h * 0.3, roof = 0.35 + h * 0.84;
  box(len - 0.1, 0.12, wid - 0.1, floor, 0, FLOOR - 0.12, 0);
  for (const s of [-1, 1]) {
    const z = s * (wid / 2 - 0.03);
    box(len, sill - 0.35, 0.06, red, 0, 0.35, z);
    box(len - 0.1, sill - FLOOR, 0.03, wood, 0, FLOOR, z - s * 0.045);
    box(len, roof - top, 0.06, cream, 0, top, z);
    box(len - 0.1, top - sill, 0.01, glass, 0, sill, z);
    for (let x = -len / 2 + 0.6; x <= len / 2 - 0.5; x += 1.15) box(0.1, top - sill, 0.07, cream, x, sill, z);
    // the rail over the windows with its straps
    box(len - 3, 0.03, 0.03, chrome, -0.4, top + 0.02, s * 0.42);
    for (let x = -3; x <= 2.2; x += 0.65) box(0.025, 0.2, 0.03, leather, x, top - 0.18, s * 0.42);
    box(len - 2.4, 0.03, 0.12, lamp, -0.4, roof - 0.05, s * 0.5);
  }
  for (const s of [-1, 1]) {
    const x = s * (len / 2 - 0.03);
    box(0.06, sill - 0.35, wid, red, x, 0.35, 0);
    box(0.06, roof - top, wid, cream, x, top, 0);
    box(0.01, top - sill, wid - 0.1, glass, x, sill, 0);
    for (const z of [-wid / 2 + 0.05, wid / 2 - 0.05]) box(0.08, top - sill, 0.1, cream, x, sill, z);
    for (const z of [-0.7, 0.7]) {
      const l = new THREE.Mesh(new THREE.CircleGeometry(s > 0 ? 0.13 : 0.08, 16), s > 0 ? head : tail);
      l.position.set(s * (len / 2 + 0.01), 0.75, z);
      l.rotation.y = (s * Math.PI) / 2;
      g.add(l);
    }
  }
  box(len, 0.18, wid, dark, 0, roof, 0);
  box(len - 0.1, 0.02, wid - 0.1, cream, 0, roof - 0.02, 0);
  for (const x of [-len * 0.32, len * 0.32]) box(1.8, 0.35, wid * 0.8, dark, x, 0, 0);
  // the bow on the roof
  for (const [x, y, tilt] of [[0, 0, 0.6], [0.5, 0.5, -0.6]]) box(0.05, 1.1, 0.05, dark, x, roof + 0.18 + y, 0).rotation.z = tilt;
  // seats in pairs along both sides, facing forward
  for (const x of ROWS) for (const s of [-1, 1]) {
    box(0.44, 0.07, 0.8, wood, x, FLOOR + SEAT_H - 0.07, s * SEAT_Z);
    box(0.05, 0.5, 0.8, wood, x - 0.25, FLOOR + SEAT_H, s * SEAT_Z);
    box(0.04, 0.04, 0.8, chrome, x - 0.25, FLOOR + SEAT_H + 0.5, s * SEAT_Z);
    box(0.05, SEAT_H - 0.07, 0.6, dark, x, FLOOR, s * SEAT_Z);
  }
  // (none at the front: they would stand between the camera and the driver)
  for (const s of [-1, 1]) box(0.035, roof - FLOOR, 0.035, chrome, -2.6, FLOOR, s * 0.36);
  // the cab: a stool, a desk, the handle, and the red one
  const cab = len / 2 - CAB;
  box(0.4, 0.06, 0.4, leather, cab, FLOOR + SEAT_H - 0.06, 0);
  box(0.08, SEAT_H - 0.06, 0.08, dark, cab, FLOOR, 0);
  box(0.35, 0.85, wid - 0.3, dark, len / 2 - 0.3, FLOOR, 0);
  box(0.05, 0.14, 0.05, chrome, len / 2 - 0.4, FLOOR + 0.85, 0.3);
  box(0.24, 0.035, 0.035, chrome, len / 2 - 0.45, FLOOR + 0.98, 0.3);
  box(0.05, 0.22, 0.05, paint(0xd0202a, { emissive: 0x5a0408 }), len / 2 - 0.4, FLOOR + 0.85, -0.35);
  return g;
}
