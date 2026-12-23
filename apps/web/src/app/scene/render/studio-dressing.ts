import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import {
  BED_ROWS,
  BED_TOP,
  BEDS_PER_ROW,
  bedSpot,
  DIMENSIONS as D,
  floorY,
  type Plan,
} from '../plan';

/** A floor of the studio: its number, project name and colour. */
export interface StudioFloor {
  readonly floor: number;
  readonly name: string;
  readonly color: string;
}

const COLUMN = 0.34;
const BAND = 0.16;
const RAIL = 1.05;

/**
 * Turns the office into a building for studio mode: a plaza, structural
 * columns, a band in the project's colour and a glass balustrade per floor,
 * and a roof with the studio's sign. Rebuilt only when the floors or the plan's footprint change.
 */
export class StudioDressing {
  /** Everything the dressing draws. */
  readonly group = new THREE.Group();
  private shape = '';
  private readonly disposables: { dispose(): void }[] = [];

  /**
   * @param shadows - Whether parts cast and receive shadows.
   * @param title - The text on the roof sign.
   */
  constructor(
    private readonly shadows: boolean,
    private readonly title: string,
  ) {}

  /**
   * Brings the dressing in line with the plan and floors.
   *
   * @param plan - The building plan.
   * @param floors - The studio's floors, by number.
   */
  sync(plan: Plan, floors: readonly StudioFloor[]): void {
    const shape = `${String(plan.floors)}:${String(plan.length)}:${String(plan.backDepth)}:${String(plan.frontDepth)}:${floors.map((f) => `${String(f.floor)}=${f.name}${f.color}`).join(',')}`;
    if (shape === this.shape) return;
    this.shape = shape;
    this.clear();
    this.build(plan, floors);
  }

  /** Frees everything the dressing created. */
  dispose(): void {
    this.clear();
  }

  private clear(): void {
    for (const child of [...this.group.children]) {
      child.traverse((node) => {
        if (node instanceof CSS2DObject) node.element.remove();
      });
      child.removeFromParent();
    }
    for (const item of this.disposables) item.dispose();
    this.disposables.length = 0;
  }

  private material(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial(params);
    this.disposables.push(m);
    return m;
  }

  private box(
    mat: THREE.Material,
    size: [number, number, number],
    at: [number, number, number],
    shadow = true,
  ): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(...size);
    this.disposables.push(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...at);
    mesh.castShadow = shadow && this.shadows;
    mesh.receiveShadow = this.shadows;
    this.group.add(mesh);
    return mesh;
  }

  private build(plan: Plan, floors: readonly StudioFloor[]): void {
    const half = D.corridorWidth / 2;
    const back = -(half + plan.backDepth);
    const front = half + plan.frontDepth;
    const length = plan.length;
    const top = floorY(plan.floors);
    const cz = (front + back) / 2;

    // Plaza: pale paving, a lawn strip and a few trees.
    const paving = this.material({ color: 0xe3ddd2, roughness: 1 });
    const lawn = this.material({ color: 0xa9cf9a, roughness: 1 });
    this.box(paving, [length + 26, 0.1, front - back + 26], [length / 2, -0.78, cz], false);
    this.box(lawn, [length + 10, 0.06, 5], [length / 2, -0.7, front + 7], false);
    const trunk = this.material({ color: 0x8a6a4b, roughness: 0.9 });
    const crown = this.material({ color: 0x6fae7c, roughness: 0.8, flatShading: true });
    for (let x = -2; x <= length + 2; x += 6) {
      this.box(trunk, [0.18, 1.2, 0.18], [x, -0.1, front + 7]);
      const geometry = new THREE.IcosahedronGeometry(0.9, 0);
      this.disposables.push(geometry);
      const tree = new THREE.Mesh(geometry, crown);
      tree.position.set(x, 1.1, front + 7);
      tree.castShadow = this.shadows;
      this.group.add(tree);
    }

    // Columns: corners and every two bays, full height.
    const concrete = this.material({ color: 0xf2eee8, roughness: 0.85 });
    const xs = [0];
    for (let x = plan.roomWidth * 2; x < length - 1; x += plan.roomWidth * 2) xs.push(x);
    xs.push(length);
    for (const x of xs) {
      for (const z of [back, front]) {
        this.box(concrete, [COLUMN, top, COLUMN], [x, top / 2 - 0.1, z]);
      }
    }

    // Per floor: a slab edge band in the project's colour and a glass balustrade.
    const glass = this.material({
      color: 0xcfe4f2,
      roughness: 0.05,
      metalness: 0.1,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    for (let floor = 0; floor < plan.floors; floor++) {
      const y = floorY(floor);
      const info = floors.find((f) => f.floor === floor);
      const band = this.material({
        color: info?.color ?? '#c9c2b6',
        roughness: 0.6,
        emissive: new THREE.Color(info?.color ?? '#000000'),
        emissiveIntensity: info ? 0.18 : 0,
      });
      if (floor > 0) {
        this.box(band, [length + 0.5, BAND, 0.06], [length / 2, y - 0.2, front + 0.23], false);
        this.box(band, [0.06, BAND, front - back + 0.5], [-0.23, y - 0.2, cz], false);
      } else {
        this.box(band, [length + 1.3, BAND, 0.06], [length / 2, -0.45, front + 0.63], false);
      }
      const rail = new THREE.Mesh(new THREE.PlaneGeometry(length, RAIL), glass);
      this.disposables.push(rail.geometry);
      rail.position.set(length / 2, y + RAIL / 2 + 0.05, front + 0.12);
      this.group.add(rail);
    }

    // Lounges in empty room slots, so a floor with few teams still feels lived in.
    const sofa = this.material({ color: 0x8fa3b8, roughness: 0.9 });
    const rug = this.material({ color: 0xe9dcc8, roughness: 1 });
    const oak = this.material({ color: 0xc29a6b, roughness: 0.6 });
    for (let floor = 0; floor < plan.floors; floor++) {
      for (let bay = 0; bay < plan.bays; bay++) {
        for (const side of ['left', 'right'] as const) {
          if (plan.rooms.some((r) => r.floor === floor && r.bay === bay && r.side === side))
            continue;
          const depth = side === 'left' ? plan.backDepth : plan.frontDepth;
          const sign = side === 'left' ? -1 : 1;
          this.lounge(
            (bay + 1.5) * plan.roomWidth,
            floorY(floor),
            sign * (half + depth / 2),
            sign,
            { sofa, rug, oak, crown, trunk },
          );
        }
      }
    }

    // Rest areas: beds where agents sleep between runs (the old coffee corner).
    const frame = this.material({ color: 0xc8a27a, roughness: 0.7 });
    const sheet = this.material({ color: 0xfbf8f2, roughness: 0.95 });
    const blanket = this.material({ color: 0xe9d8bd, roughness: 1 });
    for (const coffee of plan.coffee) {
      for (let i = 0; i < BEDS_PER_ROW * BED_ROWS; i++) {
        const { stand } = bedSpot(coffee, i);
        const { x, y, z } = stand;
        this.box(frame, [1.95, BED_TOP - 0.12, 1.0], [x, y + (BED_TOP - 0.12) / 2 + 0.04, z]);
        this.box(sheet, [1.85, 0.1, 0.9], [x, y + BED_TOP - 0.05, z], false);
        this.box(blanket, [1.1, 0.04, 0.94], [x + 0.35, y + BED_TOP + 0.01, z], false);
        this.box(sheet, [0.32, 0.1, 0.6], [x - 0.72, y + BED_TOP + 0.04, z], false);
      }
    }

    // Roof: slab, parapet, plant units and the studio's sign.
    const roof = this.material({ color: 0xdcd5ca, roughness: 0.95 });
    this.box(roof, [length + 0.5, 0.26, front - back + 0.5], [length / 2, top - 0.13, cz]);
    this.box(concrete, [length + 0.5, 0.5, 0.12], [length / 2, top + 0.25, back - 0.2]);
    this.box(concrete, [length + 0.5, 0.5, 0.12], [length / 2, top + 0.25, front + 0.2]);
    const unit = this.material({ color: 0xa9adb8, roughness: 0.5, metalness: 0.4 });
    this.box(unit, [2.2, 0.9, 1.6], [length * 0.7, top + 0.45, back + 2]);
    this.box(unit, [1.2, 0.6, 1.2], [length * 0.85, top + 0.3, back + 2.2]);
    this.sign(length / 2, top + 1.05, front - 0.2);
  }

  private lounge(
    x: number,
    y: number,
    z: number,
    sign: number,
    m: Record<'sofa' | 'rug' | 'oak' | 'crown' | 'trunk', THREE.Material>,
  ): void {
    this.box(m.rug, [2.8, 0.02, 2.2], [x, y + 0.06, z], false);
    // An L-shaped sofa facing the corridor, a low table and two plants.
    this.box(m.sofa, [2.2, 0.42, 0.8], [x, y + 0.27, z + sign * 0.9]);
    this.box(m.sofa, [2.2, 0.5, 0.2], [x, y + 0.6, z + sign * 1.25]);
    this.box(m.sofa, [0.8, 0.42, 1.4], [x - 1.1, y + 0.27, z + sign * 0.3]);
    this.box(m.oak, [0.9, 0.06, 0.6], [x + 0.1, y + 0.4, z - sign * 0.1]);
    for (const dx of [1.5, -1.6]) {
      this.box(m.trunk, [0.32, 0.4, 0.32], [x + dx, y + 0.2, z - sign * 1]);
      const geometry = new THREE.IcosahedronGeometry(0.42, 0);
      this.disposables.push(geometry);
      const leaves = new THREE.Mesh(geometry, m.crown);
      leaves.position.set(x + dx, y + 0.8, z - sign * 1);
      leaves.castShadow = this.shadows;
      this.group.add(leaves);
    }
  }

  private sign(x: number, y: number, z: number): void {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    ctx.fillStyle = '#1f2430';
    ctx.font = '600 104px Geist, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.title.toUpperCase(), 512, 84);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    this.disposables.push(texture);
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    this.disposables.push(mat);
    const geometry = new THREE.PlaneGeometry(7.2, 1.125);
    this.disposables.push(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
  }
}
