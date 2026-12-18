import { describe, expect, it } from 'vitest';
import {
  agentKey,
  previewRuntime,
  readProjects,
  statusOf,
  studioFloors,
  studioSnapshot,
} from './studio-source';

const now = 1_800_000_000;

describe('studioSnapshot', () => {
  it('puts each project on its own floor and each team in a room', () => {
    const message = studioSnapshot(
      [],
      [
        {
          id: 'trends',
          data: {
            name: 'Trend watch',
            project: 'Roblox',
            team: 'Trend watch',
            state: 'working',
            cat: 'research',
            goal: 'Top games',
            updatedAt: now - 60,
          },
        },
        {
          id: 'builder',
          data: { project: 'Roblox', team: 'Game dev', state: 'done', updatedAt: now - 100 },
        },
        {
          id: 'pm',
          data: { project: 'HQ', team: 'Project management', state: 'done', updatedAt: now - 100 },
        },
        { id: 'lost', data: { project: 'Nowhere', state: 'working', goal: 'see https://x.y' } },
      ],
      now,
    );
    expect(message?.type).toBe('snapshot');
    if (message?.type !== 'snapshot') return;
    const floorOf = (id: string): number | undefined =>
      message.rooms.find((r) => r.id === id)?.floor;
    expect(floorOf('hq-project-management')).toBe(0);
    expect(floorOf('roblox-trend-watch')).toBe(1);
    expect(floorOf('roblox-game-dev')).toBe(1);
    expect(floorOf('shop-products')).toBe(2);
    expect(floorOf('private')).toBe(3);
    const trends = message.robots.find((r) => r.room === 'roblox-trend-watch');
    expect(trends).toMatchObject({
      status: 'working',
      cat: 'research',
      goal: 'Trend watch: Top games',
    });
    expect(message.robots.find((r) => r.room === 'roblox-game-dev')?.status).toBe('idle');
    expect(message.robots.find((r) => r.room === 'private')?.goal).toBe('see');
  });

  it('reads floors from the projects collection', () => {
    const projects = readProjects([
      { id: 'a', data: { name: 'Bakery', floor: 2, color: '#ff0000', teams: ['Ovens', 'Sales'] } },
      { id: 'b', data: { name: 'Dup', floor: 2, teams: ['X'] } },
      { id: 'c', data: { name: 'Bad', floor: 99 } },
    ]);
    expect(projects).toEqual([
      { id: 'a', name: 'Bakery', floor: 2, color: '#ff0000', teams: ['Ovens', 'Sales'] },
    ]);
  });

  it('gives each agent a stable six-digit key', () => {
    expect(agentKey('veille')).toMatch(/^[0-9a-f]{6}$/);
    expect(agentKey('veille')).toBe(agentKey('veille'));
  });

  it('sends stale and paused agents for coffee', () => {
    expect(statusOf('working', 4 * 3600)).toBe('away');
    expect(statusOf('paused', 0)).toBe('away');
    expect(statusOf('done', 7 * 3600)).toBe('away');
    expect(statusOf('error', 0)).toBe('waiting');
  });
});

describe('studioFloors', () => {
  it('lists one floor per project, named from the rooms', () => {
    const message = studioSnapshot([], [], 1_800_000_000);
    if (message?.type !== 'snapshot') throw new Error('no snapshot');
    expect(studioFloors(message.rooms).map((f) => [f.floor, f.name])).toEqual([
      [0, 'HQ'],
      [1, 'Roblox'],
      [2, 'Shop'],
    ]);
    expect(message.rooms.find((r) => r.id === 'roblox-game-dev')?.name).toBe('Game dev');
  });
});

describe('previewRuntime', () => {
  it('serves sample projects and agents', async () => {
    const db = (await previewRuntime().use('db')) as {
      collection(p: string): { onSnapshot(n: (s: { docs: unknown[] }) => void): () => void };
    };
    let count = 0;
    db.collection('agents').onSnapshot((snap) => {
      count = snap.docs.length;
    })();
    expect(count).toBeGreaterThan(5);
    expect(await previewRuntime().use('other')).toBeNull();
  });
});
