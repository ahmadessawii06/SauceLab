import * as THREE from 'three';
import { approach, Bottle, createRenderer, disposeScene, loadBottle, loadPhoto, photoSprite, runWhileVisible, sauceMaterial, SauceStrand, smooth, span } from './core';
import { bottleUrl, garnishUrl, type Garnish } from './flavors';

const mix = THREE.MathUtils.lerp;
const eased = (value: number, from: number, to: number) => smooth(span(value, from, to));

/** Story progress at which each beat begins: title, pour, season, stir, finale. */
export const beats = [0, 0.13, 0.46, 0.66, 0.87] as const;
const backdrops = ['#ffc48a', '#7d0c1c', '#1f5a43', '#a52a0c', '#ffd84f'].map((color) => new THREE.Color(color));

const BOWL_Y = -1.95;
const falling: readonly { name: Garnish; x: number; z: number; size: number; at: number; spin: number }[] = [
  { name: 'garlic', x: -0.45, z: 0.25, size: 0.95, at: 0.46, spin: 2.2 },
  { name: 'tomato', x: 0.5, z: 0.1, size: 0.95, at: 0.49, spin: -2.8 },
  { name: 'lemon', x: -0.15, z: 0.45, size: 0.9, at: 0.525, spin: 1.7 },
  { name: 'basil', x: 0.3, z: 0.35, size: 0.95, at: 0.56, spin: -2 },
];
const PEPPER = 34;

function bowlGeometry() {
  // Outer wall, rounded lip, then the inner wall.
  const profile = [[0, 0], [0.62, 0], [0.66, 0.07], [0.95, 0.28], [1.28, 0.66], [1.46, 1.08], [1.49, 1.13], [1.46, 1.16], [1.41, 1.12], [1.2, 0.7], [0.85, 0.33], [0.4, 0.17], [0, 0.14]];
  const curve = new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.LatheGeometry(curve.getPoints(90).map((point) => new THREE.Vector2(Math.max(0, point.x), point.y)), 96);
}

/** The sauce surface: a polar grid whose spiral ridges deepen while stirring. */
class SaucePool extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> {
  private static readonly RINGS = 44;
  private static readonly SIDES = 96;
  constructor(material: THREE.MeshPhysicalMaterial) {
    super(new THREE.RingGeometry(0.0001, 1, SaucePool.SIDES, SaucePool.RINGS).rotateX(-Math.PI / 2), material);
  }
  update(radius: number, swirl: number, turn: number, time: number) {
    const position = this.geometry.getAttribute('position');
    const stride = SaucePool.SIDES + 1;
    for (let ring = 0; ring <= SaucePool.RINGS; ring++) for (let side = 0; side < stride; side++) {
      const r = ring / SaucePool.RINGS, angle = side / SaucePool.SIDES * Math.PI * 2;
      const calm = smooth(span(1 - r, 0, 0.18)) * smooth(span(r, 0, 0.12));
      const ridge = Math.sin(angle * 2 + r * 13 - turn * 2);
      const height = calm * (swirl * 0.085 * ridge + 0.007 * Math.sin(r * 18 - time * 3)) - swirl * 0.13 * (1 - r) ** 2;
      position.setXYZ(ring * stride + side, Math.cos(angle) * r * radius, height, -Math.sin(angle) * r * radius);
    }
    position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

export class StoryScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private readonly target = new THREE.Vector3();
  private readonly hero = new Bottle();
  private readonly guests = [new Bottle(), new Bottle()] as const;
  private readonly bowl = new THREE.Group();
  private readonly sauce = sauceMaterial('#a81408');
  private readonly pool = new SaucePool(this.sauce);
  private readonly stream = new SauceStrand(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.17, 0.62, 0), new THREE.Vector3(0.03, 0.44, 0.03), new THREE.Vector3(-0.06, 0.02, 0.07), new THREE.Vector3(-0.09, -0.7, 0.1), new THREE.Vector3(-0.09, -1.6, 0.1),
  ]), this.sauce, (t, time) => mix(0.13, 0.075, t) + 0.012 * Math.sin(t * 16 - time * 9), 90);
  private readonly pepper = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#2b1712', roughness: 0.75 }), PEPPER);
  private readonly seeds = Array.from({ length: PEPPER }, (_, i) => {
    const random = (n: number) => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); };
    return { angle: random(12.98) * 6.283, radius: 0.18 + Math.sqrt(random(78.2)) * 0.72, at: 0.47 + random(37.7) * 0.12, size: 0.026 + random(93.9) * 0.02 };
  });
  private sprites: THREE.Mesh[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly red = new THREE.Color('#a81408');
  private readonly blended = new THREE.Color('#d1480f');
  private readonly backdrop = new THREE.Color();
  private readonly gpu: ReturnType<typeof createRenderer>;
  private readonly cleanups: (() => void)[] = [];
  private progress: number;
  private wide = 1;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly read: () => number, private readonly paint: (backdrop: string) => void) {
    this.gpu = createRenderer(canvas);
    this.progress = read();
    this.scene.environment = this.gpu.environment.texture;
    this.sauce.envMapIntensity = 0.5;
    const ceramic = new THREE.MeshPhysicalMaterial({ color: '#d9c3a0', roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.12, envMapIntensity: 0.3, side: THREE.DoubleSide });
    this.bowl.add(new THREE.Mesh(bowlGeometry(), ceramic), this.pool, this.pepper);
    this.pool.frustumCulled = this.pepper.frustumCulled = false;
    const lamp = new THREE.DirectionalLight('#fff1dc', 1.25);
    lamp.position.set(-4, 6, 3.5);
    this.scene.add(lamp, this.hero, ...this.guests, this.bowl, this.stream);
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(canvas);
    this.resize();
    this.cleanups.push(() => resize.disconnect());
  }

  async start() {
    const [hero, left, right, ...photos] = await Promise.all([loadBottle(bottleUrl('hot-chili')), loadBottle(bottleUrl('mustard')), loadBottle(bottleUrl('thousand-island')), ...falling.map(({ name }) => loadPhoto(garnishUrl[name]))] as const);
    this.hero.wear(hero);
    this.guests[0].wear(left);
    this.guests[1].wear(right);
    this.sprites = (photos as THREE.Texture[]).map((photo, i) => {
      const sprite = photoSprite(photo, falling[i]!.size);
      sprite.renderOrder = 2;
      this.scene.add(sprite);
      return sprite;
    });
    this.cleanups.push(runWhileVisible(this.canvas, (dt, time) => this.frame(dt, time)));
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.gpu.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Step back on narrow screens so the bowl and tilted bottle still fit.
    this.wide = Math.min(1, this.camera.aspect / 0.95);
    this.camera.updateProjectionMatrix();
  }

  private frame(dt: number, time: number) {
    const p = this.progress = approach(this.progress, this.read(), 7, dt);
    const lift = eased(p, 0.1, 0.24), leave = eased(p, 0.42, 0.52), finale = eased(p, 0.86, 0.97);
    const overhead = eased(p, 0.62, 0.73) * (1 - eased(p, 0.83, 0.92));

    // The bottle tips over the bowl, pours, and leaves the way it came.
    this.hero.visible = p < 0.54;
    this.hero.position.set(mix(0, 1.2, lift) + leave * 4, mix(-0.72, 1.35, lift) + leave * 2.4 + Math.sin(time * 1.1) * 0.03 * (1 - lift), 0);
    this.hero.rotation.set(0, (1 - lift) * (Math.sin(time * 0.6) * 0.22 + p * 3), mix(-0.06, 2.22, lift) - leave * 0.9);

    this.hero.scale.setScalar(mix(0.84, 0.74, lift));

    const bowlY = mix(-5.4, BOWL_Y, eased(p, 0.12, 0.25));
    this.bowl.visible = p > 0.12;
    this.bowl.position.y = bowlY;
    this.stream.update(eased(p, 0.4, 0.455), eased(p, 0.235, 0.29), time);

    const fill = eased(p, 0.27, 0.45), swirl = eased(p, 0.64, 0.74) * mix(1, 0.72, finale);
    const turn = p * 34 + time * 0.35 * swirl;
    const level = mix(0.2, 0.83, fill);
    this.pool.visible = p > 0.265;
    this.pool.position.y = level;
    this.pool.update(mix(0.32, 1.27, Math.sqrt(fill)), swirl, turn, time);
    this.sauce.color.lerpColors(this.red, this.blended, eased(p, 0.64, 0.84));

    falling.forEach(({ x, z, at, spin }, i) => {
      const sprite = this.sprites[i]!, fall = span(p, at, at + 0.075);
      sprite.visible = fall > 0 && fall < 1;
      // Depth testing hides each piece as it sinks below the opaque sauce.
      sprite.position.set(x, mix(4.2, bowlY + level - 0.75, fall ** 1.35), z);
      sprite.rotation.set(0, Math.sin(fall * 3) * 0.4, (1 - fall) * spin);
    });
    this.seeds.forEach(({ angle, radius, at, size }, i) => {
      const fall = span(p, at, at + 0.06), around = angle + (turn - 0.64 * 34) * swirl * (1.25 - radius) * 0.5;
      this.dummy.position.set(Math.cos(around) * radius, mix(6, level + 0.012, fall ** 1.3), Math.sin(around) * radius);
      this.dummy.scale.setScalar(fall > 0 ? size : 0);
      this.dummy.updateMatrix();
      this.pepper.setMatrixAt(i, this.dummy.matrix);
    });
    this.pepper.instanceMatrix.needsUpdate = true;

    this.guests.forEach((guest, i) => {
      const side = i ? 1 : -1;
      guest.visible = finale > 0;
      guest.scale.setScalar(0.82);
      guest.position.set(side * mix(3.4, 1.28, finale), mix(-4.5, -0.62, finale) + Math.sin(time + i) * 0.03, -1.35);
      guest.rotation.set(0, side * (-0.3 + (1 - finale) * -0.9) + Math.sin(time * 0.6 + i) * 0.08, side * -0.1);
    });

    const distance = 9.8 / this.wide;
    const pitch = mix(mix(0.05, 0.3, lift), 1.02, overhead);
    this.target.set(0, mix(mix(-0.25, 0.08, lift), -1.15, overhead) - (1 - this.wide) * 0.8, 0);
    const reach = mix(distance, distance * 0.74, overhead);
    this.camera.position.set(0, this.target.y + Math.sin(pitch) * reach, Math.cos(pitch) * reach);
    this.camera.lookAt(this.target);

    let stage = 0;
    beats.forEach((start, i) => { if (i) stage += eased(p, start - 0.035, start + 0.035); });
    const from = Math.min(beats.length - 2, Math.floor(stage));
    this.paint(`#${this.backdrop.lerpColors(backdrops[from]!, backdrops[from + 1]!, stage - from).getHexString()}`);
    this.gpu.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const cleanup of this.cleanups) cleanup();
    disposeScene(this.scene, this.gpu.renderer, this.gpu.environment);
  }
}
