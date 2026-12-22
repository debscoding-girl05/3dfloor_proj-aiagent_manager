# Deb's Agent Studio: a 3D AI agent manager

A 3D office building where **every floor is an automated project, every room a team, and every robot a scheduled AI agent** at work. The agents run on a timetable in the cloud, build and test Roblox games, watch trends, and send their owner a visual report every morning; the building shows, live, who is working, waiting or on a coffee break.

This repository is a fork of [Hivefloor](https://github.com/valerymelou/hivefloor) by Valery Melou (MIT), a self-hostable 3D office for Claude Code sessions on Cloudflare. The fork adds **studio mode**:

- **A new data source** (`apps/web/src/app/core/studio-source.ts`): the office reads `projects` and `agents` documents written by scheduled agents and turns them into the same v1 snapshot the Cloudflare relay sends, validated by the shared Zod contract. Unit-tested, strict TypeScript, no change to the 3D scene. See [docs/studio.md](docs/studio.md) and [ADR 0018](docs/adr/0018-studio-mode.md).
- **Floors as projects**: projects and their teams are data; a new project gets its own floor when its document is written.
- **An agent company** ([agents/](agents/README.md)): trend watch, game builder, game tester, producer and a project-management team that emails a daily visual report, with shared guardrails (no spending, no publishing without the owner, invent no numbers).

| Floor | Project       | Agents                                         |
| ----- | ------------- | ---------------------------------------------- |
| 0     | HQ            | Daily reporter, Portfolio planner              |
| 1     | Roblox studio | Trend watch, Game builder, Game tester, Review |
| 2     | Shop (paused) | Product maker, Pin maker                       |
| 3     | Creative lab  | Trend scout, Designer                          |

Explore it from above, cut it open floor by floor with the elevator (each floor opens a project card with status, next step and links), or walk a floor in first person (WASD and drag, or the on-screen pad). The characters are office workers from Quaternius's CC0 Ultimate Animated Character Pack, shirts in team colours.

Roadmap: deploy the relay on Cloudflare Workers and Durable Objects and let agents post signed events to it directly (see ADR 0018, option 1).

---

## Upstream README (Hivefloor)

A self-hostable 3D office that shows your Claude Code sessions live. Each session is an animated robot at a desk, in a room for its project, doing the kind of work it is doing right now. Subagents take seats at the team table, idle robots go for coffee, and finished sessions walk out. It runs on Cloudflare's free plan.

![Robots working in the 3D office](docs/images/demo.gif)

**[See the live office](https://hivefloor.valerymelou.com/office/)** · [Docs](https://hivefloor.valerymelou.com/docs)

## Set up your office

You need Node 22 or later, Git, a free Cloudflare account and Claude Code. It takes about 10 minutes.

```bash
git clone https://github.com/valerymelou/hivefloor.git
cd hivefloor
corepack enable
pnpm install
cp office.config.example.json office.config.json   # then set your owner and timezone
pnpm nx build web
pnpm --filter @hivefloor/relay exec wrangler login
npm install -g hivefloor
hivefloor deploy                                   # say yes to creating the secret
hivefloor init --url https://hivefloor.your-name.workers.dev
hivefloor doctor
```

Start a new Claude Code session and open your office's URL. The [self-hosting guide](docs/self-hosting.md) explains each step.

## Privacy promise

Your machine decides what the office sees. Private projects send three facts per event: which robot, what kind of work, and when. File paths, commands, prompts, file contents and private project names never leave your machine. Every folder is private until you make it public. See [privacy](docs/privacy.md).

## Try it without setting anything up

```bash
pnpm install
pnpm nx serve web
```

Open http://localhost:4200/#demo to see the office with simulated sessions.

## Repository

| Path              | What                                                                  |
| ----------------- | --------------------------------------------------------------------- |
| `packages/schema` | The contract: schemas, types, constants and the room layout function. |
| `packages/cli`    | The `hivefloor` CLI and the Claude Code hook (published to npm).      |
| `apps/relay`      | Cloudflare Worker and Office Durable Object.                          |
| `apps/web`        | The Angular office app: 3D scene, overlay and list view.              |
| `apps/site`       | Landing page and docs for hivefloor.valerymelou.com.                  |
| `docs/`           | Guides, the product requirements and architecture decision records.   |

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and conventions.

## Licence

[MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md). Hivefloor is an independent project and is not affiliated with or endorsed by Anthropic. "Claude" is used only to describe what a robot represents.
