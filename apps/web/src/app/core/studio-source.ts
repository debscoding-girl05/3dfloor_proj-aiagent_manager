import {
  CATEGORIES,
  HASH_LENGTH,
  OfficeConfigSchema,
  slugify,
  ViewerMessageSchema,
  type Category,
  type OfficeConfig,
  type RobotStatus,
  type ViewerMessage,
} from '@hivefloor/schema';
import type { OfficeSource, SourceEvents } from './source';

/**
 * Studio mode: the office as a company of automated projects. Each project is a
 * floor, each of its teams a room, each scheduled agent a robot at a desk.
 *
 * The page runs as a Claude artifact and reads two collections from the
 * artifact's database:
 *
 * - `projects/<id>`: `{ name, floor, color, teams: string[] }`, one per floor.
 * - `agents/<id>`: `{ name, project, team, state, cat, goal, updatedAt }`,
 *   written by each agent at the start and end of its run.
 *
 * Both are untrusted: every field is checked before it reaches the scene.
 */

/** Rooms on one floor: two bays of two facing rooms. A project has at most this many teams. */
export const ROOMS_PER_FLOOR = 4;
/** Floors the studio shows. */
export const MAX_FLOORS = 8;

/** A link from a project's card: its repository, folder, live page or report. */
export interface ProjectLink {
  readonly label: string;
  readonly url: string;
}

/** A project as the studio draws it: one floor and its teams. */
export interface StudioProject {
  readonly id: string;
  readonly name: string;
  readonly floor: number;
  readonly color: string;
  readonly teams: readonly string[];
  /** For example "active" or "paused". */
  readonly status?: string;
  /** One line on where the project stands. */
  readonly summary?: string;
  /** The next thing that will happen. */
  readonly next?: string;
  /** Up to four https links. */
  readonly links?: readonly ProjectLink[];
}

/** At most this many links per project. */
export const MAX_LINKS = 4;

/**
 * Reads a project's links, keeping only https URLs with a label.
 *
 * @param value - The `links` field, untrusted.
 * @returns The links.
 */
export function readLinks(value: unknown): ProjectLink[] {
  if (!Array.isArray(value)) return [];
  const links: ProjectLink[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const { label: rawLabel, url } = item as { label?: unknown; url?: unknown };
    const label = text(rawLabel, 24);
    if (label === undefined || typeof url !== 'string' || !url.startsWith('https://')) continue;
    try {
      links.push({ label, url: new URL(url).href });
    } catch {
      continue;
    }
    if (links.length === MAX_LINKS) break;
  }
  return links;
}

/** The projects shown before the database answers, and when it holds none. */
export const DEFAULT_PROJECTS: readonly StudioProject[] = [
  { id: 'hq', name: 'HQ', floor: 0, color: '#7fd1a8', teams: ['Project management'] },
  {
    id: 'roblox',
    name: 'Roblox',
    floor: 1,
    color: '#6ea8fe',
    teams: ['Trend watch', 'Game dev', 'QA', 'Producer'],
  },
  { id: 'shop', name: 'Shop', floor: 2, color: '#b79cf2', teams: ['Products', 'Pinterest'] },
];

/** The office config for studio mode. */
export const STUDIO_CONFIG: OfficeConfig = OfficeConfigSchema.parse({
  v: 1,
  title: "Deb's Agent Studio",
  owner: 'Projects building hub',
  timezone: 'Europe/Paris',
  publicProjects: [],
  privateRoom: { name: 'Lobby', color: '#8d94ab', visible: true },
  agentTypes: ['Helper'],
  presence: { idleAfterSec: 180, awayAfterSec: 900, leaveAfterSec: 3600 },
  layout: {
    roomsPerFloor: ROOMS_PER_FLOOR,
    desksPerRow: 2,
    maxRowsPerRoom: 4,
    maxVisibleRooms: ROOMS_PER_FLOOR * MAX_FLOORS,
    maxRenderedRobots: 60,
  },
});

/** A database document. Its data comes from the database: untrusted. */
export interface StudioDoc {
  readonly id: string;
  readonly data: Record<string, unknown>;
}

/** A run with no news for this long is treated as stopped. */
export const STALE_AFTER_SEC = 3 * 3600;

const COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * A stable 6-hex-digit robot key for an agent id.
 *
 * @param id - The agent's document id.
 * @returns The key.
 */
export function agentKey(id: string): string {
  let h = 2166136261;
  for (const ch of id) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0').slice(0, HASH_LENGTH);
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  let plain = '';
  for (const c of value) plain += c < ' ' || c === '\u007f' ? ' ' : c;
  const clean = plain.replace(/https?:\/\/\S+/g, '').trim();
  return clean.length > 0 ? clean.slice(0, max).trim() : undefined;
}

function optional<K extends string>(key: K, value: string | undefined): Partial<Record<K, string>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, string>);
}

function seconds(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value > 1e12 ? value / 1000 : value);
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? undefined : Math.floor(ms / 1000);
  }
  return undefined;
}

/**
 * Reads the `projects` collection, falling back to {@link DEFAULT_PROJECTS}.
 * Each floor holds one project; later duplicates of a floor are dropped.
 *
 * @param docs - The `projects` collection.
 * @returns The projects, by floor.
 */
export function readProjects(docs: readonly StudioDoc[]): StudioProject[] {
  const byFloor = new Map<number, StudioProject>();
  for (const doc of [...docs].sort((a, b) => a.id.localeCompare(b.id))) {
    const name = text(doc.data['name'], 24);
    const floor = doc.data['floor'];
    if (name === undefined || typeof floor !== 'number' || !Number.isInteger(floor)) continue;
    if (floor < 0 || floor >= MAX_FLOORS || byFloor.has(floor)) continue;
    const color =
      typeof doc.data['color'] === 'string' && COLOR.test(doc.data['color'])
        ? doc.data['color']
        : '#8d94ab';
    const rawTeams = Array.isArray(doc.data['teams']) ? doc.data['teams'] : [];
    const teams = [
      ...new Set(rawTeams.map((t) => text(t, 24)).filter((t): t is string => t !== undefined)),
    ].slice(0, ROOMS_PER_FLOOR);
    const links = readLinks(doc.data['links']);
    byFloor.set(floor, {
      id: slugify(doc.id) || `floor-${String(floor)}`,
      name,
      floor,
      color,
      teams: teams.length > 0 ? teams : ['Team'],
      ...optional('status', text(doc.data['status'], 16)),
      ...optional('summary', text(doc.data['summary'], 140)),
      ...optional('next', text(doc.data['next'], 140)),
      ...(links.length > 0 ? { links } : {}),
    });
  }
  const projects = [...byFloor.values()];
  return projects.length > 0 ? projects.sort((a, b) => a.floor - b.floor) : [...DEFAULT_PROJECTS];
}

/**
 * Where an agent's robot is right now. Scheduled agents never leave the
 * building: while a run is going they work at their desk; between runs, and
 * when paused, they sleep in their floor's rest area. Only an agent that may
 * need a look (an error, or a run silent for hours) waits at its desk.
 *
 * @param state - What the agent last wrote: working, waiting, error, done or paused.
 * @param age - Seconds since it last wrote.
 * @returns The robot's status.
 */
export function statusOf(state: string | undefined, age: number): RobotStatus {
  if (state === 'working') return age < STALE_AFTER_SEC ? 'working' : 'waiting';
  if (state === 'error' || state === 'waiting') return 'waiting';
  return 'idle';
}

interface RoomSpot {
  readonly id: string;
  readonly name: string;
  readonly project: string;
  readonly color: string;
  readonly slot: number;
}

function roomsOf(projects: readonly StudioProject[]): RoomSpot[] {
  return projects.flatMap((project) =>
    project.teams.map((team, index) => ({
      id: slugify(`${project.id} ${team}`),
      name: team.slice(0, 40),
      project: project.name,
      color: project.color,
      slot: project.floor * ROOMS_PER_FLOOR + index,
    })),
  );
}

function findRoom(
  rooms: readonly RoomSpot[],
  projects: readonly StudioProject[],
  data: Record<string, unknown>,
): RoomSpot | undefined {
  const project = text(data['project'], 40)?.toLowerCase();
  const team = (text(data['team'], 40) ?? text(data['room'], 40))?.toLowerCase();
  const owner = projects.find((p) => p.name.toLowerCase() === project || p.id === project);
  const candidates = owner
    ? rooms.filter(
        (r) =>
          r.slot >= owner.floor * ROOMS_PER_FLOOR && r.slot < (owner.floor + 1) * ROOMS_PER_FLOOR,
      )
    : rooms;
  return (
    candidates.find((r) => team !== undefined && r.name.toLowerCase() === team) ??
    (owner ? candidates[0] : undefined)
  );
}

/**
 * Builds the office snapshot from the projects and the agents' documents.
 *
 * @param projectDocs - The `projects` collection.
 * @param agentDocs - The `agents` collection.
 * @param now - The current time in Unix seconds.
 * @returns A snapshot message, validated against the contract.
 */
export function studioSnapshot(
  projectDocs: readonly StudioDoc[],
  agentDocs: readonly StudioDoc[],
  now: number,
): ViewerMessage | undefined {
  const projects = readProjects(projectDocs);
  const rooms = roomsOf(projects);
  const desks = new Map<string, number>();
  const used = new Set<string>();
  const robots = [...agentDocs]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((doc) => {
      const spot = findRoom(rooms, projects, doc.data);
      const room = spot?.id ?? 'private';
      let key = agentKey(doc.id);
      while (used.has(key)) key = agentKey(key + doc.id);
      used.add(key);
      const desk = desks.get(room) ?? 0;
      desks.set(room, desk + 1);
      const at = seconds(doc.data['updatedAt']) ?? now;
      const status = statusOf(text(doc.data['state'], 20), Math.max(0, now - at));
      const rawCat = text(doc.data['cat'], 20);
      const cat: Category | undefined = CATEGORIES.find((c) => c === rawCat);
      const name = text(doc.data['name'], 28);
      const goal = text(doc.data['goal'], 60);
      const label = name && goal ? `${name}: ${goal}`.slice(0, 60) : (goal ?? name);
      return {
        key,
        role: 'claude',
        room,
        desk,
        ...(label ? { goal: label } : {}),
        status,
        ...(cat && status === 'working' ? { cat } : {}),
        since: Math.min(at, now),
      };
    });
  const lobbyUsed = robots.some((r) => r.room === 'private');
  const drawn = [
    ...(lobbyUsed
      ? [
          {
            id: 'private',
            name: STUDIO_CONFIG.privateRoom.name,
            project: STUDIO_CONFIG.privateRoom.name,
            color: STUDIO_CONFIG.privateRoom.color,
            slot: (Math.max(...projects.map((p) => p.floor)) + 1) * ROOMS_PER_FLOOR,
          },
        ]
      : []),
    ...rooms,
  ].map((room) => ({
    id: room.id,
    name: room.name,
    color: room.color,
    group: room.project,
    slot: room.slot,
    floor: Math.floor(room.slot / ROOMS_PER_FLOOR),
    rows: Math.min(4, Math.max(1, Math.ceil((desks.get(room.id) ?? 1) / 2))),
    lit: robots.some((r) => r.room === room.id && r.status !== 'away'),
  }));
  const parsed = ViewerMessageSchema.safeParse({
    type: 'snapshot',
    v: 1,
    at: now,
    rooms: drawn,
    robots,
    today: [],
  });
  return parsed.success ? parsed.data : undefined;
}

/** A floor as the studio's controls show it. */
export interface FloorInfo {
  readonly floor: number;
  readonly name: string;
  readonly color: string;
}

/**
 * The studio's floors, from the rooms in the office view: one entry per floor,
 * named after the project its rooms belong to (the room's group).
 *
 * @param rooms - The office view's rooms.
 * @returns The floors, lowest first.
 */
export function studioFloors(
  rooms: readonly {
    floor: number;
    name: string;
    color: string;
    id: string;
    group?: string | undefined;
  }[],
): FloorInfo[] {
  const byFloor = new Map<number, FloorInfo>();
  for (const room of rooms) {
    if (room.id === 'private' || byFloor.has(room.floor)) continue;
    const name = room.group ?? room.name;
    byFloor.set(room.floor, { floor: room.floor, name, color: room.color });
  }
  return [...byFloor.values()].sort((a, b) => a.floor - b.floor);
}

/** Sample agents for `#studio-preview`: id, name, project, team, first state, goal. */
const PREVIEW_ROSTER: readonly (readonly [string, string, string, string, string, string])[] = [
  ['pm-daily', 'Stand-up chair', 'HQ', 'Conference room', 'done', 'Stand-up held'],
  ['pm-weekly', 'Portfolio planner', 'HQ', 'Project management', 'working', 'Planning the week'],
  ['trends', 'Trend watch', 'Roblox', 'Trend watch', 'done', 'Picked Avalanche Dash'],
  ['builder', 'Game builder', 'Roblox', 'Game dev', 'working', 'Avalanche Dash v2'],
  ['tester', 'Game tester', 'Roblox', 'QA', 'done', 'Tested v2'],
  ['review', 'Weekly review', 'Roblox', 'Producer', 'done', 'Sunday review'],
  ['products', 'Product maker', 'Shop', 'Products', 'paused', 'Paused'],
  ['pins', 'Pin maker', 'Shop', 'Pinterest', 'paused', 'Paused'],
  ['scout', 'Trend scout', 'Creative lab', 'Trend scouts', 'working', 'Scanning creators'],
  ['designer', 'Designer', 'Creative lab', 'Design studio', 'done', 'Brief ready'],
  ['product', 'Product lead', 'Ma chambre', 'Product', 'working', 'Room plan'],
  ['ui', 'Designer', 'Ma chambre', 'Design', 'done', 'Mockups ready'],
  ['writer', 'Post writer', 'Build in public', 'Writers room', 'working', 'Drafting posts'],
  ['editor', 'Video editor', 'Build in public', 'Edit suite', 'done', 'Tour filmed'],
];

/** Seconds between two changes of the preview agents. */
export const PREVIEW_TICK_SEC = 5;

/**
 * The preview agents at a given tick. Paused agents stay asleep; the others take
 * turns working, so robots walk between their desks and the beds.
 *
 * @param tick - How many {@link PREVIEW_TICK_SEC} periods have passed.
 * @param now - The time, in ms, to stamp the agents with.
 * @returns The agents.
 */
export function previewAgentsAt(tick: number, now: number = Date.now()): StudioDoc[] {
  return PREVIEW_ROSTER.map(([id, name, project, team, first, goal], i) => {
    const state =
      first === 'paused'
        ? 'paused'
        : (i + tick) % 3 === 0
          ? 'done'
          : tick === 0
            ? first
            : 'working';
    return {
      id,
      data: {
        name,
        project,
        team,
        state,
        goal,
        cat: state === 'working' ? 'coding' : undefined,
        updatedAt: now - 60_000,
      },
    };
  });
}

const PREVIEW_EXTRA_PROJECTS: readonly StudioDoc[] = [
  {
    id: 'creative',
    data: {
      name: 'Creative lab',
      floor: 3,
      color: '#f2a65a',
      teams: ['Trend scouts', 'Design studio'],
    },
  },
  {
    id: 'ma-chambre',
    data: { name: 'Ma chambre', floor: 4, color: '#5fc4c9', teams: ['Product', 'Design'] },
  },
  {
    id: 'social',
    data: {
      name: 'Build in public',
      floor: 5,
      color: '#e9789f',
      teams: ['Writers room', 'Edit suite'],
    },
  },
];

const PREVIEW_PROJECTS: readonly StudioDoc[] = [
  ...DEFAULT_PROJECTS.map((p) => ({
    id: p.id,
    data: {
      ...p,
      teams: p.id === 'hq' ? ['Project management', 'Conference room'] : [...p.teams],
      status: p.id === 'shop' ? 'paused' : 'active',
      summary: 'Sample project for the preview.',
      next: 'Next scheduled run.',
      links: [
        {
          label: 'Repository',
          url: 'https://github.com/debscoding-girl05/3dfloor_proj-aiagent_manager',
        },
      ],
    },
  })),
  ...PREVIEW_EXTRA_PROJECTS,
];

/**
 * A stand-in runtime whose database holds sample projects and agents, for
 * `#studio-preview`. The agents change every {@link PREVIEW_TICK_SEC} seconds,
 * so the preview (and the demo video filmed from it) shows robots on the move.
 *
 * @returns The runtime.
 */
export function previewRuntime(): { use(name: string): Promise<unknown> } {
  const db = {
    collection: (path: string) => ({
      onSnapshot: (next: (snap: Snap) => void): (() => void) => {
        const emit = (docs: readonly StudioDoc[]): void => {
          next({ docs: docs.map((d) => ({ id: d.id, data: () => d.data })) });
        };
        if (path !== 'agents') {
          emit(path === 'projects' ? PREVIEW_PROJECTS : []);
          return () => undefined;
        }
        let tick = 0;
        emit(previewAgentsAt(tick));
        const timer = setInterval(() => {
          tick += 1;
          emit(previewAgentsAt(tick));
        }, PREVIEW_TICK_SEC * 1000);
        return () => {
          clearInterval(timer);
        };
      },
    }),
  };
  return { use: (name: string) => Promise.resolve(name === 'db' ? db : null) };
}

interface Snap {
  docs: { id: string; data(): Record<string, unknown> }[];
}

/** The part of the artifact runtime's database this source uses. */
interface StudioDb {
  collection(path: string): {
    onSnapshot(next: (snap: Snap) => void, error?: (e: unknown) => void): () => void;
  };
}

interface ClaudeRuntime {
  use(name: string): Promise<unknown>;
}

/**
 * Finds the Claude artifact runtime, when the page runs as an artifact.
 *
 * @returns The runtime, or `undefined`.
 */
export function studioRuntime(): ClaudeRuntime | undefined {
  const runtime = (globalThis as { claude?: unknown }).claude;
  if (typeof runtime === 'object' && runtime !== null && 'use' in runtime) {
    const use = runtime.use;
    if (typeof use === 'function') return runtime as ClaudeRuntime;
  }
  return undefined;
}

/** Feeds the office from the artifact's database. */
export class StudioSource implements OfficeSource {
  /**
   * @param runtime - The artifact runtime (`window.claude`).
   * @param onProjects - Called with the projects whenever they change.
   */
  constructor(
    private readonly runtime: ClaudeRuntime,
    private readonly onProjects: (projects: StudioProject[]) => void = () => undefined,
  ) {}

  /**
   * Subscribes to `projects` and `agents`, and refreshes every minute so robots
   * age from working to idle to coffee.
   *
   * @param events - Callbacks for messages and state changes.
   * @returns A function that stops it.
   */
  start(events: SourceEvents): () => void {
    let projects: StudioDoc[] = [];
    let agents: StudioDoc[] = [];
    let stopped = false;
    const stops: (() => void)[] = [];
    const now = (): number => Math.floor(Date.now() / 1000);
    const emit = (): void => {
      const message = studioSnapshot(projects, agents, now());
      if (message) events.message(message);
    };
    const read = (snap: Snap): StudioDoc[] =>
      snap.docs.map((d) => ({ id: d.id, data: { ...d.data() } }));
    events.state('connecting');
    emit();
    const timer = setInterval(emit, 60_000);
    void this.runtime.use('db').then(
      (db) => {
        if (stopped) return;
        if (db === null || typeof db !== 'object') {
          events.state('closed');
          return;
        }
        const store = db as StudioDb;
        const fail = (): void => {
          events.state('reconnecting');
        };
        stops.push(
          store.collection('projects').onSnapshot((snap) => {
            projects = read(snap);
            this.onProjects(readProjects(projects));
            emit();
          }, fail),
          store.collection('agents').onSnapshot((snap) => {
            agents = read(snap);
            events.state('live');
            emit();
          }, fail),
        );
      },
      () => {
        events.state('closed');
      },
    );
    return () => {
      stopped = true;
      clearInterval(timer);
      for (const stop of stops) stop();
    };
  }
}
