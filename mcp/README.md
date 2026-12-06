# Tesserae MCP server

Lets Claude work on a **live** Tesserae scene instead of blind: look at it,
measure it, change it through Forge's typed patches, look again.

```
Claude ──MCP (stdio)──▶ mcp/server.mjs ──WebSocket──▶ a page opened with ?mcp
                                       └── HTTP: serves this repo to that page
```

Without this, the loop is *Claude writes code → you run it → you describe what
you see*. With it, Claude does the looking itself: it applies a patch, takes a
screenshot, sees the light is too flat, nudges it, checks the frame cost, and
undoes anything that didn't work.

## Setup

```
cd mcp
npm install
```

**Claude Code:** the repo's `.mcp.json` already registers the server as
`tesserae`. Start `claude` from the repo root and approve it when asked
(`/mcp` shows its status).

**Claude Desktop** (or any other MCP client): add to its config:

```json
{ "mcpServers": { "tesserae": { "command": "node", "args": ["/absolute/path/to/Tesserae-Engine/mcp/server.mjs"] } } }
```

## Two ways to connect a scene

| | Headless (`scene_open`) | Live tab |
|---|---|---|
| How | Claude calls `scene_open`; the server launches Chromium itself | You open `http://localhost:7457/examples/tessera-forge.html?mcp` |
| GPU | Software (SwiftShader) | Your real GPU |
| Screenshots | Accurate | Accurate |
| Frame timings | **Meaningless**: compare draw calls and triangles instead | Real |
| You see it happen | No | Yes. Each patch lands in the page's log with an undo button |
| Works in a cloud sandbox | Yes | No: it needs the server on the same machine as your browser |

A live tab shows a small `● MCP :7457` badge in the corner when it's connected.
It reconnects on its own if the server restarts. A tab in the background stops
rendering, so screenshots and stats ask you to bring it to the front.

The page only dials the bridge when its URL has `?mcp` (or `?mcp=<port>`), so
the deployed site never tries.

## Tools

| Tool | What it does |
|---|---|
| `scene_open` | Launch a page headless and connect to it |
| `scene_pages` | List connected pages and the URL for connecting a live tab |
| `scene_close` | Close a headless page |
| `scene_screenshot` | The canvas as an image, post-processing included |
| `scene_stats` | fps, frame-time p50/p95/max, draw calls and triangles **per frame** (summed across every render pass), GPU memory, programs, object census, and whether rendering is software |
| `scene_graph` | The Three.js object tree: transforms, geometry, instance counts, materials, lights |
| `scene_view` | Orbit the camera (azimuth, elevation, distance) or read where it is |
| `page_logs` | The page's console output and uncaught errors |
| `forge_get_schema` | Every registry key with its type, range, default and meaning |
| `forge_get_state` | Current values (changed keys only by default), spawned ids, history |
| `forge_apply_patch` | Typed ops: `set`, `nudge`, `reset`, `remove`. Checked one op at a time, and each patch is one undo step. `screenshot:true` returns the result in the same call |
| `forge_undo` | Undo the last N patches or spawns exactly |
| `forge_spawn` | Run generated JS to add geometry no key can express, in its own group |
| `blend` | A `.tess` scene in headless Blender (Cycles): `info`, `check`, `set`, `frame`, `render`. Answers in numbers (exposure; each object's share of the frame, box, brightness, blur) rather than a picture. See [`blend/README.md`](../blend/README.md) |

Try asking Claude: *"Open the forge scene, make it look like a stormy night,
and keep adjusting until the silhouette still reads clearly. Show me the
before and after."*

## Safety

- The server binds to `127.0.0.1` only. The WebSocket refuses any page not
  served from localhost, so another website in the same browser can't attach
  itself as a scene. Add more origins with `TESSERAE_MCP_ORIGINS`.
- `forge_apply_patch` can only set registry values, and it refuses `spawn`
  ops. Running code goes through `forge_spawn` alone, so you can allow
  patches without being asked each time and still review every spawn. Claude
  Code's approval prompt shows the code. **Don't add `forge_spawn` to your
  allow list.** Inside the page, `fetch`, `document`, `window`, storage and
  the other usual exits are undefined for spawned code, the same speed bump
  Forge applies to the panel. It is not a security sandbox.
- There is no raw `eval` tool. An agent gets the verbs a page chooses to expose.

## Other pages

Any page can join the bridge. The generic `scene_*` and `page_logs` tools work
on all of them:

```js
import { connectBridge } from './lib/mcp-bridge.js';
connectBridge({ name: 'tessera-world', renderer, scene, camera, controls,
                commands: { 'world.teleport': ({ x, z }) => { /* … */ return { ok: true }; } } });
```

Page-specific commands like `world.teleport` also need a tool in `server.mjs`
to reach them. Copy the `forge_*` pattern: `pick(page, 'world.teleport')` then
`call(...)`.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `TESSERAE_MCP_PORT` | `7457` | HTTP and WebSocket port. If it's busy, the next 9 ports are tried. `0` picks any free port |
| `TESSERAE_MCP_ORIGINS` | none | Extra page origins allowed on the bridge, comma-separated |
| `CHROMIUM_PATH` | auto | Browser for `scene_open`. Otherwise Playwright's own browser, then your installed Chrome |

## Test

```
npm test          # SHOTS=some/dir npm test  keeps the screenshots
```

The test spawns the server over stdio the way Claude Code does, opens Forge
headless, and drives every tool. It covers clamping and rejected ops, spawn
refusal on the patch tool, the spawn scope having no `fetch`, exact undo,
per-frame draw-call counting, camera moves, foreign-origin refusal and
static-file containment.
