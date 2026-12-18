import { DIMENSIONS as D, floorY, type Plan } from './plan';

/** Where the first-person visitor stands and looks. */
export interface WalkState {
  readonly x: number;
  readonly z: number;
  readonly floor: number;
  /** Turn around the vertical axis, in radians; 0 looks along +x (down the corridor). */
  readonly yaw: number;
  /** Look up (+) or down (−), in radians. */
  readonly pitch: number;
}

/** Which movement keys or buttons are held. */
export interface WalkInput {
  readonly forward: boolean;
  readonly back: boolean;
  readonly left: boolean;
  readonly right: boolean;
}

/** No movement. */
export const NO_INPUT: WalkInput = { forward: false, back: false, left: false, right: false };

/** Eye height above the floor, in metres: just over the robots and the low walls. */
export const EYE_HEIGHT = 1.45;
/** Walking speed, in metres per second. */
export const WALK_SPEED = 3.2;
/** How far the visitor may look up or down. */
export const PITCH_LIMIT = 1.2;
/** Radians turned per pixel dragged. */
export const LOOK_SENSITIVITY = 0.005;
/** How far above a floor the cutaway slices the building. */
export const CUT_ABOVE_FLOOR = 3.1;

/**
 * The height at which the building is cut away to show a floor: everything
 * above it is hidden.
 *
 * @param floor - The floor shown.
 * @returns The cut height, in metres.
 */
export function cutHeight(floor: number): number {
  return floorY(floor) + CUT_ABOVE_FLOOR;
}

/**
 * Where a visitor starts on a floor: in the lobby, looking down the corridor.
 *
 * @param floor - The floor.
 * @returns The start state.
 */
export function walkStart(floor: number): WalkState {
  return { x: 1.6, z: 0, floor, yaw: 0, pitch: -0.12 };
}

/**
 * Keeps a position inside the building's footprint.
 *
 * @param x - East–west position.
 * @param z - North–south position.
 * @param plan - The building plan.
 * @returns The position, clamped.
 */
export function clampWalk(x: number, z: number, plan: Plan): { x: number; z: number } {
  const half = D.corridorWidth / 2;
  const margin = 0.35;
  return {
    x: Math.min(plan.length - margin, Math.max(margin, x)),
    z: Math.min(half + plan.frontDepth - margin, Math.max(-(half + plan.backDepth) + margin, z)),
  };
}

/**
 * Moves the visitor for one frame.
 *
 * @param state - Where they are.
 * @param input - What is held.
 * @param dt - Seconds since the last frame.
 * @param plan - The building plan.
 * @returns Where they are now.
 */
export function stepWalk(state: WalkState, input: WalkInput, dt: number, plan: Plan): WalkState {
  const ahead = Number(input.forward) - Number(input.back);
  const side = Number(input.right) - Number(input.left);
  if (ahead === 0 && side === 0) return state;
  const length = Math.hypot(ahead, side);
  const step = (WALK_SPEED * dt) / length;
  const fx = Math.cos(state.yaw);
  const fz = Math.sin(state.yaw);
  // Right of the view direction is (−sin, cos) turned: for yaw 0 (+x), right is +z.
  const x = state.x + (fx * ahead - fz * side) * step;
  const z = state.z + (fz * ahead + fx * side) * step;
  return { ...state, ...clampWalk(x, z, plan) };
}

/**
 * Turns the view by a drag.
 *
 * @param state - Where they are.
 * @param dx - Pixels dragged right.
 * @param dy - Pixels dragged down.
 * @returns The state, looking somewhere else.
 */
export function look(state: WalkState, dx: number, dy: number): WalkState {
  return {
    ...state,
    yaw: state.yaw + dx * LOOK_SENSITIVITY,
    pitch: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, state.pitch - dy * LOOK_SENSITIVITY)),
  };
}

/**
 * The movement a key controls.
 *
 * @param key - `KeyboardEvent.key`.
 * @returns The direction, or `undefined` for other keys.
 */
export function walkKey(key: string): keyof WalkInput | undefined {
  switch (key.toLowerCase()) {
    case 'w':
    case 'z':
    case 'arrowup':
      return 'forward';
    case 's':
    case 'arrowdown':
      return 'back';
    case 'a':
    case 'q':
    case 'arrowleft':
      return 'left';
    case 'd':
    case 'arrowright':
      return 'right';
    default:
      return undefined;
  }
}

/**
 * The camera's position and the point it looks at, for a walk state.
 *
 * @param state - Where the visitor is.
 * @returns Eye and look-at points.
 */
export function walkCamera(state: WalkState): {
  eye: { x: number; y: number; z: number };
  at: { x: number; y: number; z: number };
} {
  const y = floorY(state.floor) + EYE_HEIGHT;
  const c = Math.cos(state.pitch);
  return {
    eye: { x: state.x, y, z: state.z },
    at: {
      x: state.x + Math.cos(state.yaw) * c,
      y: y + Math.sin(state.pitch),
      z: state.z + Math.sin(state.yaw) * c,
    },
  };
}
