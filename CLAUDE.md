# Live Electronic Performance — Stage Planner

## What this is
A single-file React JSX artifact (`stage-planner.jsx`) that renders a 2D top-down stage layout tool for live electronic music setups. Musicians drag gear from a toolbar onto a canvas, connect ports with routed cables, and save/load named set configurations.

## Running it

### In the browser (recommended for development)
1. Install the **Live Server** extension in VS Code (search "Live Server" by Ritwick Dey in the Extensions panel on the left sidebar)
2. Right-click `index.html` in the VS Code file explorer → **Open with Live Server**
3. The app opens at `http://127.0.0.1:5500` in your default browser
4. Every time you save `stage-planner.jsx`, the browser auto-refreshes

No Node.js or command line needed. `index.html` loads React and Babel from CDN, then runs `stage-planner.jsx` directly.

**Note:** The Babel version used here is newer than the Claude artifact renderer — `?.` optional chaining, `async/await`, and all modern JS patterns work fine.

### Old method (still works)
Paste `stage-planner.jsx` into the Claude artifact renderer at claude.ai.

## Architecture

### Rendering
- SVG canvas with pan (drag) and zoom (scroll wheel, ×1.06/×0.943 per tick)
- All coordinates are in millimetres (MM); a `scale` factor converts to screen pixels: `screenX = xMM * scale + pan.x`
- `getPortPos(instance, port, allGear)` computes the screen-space position of a port based on `port.edge` ("back"/"front"/"left"/"right") and `port.frac` (0–1 along that edge)

### Cable routing
- `orthoRoute(sx,sy,srcEdge, dx,dy,dstEdge, obstacles[])` — produces orthogonal waypoints avoiding gear bounding boxes
- `makePathCmds(pts, radius)` — rounds corners
- `cmdsToSVG(cmds, xFn, yFn)` — converts to SVG `d` string, applying the scale/pan transform functions

### Connection state
- `conns` — array of `{id, srcInstance, srcPort, dstInstance, dstPort, type}`
- `pending` — `{instanceId, portId, portType, portEdge, xMM, yMM}` — first port clicked while drawing a cable
- `pendingPreview` — `useMemo` that computes a live orthogonal dashed SVG path from `pending` port to current mouse position using `inferEdge(sx,sy,dx,dy)`

### Key bug fix (connection lines)
Port `<circle>` elements have `onMouseDown={e=>e.stopPropagation()}`. Without this, mousedown bubbled to the canvas `onStageMDown` handler, which set `panState`. Then on mouseup, `panState` with no movement called `setPending(null)` — clearing the pending connection before the `onClick` fired on the port. The stopPropagation prevents this.

### Gear data
- `GEAR_DB` — ~12 items shown on stage by default (Prophet 6, Deckard's Dream, Nord Lead 4R, etc.)
- `GEAR_LIBRARY` — ~25 additional items available in the local search tab
- `customGear` state — user-added gear from web search or manual entry
- `allGear` — `useMemo` combining all three sources

### Web gear search
Uses the Wikipedia CORS-enabled API (`origin=*`):
```
https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=<query>&format=json&origin=*&srlimit=8
```
User selects a result → app fetches the Wikipedia article extract → `extractDims()` tries to parse physical dimensions → `inferPorts()` guesses port config from text → user confirms/edits in a form → gear added to `customGear`.

All fetch calls use `.then()/.catch()` chains with `function(){}` (not arrow functions, not async/await).

### My Set panel
- `mySetIds` — `Set<string>` of gear IDs the user has ticked on
- `toolbarGear` — `allGear` filtered by `mySetIds` — controls what appears in the bottom toolbar
- Panel lists all gear with checkboxes; toggle updates `mySetIds`

### Save / Load sets
- `savedSets` — array of `{name, placed, conns, mySetIds (serialised as array), customGear, ts}`
- Cannot use localStorage in the artifact renderer — persistence is via JSON file export/import
- Export: `Blob` + `URL.createObjectURL` triggers a download
- Import: `FileReader.readAsText` parses JSON and restores all state

## Babel constraints
When running via `index.html` + Live Server, modern JS is fully supported — no restrictions.

If also targeting the Claude artifact renderer, avoid these patterns (old Babel):

| Pattern | Problem | Fix |
|---|---|---|
| `foo?.bar` | Optional chaining not supported | `foo ? foo.bar : null` |
| `arr?.[0]` | Bracket optional chaining | `arr && arr[0]` |
| `async function` / `await` | Regenerator runtime missing | `.then()/.catch()` chains |
| `catch {}` | Optional catch binding (ES2019) | `catch(e) {}` |
| `×` (U+00D7) inside regex `[...]` character class | Babel lexer confused by Unicode | Use `\u00D7` outside char class |

Unicode `×` in JSX text content and template literals is fine — only regex character classes are problematic.

## State variables (main App component)
```js
placed       // [{instanceId, gearId, xMM, yMM}]
conns        // [{id, srcInstance, srcPort, dstInstance, dstPort, type}]
customGear   // [GearDef] — user-added items
mySetIds     // Set<string>
savedSets    // [{name, placed, conns, mySetIds[], customGear, ts}]
curSetName   // string
pending      // {instanceId, portId, portType, portEdge, xMM, yMM} | null
dragging     // {instanceId, offX, offY} | null
panState     // {startX, startY, moved} | null
tbDrag       // {gearId, screenX, screenY} | null
selected     // instanceId | null
scale        // pixels per mm (default 1.8)
pan          // {x, y} pixels
mouse        // {x, y} in MM — updated on every mousemove
showSearch   // bool
showMySet    // bool
showSets     // bool
showTips     // bool
flashMsg     // string | null
```

## Components
- `App` — root, holds all state, renders toolbar + stage + panels
- `GearSearchPanel` — web/local search, manual entry, confirmation form
- `MySetPanel` — checklist of all gear controlling toolbar visibility
- `SetsPanel` — save/load/delete/import/export named sets
- `PortLegend` — colour key strip
- `TipsPanel` — auto-generated layout suggestions based on current connections

## File location
`stage-planner.jsx` lives in this folder. There are no other source files, dependencies, or build artefacts.
