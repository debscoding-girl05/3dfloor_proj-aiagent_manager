import { describe, expect, it } from 'vitest';
import { buildPlan } from './plan';
import { layout, DEFAULT_LAYOUT_LIMITS } from '@hivefloor/schema';
import {
  CUT_ABOVE_FLOOR,
  cutHeight,
  look,
  NO_INPUT,
  PITCH_LIMIT,
  stepWalk,
  walkCamera,
  walkKey,
  walkStart,
} from './walk';

const plan = buildPlan(
  layout([{ id: 'a', slot: 0, rows: 1 }], [], DEFAULT_LAYOUT_LIMITS),
  DEFAULT_LAYOUT_LIMITS,
);

describe('walk', () => {
  it('stands still without input', () => {
    const start = walkStart(0);
    expect(stepWalk(start, NO_INPUT, 1, plan)).toBe(start);
  });

  it('walks forward along its view and strafes to the right', () => {
    const start = walkStart(0);
    const ahead = stepWalk(start, { ...NO_INPUT, forward: true }, 0.5, plan);
    expect(ahead.x).toBeGreaterThan(start.x);
    expect(ahead.z).toBeCloseTo(start.z);
    const right = stepWalk(start, { ...NO_INPUT, right: true }, 0.2, plan);
    expect(right.z).toBeGreaterThan(start.z);
  });

  it('stays inside the building', () => {
    let state = walkStart(0);
    for (let i = 0; i < 200; i++)
      state = stepWalk(state, { ...NO_INPUT, forward: true }, 0.5, plan);
    expect(state.x).toBeLessThan(plan.length);
    for (let i = 0; i < 200; i++) state = stepWalk(state, { ...NO_INPUT, back: true }, 0.5, plan);
    expect(state.x).toBeGreaterThan(0);
  });

  it('turns with a drag and limits looking up and down', () => {
    const turned = look(walkStart(0), 100, -10_000);
    expect(turned.yaw).toBeGreaterThan(0);
    expect(turned.pitch).toBe(PITCH_LIMIT);
  });

  it('maps WASD, ZQSD and arrows', () => {
    expect(walkKey('w')).toBe('forward');
    expect(walkKey('Z')).toBe('forward');
    expect(walkKey('ArrowLeft')).toBe('left');
    expect(walkKey('q')).toBe('left');
    expect(walkKey('Enter')).toBeUndefined();
  });

  it('puts the eye above the floor and cuts above it', () => {
    const view = walkCamera(walkStart(2));
    expect(view.eye.y).toBeGreaterThan(2 * 4.2);
    expect(view.at.x).toBeGreaterThan(view.eye.x);
    expect(cutHeight(1)).toBeCloseTo(4.2 + CUT_ABOVE_FLOOR);
  });
});
