# 0018. Feed the office from scheduled agents' status documents (studio mode)

- Status: accepted
- Date: 2026-12-18
- Deciders: debscoding-girl05

## Context and problem statement

Hivefloor shows interactive Claude Code sessions, reported by a hook on the owner's machine to a relay on Cloudflare. This fork also wants to show a company of _scheduled_ cloud agents (trend watch, game builder, tester, project management) that run on a timetable, each for a few minutes, in sandboxes whose network allowlist does not reach a self-hosted Worker. The office needs a source those agents can write to without a hook and without network access to the relay.

## Decision drivers

- Agents in cloud sandboxes can call tools but cannot reach arbitrary hosts.
- No new backend to run or pay for while the experiment is young.
- The 3D scene, store and overlay must stay unchanged: same v1 messages, same validation.
- A company has more structure than one room per project: projects, then teams.

## Considered options

1. Deploy the relay and let each agent POST signed events to `/ingest`.
2. Host the office as a Claude artifact and let agents write status documents to the artifact's database.
3. Have agents commit a status JSON to a Git repository and poll it.

## Decision outcome

Chosen option: 2. Agents already have a tool to write the artifact's database, and the artifact page can subscribe to it. A new `StudioSource` (apps/web/src/app/core/studio-source.ts) turns two collections into a v1 `snapshot` message:

- `projects/<id>`: `{ name, floor, color, teams[] }`. One project per floor; up to four teams, one room each (two bays of two rooms). Slot = `floor × 4 + team index`, so the shared `layout` function places them without change.
- `agents/<id>`: `{ name, project, team, state, cat, goal, updatedAt }`. One robot per agent. `state` maps to robot status: `working` (stale after 3 h becomes `away`), `waiting`/`error` → `waiting`, `done` → `idle` for 6 h then `away`, `paused` → `away`.

Every field is untrusted: text is stripped of control characters and links and cut to the contract's limits, unknown categories are dropped, and the final message goes through `ViewerMessageSchema` like a relay message. The page refreshes the snapshot every minute so robots age without new writes. Studio mode switches on only when the artifact runtime (`window.claude.use`) exists; demo, showcase and live modes are untouched.

The artifact host cannot serve `.glb` files, so the character loader falls back to `<model>.b64.txt` (the same model, base64-encoded) when the binary fails to load.

### Consequences

- Good: zero infrastructure; agents report with one tool call at the start and end of each run.
- Good: floors and teams are data; a new project appears when its `projects` document is written.
- Bad: snapshots only (no deltas), so walks between states are not animated; fine for runs minutes apart.
- Bad: tied to the artifact runtime. Option 1 stays open: the same agents could post to a relay deployed on Cloudflare once the sandbox allows that host.

## More information

- docs/studio.md: how to run studio mode and add a project.
- agents/: the scheduled agents' definitions.
