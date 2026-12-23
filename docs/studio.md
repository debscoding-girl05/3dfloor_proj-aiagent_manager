# Studio mode (Deb's Agent Studio)

Studio mode turns the office into a building of automated projects: **each floor is a project, each room a team, each robot a scheduled AI agent.** It is how this fork watches its money-making experiments run themselves.

```mermaid
flowchart LR
  subgraph Scheduled agents in Claude cloud sandboxes
    T[Trend watch] & B[Game builder] & Q[Game tester] & P[Project management]
  end
  T & B & Q & P -- "db_write agents/&lt;id&gt; at start and end of each run" --> DB[(Artifact database)]
  T & B & Q & P -- "read / update" --> Docs[Project docs: plan, tasks, log]
  DB -- "onSnapshot projects + agents" --> S[StudioSource]
  S -- "v1 snapshot message" --> Store[OfficeStore] --> Scene[3D office]
  P -- "daily HTML report" --> Mail[Owner's inbox]
```

## Floors today

| Floor | Project       | Teams (rooms)                       | Status   |
| ----- | ------------- | ----------------------------------- | -------- |
| 0     | HQ            | Project management                  | active   |
| 1     | Roblox studio | Trend watch, Game dev, QA, Producer | priority |
| 2     | Shop          | Products, Pinterest                 | paused   |

## Using the building

- **Overview** orbits the whole building: a daylight architectural model with a coloured band per floor and the studio's sign on the roof. Only robots are labelled, so the view stays calm.
- **The elevator** (left rail) picks a floor: everything above it is cut away (a clipping plane for meshes, and a visibility filter for HTML labels, which planes don't reach), and its rooms' names appear.
- **Walk** puts you on that floor in first person: arrows, WASD or ZQSD to move, drag to look, or the on-screen pad on touch screens. Switch floors from the elevator while walking.
- Picking a floor also opens its **project card**: status, one-line summary, what happens next, its teams, and up to four links (repository, Google Drive folder, live game, checklist). Agents keep cards current: the daily reporter writes status, summary and next; the game builder adds the game's Drive folder. The card's cross folds it into a small **Info** button, on every floor, until you tap that button.
- Tap a character for its card: agent, team, status and what it is doing.
- Agents never leave the building: working agents type at their desk, those that just finished take a 20-minute coffee break, the rest wait at their desk for their next run, and paused ones stay in the coffee corner.
- The cast is six office workers from Quaternius's Ultimate Animated Character Pack (CC0): casual, suit and work outfits, one per agent, chosen from its key, each shirt in the team's colour. Empty room slots become lounges.
- `#studio-preview` shows the studio with sample agents, without a database.

## Data model

`projects/<id>`

```json
{
  "name": "Roblox",
  "floor": 1,
  "color": "#6ea8fe",
  "teams": ["Trend watch", "Game dev", "QA", "Producer"]
}
```

`agents/<id>`

```json
{
  "name": "Game builder",
  "project": "Roblox",
  "team": "Game dev",
  "state": "working",
  "cat": "coding",
  "goal": "Avalanche Dash: checkpoints and coins",
  "updatedAt": "2026-12-18T17:40:00Z"
}
```

`state` is one of `working`, `waiting`, `error`, `done`, `paused`. `cat` is one of the twelve v1 categories (`research`, `coding`, `testing`, `planning`, `monitoring`, …). Robots show `name: goal` as their speech line. See [ADR 0018](adr/0018-studio-mode.md) for the status rules.

## Add a project

1. Write `projects/<id>` with the next free floor and up to four teams.
2. Give each scheduled agent a block like this at the top of its prompt:
   > At the start and end of the run, read `agents/<id>` with db_get and db_write a merge with ifVersion: `state`, `cat`, `goal`, `updatedAt`.
3. The new floor appears on the next snapshot.

## Build and host

```bash
pnpm install
pnpm nx build web
```

The output in `dist/apps/web/browser` runs as a Claude artifact with the `db` capability. Run `scripts/studio-artifact.sh` before uploading: it sets `<base href="./">`, drops `_headers`, and turns every `.glb` model into base64 text, since the host does not serve `.glb` files.

Outside an artifact the app behaves exactly like upstream Hivefloor: `#demo` for the simulator, or the live relay on Cloudflare.
