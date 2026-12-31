import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const smooth = (value: number) => { const t = clamp01(value); return t * t * (3 - 2 * t); };
export const span = (value: number, from: number, to: number) => clamp01((value - from) / (to - from));
/** Frame-rate independent easing towards a target. */
export const approach = (current: number, target: number, rate: number, dt: number) => target + (current - target) * Math.exp(-rate * dt);

export function createRenderer(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setClearColor(0, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.03);
  room.dispose();
  pmrem.dispose();
  return { renderer, environment };
}

/** Wet, glossy sauce. The colour is illustrative and never derived from measurements. */
export function sauceMaterial(color: string) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, specularIntensity: 0.35, clearcoat: 0.75, clearcoatRoughness: 0.05, envMapIntensity: 0.8 });
}

export async function loadPhoto(url: string) {
  const texture = await new THREE.TextureLoader().loadAsync(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export const BOTTLE_HEIGHT = 3.7;
const ROWS = 150;
const COLUMNS = 28;

/**
 * Gives the original front photograph real volume. Each image row is wrapped on an
 * elliptical section as wide as the bottle in that row, so the front view is the
 * untouched photo and turning the bottle reveals depth. The far half repeats the photo
 * and only closes the silhouette: keep rotations moderate, as no back photo exists.
 */
export async function loadBottle(url: string) {
  const texture = await loadPhoto(url);
  const image = texture.image as HTMLImageElement;
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;
  const edges = Array.from({ length: height }, (_, y) => {
    // Walk outwards from the middle so stray pixels beside the bottle are ignored.
    const solid = (x: number) => pixels[(y * width + x) * 4 + 3]! > 140;
    let left = width >> 1, right = left;
    if (!solid(left)) return null;
    while (left > 0 && solid(left - 1)) left--;
    while (right < width - 1 && solid(right + 1)) right++;
    return right - left > 40 ? { left, right } : null;
  });
  const top = edges.findIndex(Boolean) + 1;
  const bottom = edges.length - 2 - [...edges].reverse().findIndex(Boolean);
  const scale = BOTTLE_HEIGHT / (bottom - top);
  const middle = (edges[(top + bottom) >> 1]!.left + edges[(top + bottom) >> 1]!.right) / 2;

  const rings = Array.from({ length: ROWS + 1 }, (_, row) => {
    const y = Math.round(top + (bottom - top) * row / ROWS);
    const edge = edges[y] ?? edges[y - 1] ?? edges[y + 1]!;
    return { y, center: (edge.left + edge.right + 1) / 2, half: (edge.right - edge.left + 1) / 2 - 1.5 };
  });
  // Collapsed first/last rings close the cap and the base.
  const sections = [{ ...rings[0]!, half: 0.01 }, ...rings, { ...rings[ROWS]!, half: 0.01 }];
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (const { y, center, half } of sections) for (let i = 0; i <= COLUMNS * 2; i++) {
    const angle = Math.PI * i / COLUMNS;
    const x = center - Math.cos(angle) * half;
    positions.push((x - middle) * scale, (bottom - y) * scale - BOTTLE_HEIGHT / 2, Math.sin(angle) * half * scale * 0.72);
    uvs.push(x / width, 1 - (y + 0.5) / height);
  }
  const stride = COLUMNS * 2 + 1;
  for (let row = 0; row < sections.length - 1; row++) for (let i = 0; i < COLUMNS * 2; i++) {
    const a = row * stride + i, b = a + stride;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Pixel-stepped edges would band the reflections, so blend normals between rows.
  const normal = geometry.getAttribute('normal');
  const source = Float32Array.from(normal.array);
  for (let row = 0; row < sections.length; row++) for (let i = 0; i < stride; i++) {
    const sum = [0, 0, 0];
    for (let near = Math.max(1, row - 6); near <= Math.min(sections.length - 2, row + 6); near++)
      for (let axis = 0; axis < 3; axis++) sum[axis]! += source[(near * stride + i) * 3 + axis]!;
    const length = Math.hypot(...sum) || 1;
    normal.setXYZ(row * stride + i, sum[0]! / length, sum[1]! / length, sum[2]! / length);
  }
  return { texture, geometry };
}

/** Photograph plus a light-only layer whose reflections travel as the bottle turns. */
export class Bottle extends THREE.Group {
  private photo = new THREE.MeshBasicMaterial({ toneMapped: false });
  private gloss = new THREE.MeshPhysicalMaterial({ color: 0, roughness: 0.3, transparent: true, blending: THREE.AdditiveBlending, envMapIntensity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  private body = new THREE.Mesh(new THREE.BufferGeometry(), this.photo);
  private shine = new THREE.Mesh(this.body.geometry, this.gloss);
  constructor() { super(); this.shine.renderOrder = 1; this.add(this.body, this.shine); }
  wear({ texture, geometry }: Awaited<ReturnType<typeof loadBottle>>) {
    this.photo.map = texture;
    this.photo.needsUpdate = true;
    this.body.geometry = this.shine.geometry = geometry;
  }
}

/** A sauce strand along a curve: tapered, softly pulsing, and drawn progressively. */
export class SauceStrand extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> {
  private readonly centers: THREE.Vector3[];
  private readonly normals: Float32Array;
  private readonly tip = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16));
  constructor(curve: THREE.Curve<THREE.Vector3>, material: THREE.MeshPhysicalMaterial, private readonly radius: (t: number, time: number) => number, private readonly segments = 220, private readonly sides = 16) {
    const geometry = new THREE.TubeGeometry(curve, segments, 1, sides);
    super(geometry, material);
    this.centers = Array.from({ length: segments + 1 }, (_, i) => curve.getPointAt(i / segments));
    this.normals = geometry.getAttribute('normal').array as Float32Array;
    this.tip.material = material;
    this.add(this.tip);
    this.frustumCulled = false;
  }
  update(from: number, to: number, time: number) {
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const array = position.array as Float32Array;
    const first = Math.floor(clamp01(from) * this.segments), last = Math.floor(clamp01(to) * this.segments);
    this.visible = last > first;
    if (!this.visible) return;
    for (let i = first; i <= last; i++) {
      const center = this.centers[i]!, r = this.radius(i / this.segments, time) * (from > 0 ? Math.sqrt(clamp01((i - first) / 7)) : 1);
      for (let j = 0; j <= this.sides; j++) {
        const k = (i * (this.sides + 1) + j) * 3;
        array[k] = center.x + this.normals[k]! * r;
        array[k + 1] = center.y + this.normals[k + 1]! * r;
        array[k + 2] = center.z + this.normals[k + 2]! * r;
      }
    }
    position.needsUpdate = true;
    this.geometry.setDrawRange(first * this.sides * 6, (last - first) * this.sides * 6);
    this.tip.position.copy(this.centers[last]!);
    this.tip.scale.setScalar(this.radius(last / this.segments, time) * (to < 1 ? 1.25 : 1));
  }
}

export function photoSprite(texture: THREE.Texture, size: number) {
  const { width, height } = texture.image as HTMLImageElement;
  const longest = Math.max(width, height);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(size * width / longest, size * height / longest),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  );
}

/** Runs only while the canvas is on screen and the tab is visible. */
export function runWhileVisible(element: Element, frame: (dt: number, time: number) => void) {
  let handle = 0, previous = 0, onScreen = true;
  const tick = (now: number) => {
    handle = requestAnimationFrame(tick);
    frame(Math.min(0.05, (now - previous) / 1000), now / 1000);
    previous = now;
  };
  const sync = () => {
    cancelAnimationFrame(handle);
    if (onScreen && !document.hidden) { previous = performance.now(); handle = requestAnimationFrame(tick); }
  };
  const observer = new IntersectionObserver(([entry]) => { onScreen = entry!.isIntersecting; sync(); });
  observer.observe(element);
  document.addEventListener('visibilitychange', sync);
  sync();
  return () => { cancelAnimationFrame(handle); observer.disconnect(); document.removeEventListener('visibilitychange', sync); };
}

export function disposeScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer, environment: THREE.WebGLRenderTarget) {
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    (object.geometry as THREE.BufferGeometry).dispose();
    for (const material of [object.material].flat() as THREE.Material[]) {
      if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
      material.dispose();
    }
  });
  environment.dispose();
  renderer.dispose();
}
