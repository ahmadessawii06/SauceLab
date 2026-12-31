import * as THREE from 'three';
import { approach, Bottle, clamp01, createRenderer, disposeScene, loadBottle, loadPhoto, photoSprite, runWhileVisible, sauceMaterial, SauceStrand, smooth, span } from './core';
import { bottleUrl, flavors, garnishUrl, type FlavorId } from './flavors';

type Floater = { mesh: THREE.Mesh; home: THREE.Vector3; spin: number; phase: number };
const SPOTS = [
  { x: 2.3, y: -0.18, z: 0.5, size: 1.2, spin: -0.18 },
  { x: -2.3, y: -0.05, z: 0.6, size: 0.8, spin: 0.24 },
  { x: -1.75, y: 2.0, z: -0.6, size: 0.85, spin: -0.3 },
];
const DROPS = 26;

/** Falls in behind the neck, then crosses the front only below the printed name. */
const orbit = new THREE.CatmullRomCurve3(([
  [3.7, 3.3, -1.6], [1.75, 2.15, -1.5], [0.2, 1.25, -1.15], [-1.05, 0.55, -0.55], [-1.32, -0.25, 0.3],
  [-0.75, -0.98, 1.0], [0.25, -1.3, 1.12], [0.98, -1.42, 0.55], [1.12, -1.55, -0.3], [0.55, -1.72, -0.95], [-0.4, -1.84, -0.95], [-1.05, -1.9, -0.4], [-1.25, -1.93, 0.2],
] as const).map(([x, y, z]) => new THREE.Vector3(x, y, z)));

export class FlavorScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  private readonly rig = new THREE.Group();
  private readonly bottle = new Bottle();
  private readonly material = sauceMaterial('#a81408');
  private readonly strand = new SauceStrand(orbit, this.material, (t, time) => (0.105 + 0.045 * Math.sin(t * 23 - time * 1.5)) * smooth(span(1 - t, 0, 0.07)) + 0.03);
  private readonly drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), this.material, DROPS);
  private readonly dropSeeds = Array.from({ length: DROPS }, (_, i) => {
    const random = (n: number) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); };
    const angle = random(12.98) * Math.PI * 2, reach = 1.3 + random(78.2) * 1.7;
    return { x: Math.cos(angle) * reach, y: (random(37.7) - 0.42) * 3.5, z: -Math.abs(Math.sin(angle)) * reach * 0.7, size: 0.022 + random(93.9) ** 3 * 0.1, phase: random(4.1) * 6.3 };
  });
  private floaters: Floater[] = [];
  private bottles = new Map<FlavorId, ReturnType<typeof loadBottle>>();
  private photos = new Map<string, Promise<THREE.Texture>>();
  private pointer = { x: 0, y: 0 };
  private turn = { value: 0, target: 0 };
  private intro = 0;
  private request = 0;
  private narrow = false;
  private readonly dummy = new THREE.Object3D();
  private readonly gpu: ReturnType<typeof createRenderer>;
  private readonly cleanups: (() => void)[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.gpu = createRenderer(canvas);
    this.scene.environment = this.gpu.environment.texture;
    this.camera.position.set(0, 0.1, 9.4);
    this.drops.frustumCulled = false;
    this.rig.add(this.bottle, this.strand, this.drops);
    this.scene.add(this.rig);
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(canvas);
    this.resize();
    this.cleanups.push(() => resize.disconnect());
  }

  start() { this.cleanups.push(runWhileVisible(this.canvas, (dt, time) => this.frame(dt, time))); }

  private bottleFor(id: FlavorId) {
    let loading = this.bottles.get(id);
    if (!loading) {
      loading = loadBottle(bottleUrl(id));
      loading.catch(() => this.bottles.delete(id));
      this.bottles.set(id, loading);
    }
    return loading;
  }
  private photoFor(url: string) {
    let loading = this.photos.get(url);
    if (!loading) {
      loading = loadPhoto(url);
      loading.catch(() => this.photos.delete(url));
      this.photos.set(url, loading);
    }
    return loading;
  }
  /** Fetches a sauce ahead of time so the wave never uncovers an empty stage. */
  prepare(id: FlavorId) {
    return Promise.all([this.bottleFor(id), ...flavors[id].garnish.map((name) => this.photoFor(garnishUrl[name]))]);
  }

  async show(id: FlavorId) {
    const request = ++this.request;
    const [bottle, ...photos] = await this.prepare(id) as [Awaited<ReturnType<typeof loadBottle>>, ...THREE.Texture[]];
    if (request !== this.request) return;
    this.bottle.wear(bottle);
    this.material.color.set(flavors[id].sauce);
    for (const { mesh } of this.floaters) { this.rig.remove(mesh); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
    this.floaters = photos.map((photo, i) => {
      const spot = SPOTS[i]!, mesh = photoSprite(photo, spot.size);
      mesh.renderOrder = 2;
      this.rig.add(mesh);
      return { mesh, home: new THREE.Vector3(spot.x, spot.y, spot.z), spin: spot.spin, phase: i * 2.1 };
    });
    this.intro = 0;
    this.turn.value = -1.25;
    this.turn.target = 0;
  }

  /** Pointer position in the stage, from -1 to 1 on both axes. */
  look(x: number, y: number) { this.pointer = { x, y }; }
  /** Manual turn while dragging; limited because only front photographs exist. */
  twist(amount: number) { this.turn.target = Math.max(-0.75, Math.min(0.75, amount)); }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.gpu.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.narrow = this.camera.aspect < 1.15;
    this.camera.updateProjectionMatrix();
  }

  private frame(dt: number, time: number) {
    this.intro += dt;
    const spring = 1 - Math.exp(-5.2 * this.intro) * Math.cos(7.5 * this.intro);
    this.turn.value = approach(this.turn.value, this.turn.target, 5, dt);
    this.rig.rotation.y = approach(this.rig.rotation.y, this.pointer.x * 0.16, 4, dt);
    this.rig.rotation.x = approach(this.rig.rotation.x, this.pointer.y * 0.07, 4, dt);
    this.bottle.position.y = 2.6 * (1 - spring) + Math.sin(time * 1.1) * 0.035;
    this.bottle.rotation.set(0, this.turn.value + this.rig.rotation.y * 1.9 + Math.sin(time * 0.6) * 0.09, -0.07 + this.turn.value * 0.08);
    this.strand.update(0, smooth(span(this.intro, 0.12, 1.75)), time);

    const burst = 1 - (1 - span(this.intro, 0.2, 1.1)) ** 3;
    const tight = this.narrow ? 0.55 : 1;
    this.dropSeeds.forEach((drop, i) => {
      this.dummy.position.set(drop.x * burst * tight, drop.y * burst + Math.sin(time * 0.8 + drop.phase) * 0.06, drop.z * burst);
      this.dummy.scale.set(drop.size, drop.size * (1 + 0.12 * Math.sin(time * 2 + drop.phase)), drop.size).multiplyScalar(clamp01(burst * 1.4));
      this.dummy.updateMatrix();
      this.drops.setMatrixAt(i, this.dummy.matrix);
    });
    this.drops.instanceMatrix.needsUpdate = true;

    this.floaters.forEach(({ mesh, home, spin, phase }, i) => {
      const out = 1 - (1 - span(this.intro, 0.15 + i * 0.09, 1.15 + i * 0.09)) ** 4;
      mesh.position.set(home.x * tight * out, home.y * out + Math.sin(time * 0.75 + phase) * 0.09, home.z);
      mesh.rotation.set(this.rig.rotation.x * 2, -this.rig.rotation.y * 2.5 + Math.sin(time * 0.5 + phase) * 0.16, spin + (1 - out) * 2.4 + Math.sin(time * 0.6 + phase) * 0.07);
      mesh.scale.setScalar(Math.max(0.001, out) * (this.narrow ? 0.62 : 1));
    });
    this.gpu.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.request = -1;
    for (const cleanup of this.cleanups) cleanup();
    for (const bottle of this.bottles.values()) void bottle.then(({ geometry, texture }) => { geometry.dispose(); texture.dispose(); }, () => undefined);
    for (const photo of this.photos.values()) void photo.then((texture) => texture.dispose(), () => undefined);
    disposeScene(this.scene, this.gpu.renderer, this.gpu.environment);
  }
}
