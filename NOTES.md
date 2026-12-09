# SniperValley: design notes, ambiguities and choices

This prototype lets you feel the core concept before committing to UE5. Gameplay numbers live
in `src/config.js`. This file explains how the spec was interpreted and where I made choices.

## Assets (important)

The build environment's network policy **blocked Poly Haven, Quaternius, ambientCG and
jsDelivr**, so no CC0 assets could be downloaded here. As the brief allowed, everything is
generated procedurally at load time by default:

- Terrain, rock, bark, mud and water textures are baked on the GPU into tileable render targets
  (albedo + height, then normal + roughness). The code is in `src/textures.js`.
- Needle sprays, pine tufts, ferns, leaves and ghillie strips are drawn with Canvas2D.
- Trees (spruce, fir, pine, dead snag), undergrowth, rocks, logs, stumps, ghillie characters,
  the rifle and crows are generated meshes.
- All audio is synthesised with WebAudio (no sample files).

### Photoscanned textures: `npm run assets`

Because the downloads work on a normal machine, `scripts/fetch-assets.mjs` fetches CC0
photoscans from Poly Haven into `public/assets/` there.

- **Slots**: grass, forest floor, rock, mud, spruce bark and pine bark. Each slot has a list of
  preferred Poly Haven ids. If none of them exists, it falls back to the best tag match in the
  catalogue (with words such as *wall*, *paving* or *planks* penalised), so a renamed asset
  does not break the script.
- **Files**: diffuse, OpenGL normal, roughness (or the G channel of `arm`) and displacement, at
  2k by default. The script writes `public/assets/assets.json` (ids, authors, real-world size)
  and the CC0 table in CREDITS.md.
- **Loading** (`src/assets.js`): at startup each slot is packed on the GPU into exactly the
  layout of the procedural bakes (albedo + height in alpha, normal + roughness in alpha), so
  terrain, boulders, bark, grass colour and debris use them unchanged.
  - The terrain and boulder tile size comes from Poly Haven's real-world dimensions.
  - `assets.adjust` (gain, saturation, normal and height strength) and `assets.tileScale` in
    the config tune each slot.
  - Missing files, a bad manifest or `?photo=0` fall back to the procedural texture for that
    slot.
- **Not in git**: the downloads are git-ignored because they total about 70 MB at 2k. Every
  machine runs `npm run assets` once.
- **Testing**: I could only run the script against a local mock of the Poly Haven API that
  serves the same JSON shapes (catalogue, `/files/{id}`, download URLs). The mock covered the
  `arm` roughness fallback, a missing displacement map and tag-based picking. The game then
  loaded the mock textures correctly on terrain, rocks and bark. **The real API and real
  photoscans are untested here.** Expect to tune colour and tile size once real textures are
  in.
- **Scope**: textures only. Trees stay procedural: realistic CC0 conifer models are rare, and
  the tree system depends on its own LOD, impostor and wind setup.

### Megascans (export tool, assets not in the repository)

Quixel Megascans now live on Epic's Fab marketplace under the Fab Standard License. That
license allows use in any engine, web included, and selling the game, but Megascans are **not
CC0**: most cost money since 2025 (assets claimed during the free period in 2024 stay yours), and
the files themselves may not be shared, so they never go into this repository (it is public).
They live in a **private** repository instead (`SniperValley-assets`); the game will load them
from the git-ignored `public/assets/megascans/` and fall back to its own trees without them.

Some packs, among them the **European Beech** trees (17 trees: 8 forest, 1 field, 4 saplings,
4 seedlings, 9 LODs from about 2.3 million vertices down), are offered in Unreal Engine format
only. `scripts/megascans/` gets them out with Unreal Engine 5 on Windows:

1. `powershell -ExecutionPolicy Bypass -File scripts\megascans\megascans.ps1 setup` makes an
   empty project `SVMegascans` (Python, Editor Scripting and glTF Exporter plugins on) and opens it
   once. Then, in Epic Games Launcher: Fab Library -> European Beech -> Add to Project.
2. `... megascans.ps1 export` opens the project with `export_megascans.py`, which (in memory, not
   saved) turns Nanite off, picks for every mesh the first LOD under 60 000 and under 15 000
   vertices, writes them as `.glb` (geometry and material slots, metres), exports the textures
   the materials use as PNG, and writes `inventory.json` (LOD vertex counts, sizes, material
   parents, blend modes, texture/scalar/vector parameters). The script then scales the textures
   to 2048 px. Output: `%USERPROFILE%\SniperValley-megascans\<pack>` (about 100-300 MB
   expected for the trees). Each pack gets its own folder, so exporting another pack doesn't
   overwrite the last one.
3. `... megascans.ps1 upload` pushes that folder (all packs) to the private repository and
   refuses a public one. Every folder in it goes up, one commit and push each (GitHub takes at
   most 100 MB per file and 2 GB per push), so assets that need no Unreal export can go along in
   folders of their own; a file over 95 MB stops it before anything is pushed. The raw Unreal
   files (`.uasset`) are never needed: only Unreal can read them.

**Ground textures** (Megascans *surfaces*: tileable photoscans with albedo, normal, roughness,
displacement and AO maps) go the same way: Add to Project into `SVMegascans`, then
`... megascans.ps1 export -Pack surfaces`. With no meshes in the pack, `export_megascans.py`
exports every material instance whose path has the pack word, with its textures, to
`surfaces/<name>/`, and lists the maps per material parameter in `inventory.json`. If nothing
matches, the script lists the project's folders so the right `-Pack` word can be picked (it
takes several, comma-separated). The game's ground has four slots per biome (grass, forest
floor, rock, mud; see `SURFACES` in `src/hftextures.js`), so about 8-10 surfaces cover all five
maps.

**Not tested inside Unreal here** (no Unreal in the cloud sessions): the first run's `report.txt`
says what worked. Next step once the files are in: a loader that builds the beech map's trees
from the exported LODs (wind, collision and impostors from our own tree system).

## Map

- The valley runs along **X**: on the Valley map the play area is 440 m along it and 380 m
  across (Z). The river meanders around z ≈ 0 at y = 0.
- **ALPHA (you)** holds the **north slope (+Z)**, **BRAVO** the south slope (−Z). The compass
  puts north toward +Z. You spawn looking south across the valley.
- Ridges are about 60 m above the water, roughly 175 m from the river. Slopes average about
  20°, with spurs and gullies running downhill and a terrace on each side.
- Since v5.1 every map ends in **mountains**: right at the edge of the play area the ground
  rises as a steep rock wall to a jagged crest (see v5.1 below), so beyond the map you see
  mountain and sky, no more valley or forest. You stop at the foot of the wall.
- **Water:** deep water (> 0.85 m) was **impassable** until v5; now its current sweeps you away
  (see v5.0 below). The shallow shelf slows you to 55% and
  every step makes a splash. A splash is a reveal event, audible to about 90 m. Optional shallow
  fords can be added with `map.fords: [x, ...]`; there are none by default, per the design
  assumption.
- About 2,800 trees stand in the play area, with clearings from a noise mask. Measured at
  sniper positions, roughly 17% of cross-valley spot pairs have line of sight, at a median of
  about 210 m.

### Three map sizes

The feedback was that the valley is huge for 2v2, so there are two smaller cuts of the same
valley (`MAPS` in `src/config.js`). After the first longer play test ("even smaller"), v0.3.1
made all three about a quarter smaller again:

| Map | Play area | Ridge distance / height | River (deep / waterline half-width) | Zone step |
|---|---|---|---|---|
| Valley | 340 × 290 m (was 440 × 380) | 136 m / 52 m | 8 / 15 m | 50 s |
| Narrow valley | 260 × 210 m (was 340 × 270) | 98 m / 40 m | 6.5 / 12.5 m | 42 s |
| Ravine | 200 × 150 m (was 260 × 200) | 70 m / 31 m | 5 / 10 m | 36 s |

- **Same style:** the same terrain recipe, scaled. The smaller maps also have a gentler river
  meander and less relief on the slopes, so the slopes stay walkable and the AI still finds
  flat sniper spots. The slopes are a little steeper on the smaller maps (a ravine should feel
  like one).
- **The mountains stay where they are.** The distant mountains are placed at the same distance
  from the river on every map, so on the smaller maps a forested plateau lies between the ridge
  and the mountains. Scaling them with the map put a 30° mountain wall right behind the ridge,
  which hid the low sun.
- **Scaled with the map:** AI sniper spots and the slope they look across, AI scan targets,
  spawn spread along the valley, bird flock placement, and the `?dummies=1` targets. Rocks,
  bushes, logs, stumps, branches and bird flocks scale with the play area so the forest is as
  dense as before. Trees already follow the area.
- **One map per page load.** The world (terrain, forest, colliders, sniper spots) is built at
  load, so changing the map saves the choice and reloads. Match settings (team size, rounds,
  zone and so on) are now saved in the browser too, so they survive the reload.
- **LAN:** the host sends its map with its lobby hello; the relay shows it to everyone. A
  friend whose map differs reloads with the host's map when they click JOIN and joins by
  itself. When the host changes map, it tells the joined players first; everyone reloads, the
  host hosts again and the others rejoin. Round messages also carry the map as a safety net.
- The benchmark always runs on the Valley map so results stay comparable.

## Shrinking zone

- **One step every 60 s**, made of a **30 s hold**, a **10 s warning** and a **20 s smooth
  shrink**. The first shrink therefore finishes at 1:00. Steps come from
  `zone.steps = [1, 0.8, 0.62, 0.46, 0.32, 0.2]`.
- During the warning, the next boundary is drawn as a blinking dashed white line on the terrain
  plus a white curtain. The current boundary is an orange line, an orange curtain, and a red
  tint on the ground outside.
- **'ends'** (default): the zone is an X-range, `|x| <= 220 * factor`, closing from both valley
  ends. Both slopes and the cross-valley duel survive to the end; the final zone is 88 m long.
- **'radial'**: a circle centred on the river at x = 0. Its starting radius covers the whole
  rectangle (about 291 m); the final circle has a radius of about 58 m.
- **Damage outside** grows per completed step: `[2, 4, 7, 11, 16, 24, 30]` hp/s. The zone
  can kill AI too.
- **T (debug)** finishes the current step instantly and starts the next warning, so pressing T
  repeatedly walks through the steps.
- Mode and team size can be changed in the start/pause menu (they apply on restart), or in the
  URL: `?mode=radial&team=3`.

## Reveal mechanics

- **Scope glint**: a scoped character glints toward any viewer within a **10° cone** around its
  aim, at full strength under about 3°. It is a depth-tested HDR sprite (trees and terrain hide
  it) that keeps a minimum angular size so it reads at 300 m+.
  - The HUD shows your own glint whenever you are scoped. It deliberately does **not** tell
    you whether anyone can see it; that would leak enemy positions.
  - A glint toward an entity that lasts longer than `glintSustain` (0.4 s) emits a `glint`
    event with `targetId`, re-emitted about every 2 s.
- **Shot flash**: an HDR additive sprite that blooms, with a brief warm spill light. It lasts
  0.2 s and is visible to 400 m with line of sight.
  - AI notice a flash within 100° of where they are looking.
  - Shots are also heard: sound arrives after `distance / 340` s, through a valley-echo convolver.
  - **Bullet trails** (`weapon.tracers`, MATCH → Bullet trails): every shot leaves a thin
    whitish vapour trail along its path, like the bullet trails in modern shooters. A bright
    head runs at the bullet's speed (a hitscan shot's head arrives within 0.25 s, and its
    impact puff waits for it); behind it the trail lingers for about 1.8 s, widening, breaking
    up and drifting with the wind. With ballistics on it follows the real arc (drop and wind).
    - `faint` (default): your own trail is clear, everyone else's faint, a light hint back at
      the shooter (like the muzzle flash). `bright`: everyone's clear. `off`: none.
    - Your own trail starts where your rifle's muzzle is drawn (the viewmodel has its own
      camera), or just under the reticle when scoped, so you see a line from the gun to the
      target instead of a dot under the crosshair.
    - Drawn as camera-facing ribbons whose width stays between 1.6 and 7 pixels (a line
      through the scope and from the side); tuning in `weapon.trail`.
- **"You are being aimed at"**: shown when an enemy AI in aim or fire state is targeting you,
  its glint points at you (within 10°), and it has line of sight. It tells you *that* you are
  being aimed at, never *where* from. Toggle with `hud.aimedAtWarning`.
- **Event bus** (`src/events.js`): `{type, position, time, sourceTeam, sourceId, ...}` with
  these types:
  - `shot`, `flash`, `glint` (with `targetId`), `birds`, `splash`, `footstep`, `impact`.
  - AI ignore events from their own team (teams know their own noise).
  - F1 shows the live event log.

## Birds

- **30 flocks of 3–10 crows** on the Valley map (16 on Narrow valley, 10 in the Ravine), one
  per cell of a grid that runs along the valley and up both slopes (low, middle and high),
  so there are birds everywhere. Each flock spreads over up to four neighbouring trees and
  prefers snags and tall trees. The play tests found the old 12 flocks too few to notice.
- **Perched crows sit upright**, mostly on the treetops, so they stand out against the sky.
  The old perch kept the flight pose (body flat), which from the front or behind was a sliver
  of two to four pixels at 25 m.
- **Perched life.** Birds look around every few seconds, flick their wings, and now and then
  one hops to another branch and back. A perched flock calls about every 48 s: one bird, one
  to three caws, quieter than the alarm, and it leans forward with each caw. You can find
  flocks by ear before you see them.
- **LAN:** calls and hops are computed from the flock, the round and the game clock (no
  random state), so everyone sees and hears the same ones at the same time.
- **Sounds:** a flush is a burst of wing beats from every bird (a low "whup" of air per stroke
  plus a feather swish, strongest at take-off), twigs thrashing as they leave the crown, and
  alarm caws while they circle. You also hear wing beats when a bird flies close past you,
  when one hops nearby, and when the flock settles back into the trees. Caws got a rougher
  voice and a little valley echo. Recorded `wings` and `caw` samples can replace them (see
  the README).
- **What flushes a flock**:
  - **Proximity** inside `8 m + speed × 2.5`: a sprint at 7 m/s disturbs them from about 25 m,
    scoped prone movement from about 10 m.
  - **Shots** within 40 m.
  - **Bullet impacts** within 12 m. A miss can therefore reveal the *target's* area.
- **Flight**: birds rise, circle for about 8 s, drift wider and higher, then land after about
  25 s. Landing is postponed while someone is still close.
- Each flush emits one `birds` event at the flock's ground centre. Opposing AI within 380 m
  investigate it; no line of sight is needed, because they hear the caws.
- With 30 flocks, a minute of AI play flushed 0 flocks on the Valley map and 2 in the Ravine
  (the AI mostly holds still), so birds give players away more often without becoming noise.
  Perched calls and hops never trigger a reveal.

## Characters and camouflage

- Each ghillie is a skinned capsule body covered by about 550 alpha-cut strips (burlap, leaf and
  grass), about 210 thin jute threads and 60 grass tufts sticking up and out of the shoulders,
  upper back and hood. A hood veil and a back cape break up the head and shoulder outline.
- **The suit moves.** After skinning, every strand is displaced in world space, so the
  direction is right in any pose (standing, kneeling, prone):
  - wind sway and flutter, both stronger while a gust passes over the wearer;
  - drag: strands trail behind when the wearer moves and swing out when they turn (velocity and
    turn rate are smoothed, which gives the strands a little inertia), plus a bounce with the
    steps;
  - threads move the most and tufts a bit less (a per-vertex weight).
  - The body breathes (chest and spine, slower while aiming) and sways slightly while standing.
  - Shadows use the unmoved suit; the difference is a few centimetres.
- **Hit detection uses stance-based body capsules** (head sphere, torso, legs, arms), never the
  suit volume. The procedural poses (stand, kneel, prone, aim, walk, dead) are authored to
  match them. You can see the capsules directly on `?dummies=1` targets.
  - Prone capsules follow the slope.
  - Head and body hits both kill; "HEADSHOT" is only a label.
- **`camouflageStrength`** (0–1, default 0.85) controls two things:
  1. **AI visual spotting.** Conspicuity is `1 − camo × (1 − 0.35 × moveFactor)`, so a still
     target is 0.15 and a moving one only 0.45: moving makes you *slightly* easier to see.
  2. **The suit colour.** Each suit is tinted toward the local ground (forest floor or grass).
     At low values the suits turn a uniform light tan that stands out.
- Teammates (your team only) get a small HUD chevron with name and distance, plus a faint
  team-colour armband. Enemies have no markers.

## AI

- **States**: `idle → scan → investigate → aim → fire → cool`, plus **`move`** (relocating).
  Move is not in the brief's list, but relocation needs a state.
- **Sniper spots**: at load, about 90 candidate spots per slope are scored for view across the
  valley (line-of-sight samples), nearby cover and height (ridge preference). AI hold these
  spots, keep about 24 m from teammates, relocate every 35–65 s and after shooting, and only
  pick spots inside the current or upcoming zone.
- **No seeing through camouflage.** Targets are acquired through:
  - **Reveal events**, which trigger `investigate`. The AI turns, scopes in (and glints) toward
    the point, and spotting near it is 4× faster with 2.2× range.
  - **Visual spotting**, scaled by camouflage, movement, stance, distance and partial occlusion.
    Bushes soften visibility; trunks, crown cores, rocks and terrain block it.
  - **Glints**: seeing your glint raises awareness and, once sustained, triggers investigate.
  - **Hearing**: shot bearing error is ±14° (growing with distance) and range error ±25%, so a
    heard shot gives an *area*, not a point. Splashes and footsteps are heard at short range.
- **Logs and stumps** count as cover when sniper spots are scored. Moving AI follow a log to
  its nearer end instead of walking into it.
- **Scanning** favours likely hides: mostly good spots on the opposite slope that are visible
  from where the AI sits. That is terrain knowledge, not enemy knowledge. About 45% of scans
  are scoped, so AI glint while they scan.
- **Aiming** starts with a random 2.5–7.5° error that settles over the aim time
  (`1.1 s + 6 ms/m`, ×0.8–1.3). The AI's glint becomes visible to you while it lines up. Aim
  time is ×0.6 if you are scoped and looking straight at it (the duel).
- **Hit chance** is `0.9 − 0.0011/m`, ×0.45 against a target moving fast, ×0.75 against one
  moving slowly, and ×0.85 against prone. A miss lands 0.6–1.8 m off and still uses real
  raycasts, so trees can eat shots.
- AI never fire through teammates. You can (friendly fire is on).
- **Balance check** (before the forest-floor debris): six AI-only 3v3 rounds took 90–180 s and
  all ended in elimination. ALPHA won 5 of 6.
- **After the logs and stumps**, which add cover: four of six AI-only 3v3 rounds ended by
  elimination within 4 minutes (BRAVO won 3, ALPHA 1). Two were still 1v1 at the 4-minute
  mark. No AI stayed stuck on a log.

## Player

- Controls from the brief, plus two additions:
  - **C/Ctrl crouch** and **Z prone**. Camouflage and spotting depend on stance, so this felt
    essential.
  - **Shift while scoped holds your breath** for 4 s (sway ×0.1), followed by a 3 s
    out-of-breath penalty (see v0.3.1 below).
- Hip-fire has 2.5° random spread (`weapon.hipSpread`), so you need to scope.
- Scope sway grows with movement and lingers after sprinting. Recoil kicks about 3° and
  recovers 55%.
- **Bolt cycle 1.5 s**, with a viewmodel bolt animation and synthesised clicks.
- **Optional ballistics** (`weapon.ballistics.enabled`, or the menu, or `?ballistics=1`):
  850 m/s, drop and wind. At 200 m the drop is about 0.27 m.
- **Freeze time**: 3 s at round start (`round.freezeTime`). You can look around but not move
  or fire.
- **After death** you spectate a living teammate (click to switch). A round ends when one team
  is eliminated: VICTORY or ELIMINATED with stats, and R restarts.

## What blocks what

| | Bullets | Line of sight (AI, glint, flash) |
|---|---|---|
| Terrain | yes | yes |
| Tree trunks (the drawn shape: tapered, bent, flared at the base) | yes | yes |
| Tree crown *core* (inner ~40% radius, where foliage is drawn dense) | yes | yes |
| Outer needle cards | no | no (gaps you can see through are real) |
| Rocks (their drawn top surface, v5) | yes | yes |
| Buildings, ruin walls (v5) | yes | yes |
| The mountains around the map (terrain, v5.1) | yes | yes |
| Fallen logs, stumps | yes | yes (cover for prone players; logs block walking, but you can jump over them) |
| Bushes, ferns | no | soften AI visibility |
| Water surface | stops bullets (splash) | no |

## Rendering choices

- **Lighting and sky**: PBR materials, ACES tone mapping in a custom final pass, PCF soft
  shadows, a Preetham sky with clouds blended into the fog colour at the horizon, and
  exponential height fog with sun in-scattering. The fog is a global shader-chunk override, so
  every material gets it.
- **Shadows** follow the view: ahead of you when unscoped; when scoped, centred on the aim
  point with a tighter frustum, so distant scoped targets have crisp shadows.
- **Tree LOD**: LOD0 cards, LOD1 reduced cards, then baked billboard impostors with albedo and
  normal maps. The switch uses *effective* distance (distance × FOV/70), so everything in the
  scope gets full detail.
  - Separate ~80-triangle shadow proxies are drawn only in the shadow pass (their vertices
    collapse in the main pass).
- **Grass**: instanced and world-anchored in tiles around you. When scoped, the grass field
  re-centres on the aim point, so a prone target in grass stays hidden through the scope.
- **Water**: planar reflection at half resolution (it skips grass, undergrowth and LOD0 trees,
  and uses a coarse terrain), fresnel, transparency from the depth heightmap, flowing normals
  and sun glints.
- **Light shafts**: a screen-space radial blur of the sky around the sun (after GPU Gems 3,
  ch. 13), at quarter resolution, added in HDR before the viewmodel.
  - Sky pixels next to branches and trunks feed the shafts; open sky only adds a faint glow,
    so open views do not wash out.
  - They fade out when the sun is behind you or far off-screen. Esc → Sun shafts, or
    `?shafts=0`.
- **Colour grading** (`grade` in the config): log-space contrast around mid grey, saturation,
  and split toning (warm highlights, cool shadows), applied before ACES.
- **Fog** density went from 0.0024 to 0.002 so mid-range scope views are less grey.
- **Tree colour**: each tree gets a slight hue shift (yellower vs bluer stands plus per-tree
  jitter), so slopes no longer look like one repeated tree.
- **Forest floor** (`src/debris.js`):
  - About 240 fallen logs: mossy tops, one cut end, one splintered end, resting on both ends.
  - About 320 stumps with root flare and a cut top.
  - About 2,000 dead branches, drawn within about 70 m.
  - Everything sits under the canopy and keeps clear of trunks. None of it is drawn in the
    water reflection.
- **Post-processing**:
  - Half-res depth-based SSAO. Three's GTAO pass re-renders the scene with an override material
    that ignores alpha-cut foliage.
  - Bloom, tuned so that only the glint, muzzle flash, sun disc and water sparkles bloom.
  - A lens pass with barrel distortion, chromatic aberration, a mil-dot duplex reticle,
    vignette and grain.
- **Budget**: about 1.44M triangles and about 220 draw calls per frame from a slope vista,
  up from about 1.22M and 176 at the same view before the forest floor and light shafts.
  **I could only render with a software rasteriser here, so real frame rates are unmeasured.**
  - Options: render scale, shadow quality (off/low/medium/high), SSAO, bloom, reflections,
    MSAA, grass density.
  - `?quality=low` applies a low preset in one go.

## Match format, killcam and settings

- **Match**: best of 3 by default (`match.roundsToWin`, set in the MATCH tab or with
  `?rounds=`).
  - Teams swap slopes every round (`match.swapSides`) because the low sun makes the sides
    unequal: one slope looks into the sun and light shafts.
  - There are 6 s between rounds. A round where both teams die at once is a draw and gives no
    point.
  - The end screen shows match totals (rounds survived, shots, hits, eliminations, longest hit).
- **Killcam** (5 s, `round.killcamTime`): it looks from your eye toward the shooter. If the eye
  has no line of sight, it looks from where the bullet hit. It zooms until the shooter fills
  about 8 m of view.
  - For AI shooters it states the cue that led them to you. The AI records this when it
    acquires a target:
    - the investigated event (flash, shot, birds, splash, footsteps, glint), and whether you
      caused it or someone near you did;
    - or "spotted while scanning" / "you moved in their view".
  - It also lists your own recent giveaways from the event log: your shot, birds you flushed,
    splashing, sprinting, and a scope glint aimed at the shooter. The glint comes from aim
    samples taken 4 times per second over the last 15 s.
  - After the killcam you spectate a teammate (human or AI).
- **Settings** are saved per browser:
  - controls: sensitivity, scope sensitivity, FOV, invert Y, key bindings;
  - audio: master, effects and ambience volume, and the echo.
  - Every action can be rebound. A key bound to a new action is removed from its old one, which
    shows "-" until you bind it again.
- **Spawns**: the spawn bias toward high-scoring sniper spots now has more randomness. Before,
  rounds kept reusing the same spots.

## Sound

- Footsteps depend on the surface (`surfaceAt`):
  - grass is a low thud plus a swish;
  - forest floor is a thud plus a burst of needle and twig clicks, with an occasional twig
    snap;
  - rock and gravel is a higher, grainier crunch;
  - mud by the river is a wet squelch.
- **Gunshots were redesigned** after the feedback that they sounded like a bee flying past.
  The buzz came from pitch sweeps (a falling thump tone, a sweeping filter and a whizz band).
  Now there are no pitch sweeps at all (`src/sfx.js`, rendered into buffers at start):
  - The **muzzle blast** is a Friedlander blast wave (instant rise, about 1.5 ms positive phase,
    then the negative phase), hot-gas turbulence, a short low body, a ground reflection and a
    cluster of early reflections from the trees. Distance is applied when playing: level, air
    absorption (low-pass), a slight slow-down and more echo.
  - A bullet passing within 30 m plays the **supersonic crack**: an N-wave (the "pisk") with a
    ground reflection and slap echoes. Its length grows slowly with the miss distance. It
    arrives before the muzzle report, which is delayed by distance at 340 m/s.
  - A **soft clipper** (tanh) replaced the compressor on the master bus. The compressor's
    look-ahead flattened the first millisecond of a shot, which is exactly what makes it crack.
  - I checked the result by rendering the real sound chain offline in headless Chromium:
    own shot peaks at −0.2 dBFS, a crack at 3 m at −0.9 dBFS, a distant report at 300 m at
    −15 dBFS, and the spectrograms show no pitch sweeps.
- **Forest ambience** (`src/forestsound.js`): five songbirds sing from the trees around you
  (chaffinch, great tit, robin and thrush patterns), a woodpecker drums now and then,
  and needles rustle, louder in gusts. (Trunks creaked in strong gusts too; see below why
  that is gone.)
- **The second "bee".** After the gunshot fix, a play test still heard a bee flying around,
  and after the first fix "much better, but not completely gone". I built a buzz meter: it
  renders each sound offline and counts the 40 ms windows that have a real pitch (a
  repeating autocorrelation peak) in the insect band, 100–700 Hz. Results:

  | Sound | Windows with a pitch | Periodicity |
  |---|---|---|
  | Trunk creak, first version (gliding sawtooth) | 14 % | 0.99 |
  | Trunk creak, second version (wood slips ringing a 200 Hz resonance) | 19–20 % | 0.99–1.00 |
  | Crow caw, old (clean sawtooth, falling glide) | 18 % | 0.94 |
  | Everything now: gunshots, cracks, caws, wing beats, woodpecker, songbirds, gusts, river, wind | 0–3 % | ≤ 0.70 |

  So the bee was the creak both times (a creak is a tone in that range, however it is
  built), and the old caw was close. The creak is gone. The caw was then rendered as
  pulses at a very irregular rate through throat resonances; in v0.3.1 it became a
  "kraa" again (see below). The
  woodpecker knocks are now dry and countable (11–14 per second, no ringing resonance), the
  wren's fast trill is out, and a flushed flock caws at most nine times.
- **What was that noise?** The F1 debug panel lists the sounds of the last 10 s with their
  distance, so an odd sound can be named in a play test. The rustle has one source
  per ear, each following the gust 25 m to that side, so a gust is heard arriving from one
  side. Any gunshot within 700 m silences the birds for 22–40 s; they come back one by one.
- Volumes are separate buses: effects, ambience (wind, river, forest) and the echo send, all
  into the soft clipper and the master volume.
- Recorded samples can replace any sound through `public/assets/sounds/sounds.json` (see the
  README). Nothing is bundled: the CC0 sound sources were not reachable from this environment,
  and I can't listen here, so **the new synthesis is untested by ear**.

## Weather and the living forest

- **One cloud field for the sky and the ground** (`src/weather.js`). A tileable 256² noise
  texture covers 1.1 km of a cloud layer 900 m up and drifts with the wind at 7 m/s. The sky
  draws its clouds from it (with three's cloud lighting), and every lit material looks it up
  along the sun direction for its cloud shadow, so a cloud you see over the sun is the one
  shading you. About 30% of the sky is cloud; a cloud blocks 80% of the direct sunlight.
- **How the shadow reaches every material.** The lookup is added once to three's lighting
  chunk and its uniforms to the built-in material uniforms. The uniform values are typed
  arrays, which three shares by reference instead of cloning, so one update per frame drives
  every material. The first-person rifle opts out (it has its own light).
- **Clouds use the game clock** plus an offset per round, so in a LAN game everyone sees the
  same clouds, and each round has different ones.
- **Gameplay effect:** a scope glint is sunlight on the lens, so under a cloud it is about a
  third as strong, for the AI's eyes and for yours (`glintSun` in `src/ai.js`). The HUD shows
  *GLINT DIMMED · CLOUD*. Light shafts fade while the sun is covered. This is a real balance
  change: waiting for a cloud before scoping in is now a tactic.
- **Gusts** are bands of stronger wind travelling downwind at 7 m/s, curved across the valley,
  about one every 20 s with calmer minutes in between. The same function exists in GLSL and
  JS (`gustAt` in `src/shaders.js`): trees, impostors, ferns, grass and ghillie strands sway
  harder and lean downwind as a band passes, and the sound and particles read it on the CPU.
- **Particles** (`src/particles.js`): 2,400 points in one draw call, animated entirely in the
  vertex shader inside a 28 m box that follows the camera. Needles and bits of bark drift down
  only under canopy (more in gusts) and catch the sun as they tumble; dust motes show up only
  against the light. They fade out when you scope in.
- **Cost:** two texture fetches per lit pixel for the cloud shadow, one draw call for the
  particles. I could only measure in software rendering here, so please run `?bench` again.

## Performance tools

- `?bench` runs five fixed scenes (vista, scoped, toward the sun, walking in the forest, river)
  for 6 s each with the simulation paused. It reports average FPS, 1% lows, frame time, the GPU
  name (`WEBGL_debug_renderer_info`), resolution and settings.
- **Auto resolution**:
  - It drops the render scale by 10% (down to 60%) when the smoothed frame time goes above
    19.5 ms.
  - With vsync, the frame time can't show spare headroom, so after 8–12 s it tries a 5% step
    back up and drops again if that was too much.
- Real-GPU numbers are still unmeasured. Running the benchmark on the target PC is the next
  step.

## LAN multiplayer

- **Topology**: `npm run host` serves the built game and a WebSocket relay
  (`server/relay.mjs`) on one port. The relay only keeps the lobby (names, chosen teams, who
  hosts) and forwards messages. All game logic runs in the **hosting browser**.
- **The host decides**:
  - the round roster (players plus AI fill, spawn points);
  - the AI, the zone timeline, the birds;
  - kills, round and match results.
  - It sends a 20 Hz snapshot of every combatant (position, yaw/pitch, stance, scope, speed,
    alive, health, the AI's aim target). Zone state is sent every second, bird state whenever
    it changes.
- **Each player decides**:
  - their own movement (sent at 20 Hz);
  - their own hits: the shooter's browser traces the shot against what it sees and *claims*
    the hit, and the host confirms it to everyone. This is "favour the shooter", fine on a
    LAN.
  - their own zone damage (reported when it kills them).
  - **There is no cheat protection: this is for friends.**
- **Shots** are replayed visually everywhere (muzzle flash, distance-delayed sound, bullet trail,
  impacts, near-miss crack). On the host, a replayed shot also emits the shot and flash reveal
  events, so the AI reacts to human players exactly as it does in single player.
  - The host turns remote players' movement into footstep and splash events for the AI.
  - Glints are drawn from each player's synced aim and scope.
- **Time**: clients follow the host's game clock (snapped when it is more than 0.5 s off,
  otherwise eased), so the freeze time, zone timer and bird flights line up.
- **Teams**: chosen in the lobby, or auto-balanced, and fixed for the match. With AI fill on,
  each team has `max(team size, humans on the bigger team)` slots.
- **Not handled**:
  - no host migration (if the host leaves, everyone returns to the menu);
  - no reconnect;
  - no lag compensation (others are drawn 0.1 s in the past, and hits are the shooter's call);
  - no voice chat.
  - Pausing doesn't stop a LAN match.
- **Tested** with the real `npm run host` server and two headless browsers:
  - lobby, start and identical rosters, movement sync;
  - a player killing the host, with the killcam and kill feed on both;
  - the host's AI killing the remote player, with the AI reason in the killcam;
  - zone death of a remote player;
  - round end, side swap and next round;
  - match restart, and glints and the aimed-at warning between players.
  - **Not tested** with real people on separate PCs.

## Windows program (Electron)

- **Name.** The public version is called SniperValley (SniperYard was taken). Browser storage
  keys keep their `sniperyard.` prefix: they are invisible, and renaming them would reset
  everyone's settings.
- **Why Electron.**
  - It ships Chromium, so the program runs the same WebGL2 code as Chrome and Edge, with no
    changes to the game.
  - It is also the usual base for web games on Steam (with steamworks.js), if that comes
    later.
  - Tauri would make a much smaller download, but it uses the system's web view, and Steam
    support is harder there.
- **The game is served from `http://127.0.0.1:47820`**, not loaded from files.
  - It behaves exactly like `npm run host`: absolute asset paths, `fetch`, and WebSocket to
    the relay all just work.
  - Browser storage (the settings) is kept per address, so the port is fixed and the
    settings survive restarts.
  - A second copy on the same PC moves to the next free port and gets its own settings. That
    is handy for testing LAN on one PC.
- **LAN in the program.**
  - HOST GAME asks the program to start the relay plus the game files on port 47821 on all
    network interfaces. The page then joins it like a browser would.
  - The server lives in the program, not the page, so it survives the reload when the host
    changes map. It stops when the program closes.
  - JOIN GAME connects to `<ip>:47821`, and the game joins as soon as that PC hosts. A fixed
    port means friends only type the IP address.
  - Browsers can join a program's game at `http://<ip>:47821`, the same as with
    `npm run host`.
  - Windows asks the host once whether SniperValley may use the network.
- **Program-only features** are behind `window.desktop`, which `electron/preload.cjs` exposes:
  quit, fullscreen, and host LAN. The browser build doesn't have it and is unchanged. The
  fullscreen choice is saved in `%APPDATA%\SniperValley\window.json`.
- **Switches.** The program asks for the high-performance GPU
  (`force_high_performance_gpu`), and lets sound start without a click, for rejoining after a
  map change.
- **Packaging** uses `@electron/packager` rather than electron-builder. electron-builder
  downloads a signing toolkit that needs symlink rights on Windows (Developer Mode or admin).
  The packager sets the icon with rcedit and has no such step. CI zips the folder with
  PowerShell.
- **Not code-signed**, so Windows SmartScreen warns the first time. A certificate costs money
  every year and is only worth it for a public release; Steam doesn't need it.
- **Tested** in this environment (Linux, software GL, two program windows):
  - start-up, menu, fullscreen toggle and QUIT;
  - one copy hosting, another joining by IP, and a browser joining the same game;
  - the match starting for all three;
  - the packed build (app archive), hosting and joining.
  - **Not tested:** the Windows .exe itself (CI builds it), the firewall question, and the
    GPU switch on a real two-GPU laptop.

## v0.3.1: first game experience fixes

From an hour of play testing. Each point, what I found and what changed.

- **Sprint cancels crouch and prone.** Sprinting needed the standing stance, so Shift did
  nothing when crouched or prone. Now sprint (moving forward, not scoped) stands you up. A
  crouch or prone pressed *while* sprint is held keeps that stance until sprint is pressed
  again, so you can still drop to the ground from a run.
- **Crow sounds.** The caw from the "bee" round was noise through throat resonances: a
  spectrogram showed no pitch at all, a hiss, not a bird. The new caw (`crowCaw` in
  `src/sfx.js`) is a source–filter "kraa": a short "k", then glottal pulses at ~600–700 Hz
  with 5 % jitter, shimmer, a 45 Hz flutter and a croaky stretch (every other pulse weak),
  through an open "aa" (1.2 / 1.8 / 2.8 kHz). The pitch rises a little and falls at the end.
  Measured: median pitch 640 Hz, spectral centroid 1.6 kHz, 3 % of the energy below 900 Hz,
  and 0 % on the buzz meter (an insect drone is a steady pitch below ~700 Hz with its energy
  there). Untested by ear here.
- **Smaller maps.** All three about 25 % smaller (table above), zone steps shorter. The forest
  density, rocks, bushes, logs and flocks follow the area as before.
- **Long shots that don't hit.** Two causes:
  - *Trunks.* Bullets and sight lines tested each trunk as a straight cylinder of 1.15× its
    base radius all the way to the top, while the drawn trunk tapers to a point, is bent up
    to 25 cm and has a wide flared foot. A test rendered 300 random sight lines of 120–480 m
    (is the aim point visible on screen, through the alpha-tested needles?) and fired along
    the same lines. Before, 3 of 13 clearly visible aim points were "hit" by a trunk that
    wasn't there. After, no trunk blocked any of 22 (one crown core did). Trunks are now a
    chain of capsules along the drawn centre line
    (`trunkProfile` in `src/trees.js`), with the flare near the ground. AI sight lines use
    the same shapes.
  - *Ballistics (if switched on).* With drop and wind the bullet falls 0.3 m at 200 m, 0.7 m
    at 300 m and 1.2 m at 400 m, and there was nothing to aim with. The scope now has a
    rangefinder (ranges terrain, trees, rocks and bushes, never people, so it can't find a
    hidden sniper), drop marks under the centre for 200–800 m (labelled 2–8, they move with
    the zoom) and a "HOLD ▲ 0.6 m ◄ 0.1 m" line for the measured range. With the hold-off,
    25 of 25 test shots at 200–330 m hit (21 of 25 without). The AI holds over too
    (`Combat.ballisticAim`): it used to aim straight at you with drop on, so it missed long
    shots.
- **Ghillie man walking while standing still.** The AI only set its speed while walking.
  When it stopped walking because it heard or saw something (investigate, aim), the speed
  stayed, so it kept its walk cycle (and counted as "moving" for spotting). In a 5-minute
  4v4 simulation 25 % of the time an AI was standing but walking. Now any state other than
  walking has speed 0: 0 %.
- **Glints that aren't scopes.** With every scope glint switched off, renders across the
  valley showed nothing glint-like. What remained were the falling needles that "catch the
  sun" and the dust motes toward the sun: a bright fleck now and then, and they fade out when
  you scope in, so there is nothing there to find. They are softer now and only close to you
  (about 1.4 glint-like specks per frame in sun-facing test views before, 0 after). Other
  things that flash: a muzzle flash (a short orange burst, then the bang) and a teammate's
  scope if you stand in front of it. F1 lists recent glints and flashes with who made them.
- **10v10 and 20v20.** Team sizes 1–5, 8, 10, 15 and 20. Spawns fill the slope in rows
  (at least 7–10 m apart), off-screen ghillie characters are culled (skinned meshes can't
  use three.js culling), and the HUD pips and scoreboard compact for big teams. A 20v20 step
  costs ~0.4–1 ms of simulation here. The first tests were a massacre: 18 of 40 dead 10 s
  after the start. The cause was birds: everyone spawned next to some flock, the flocks all
  flushed at the start, every AI turned its scope toward the birds, and the glints did the
  rest. Now a spawn never flushes birds (only walking away and back does), AI snipers settle
  into their spawn spot for 5–13 s before scanning through the scope, and in big teams each
  uses the scope a bit less. 20v20 now: first kill after ~11 s (8 s of play).
- **Team deathmatch** (MATCH tab → Mode). One long round with respawns 7 s after a death
  (the killcam runs first) on your team's slope, at a spot away from enemies. The first team
  to 30 kills wins (10–100), or the team ahead after 15 minutes. The zone stays open. The
  scoreboard shows kills / deaths, the end screen kills, deaths, hits and longest hit. On LAN
  the host decides kills and respawns; each player's state carries which "life" it belongs
  to, so a state from before a respawn can't kill someone again.
- **Friendly fire.** It was already on (you could shoot teammates) but not visible as a
  choice. It is now a MATCH setting, on by default: a team kill doesn't count as a kill and
  costs the team a point in deathmatch. Off, bullets pass through teammates.
- **Sway and holding the breath.** The scope sway was 0.05° standing still, too small to
  notice, so holding the breath didn't matter. Now the aim drifts and rises and falls with
  each breath (about 4 s a breath): ~0.3° standing, ×0.6 crouched, ×0.32 prone, more while
  moving or after a sprint. Shift steadies it to 10 % for 4 s, with an inhale; letting go
  exhales; running out gasps and makes the sway 1.8× for 3 s. A breath bar sits under the
  bolt bar while scoped.
- **Zoom on the mouse wheel.** The scope opens at 2× and the wheel zooms 2–3–4–6–8–10–12×
  (forward in, back out). 12× is about the old fixed scope. The magnification is measured
  against a 70° view, so it is the same on every field-of-view setting. CONTROLS → *Scope
  opens at* can keep the last zoom instead.
- The benchmark's scoped scene zooms to 12× (the old scope). The Valley is smaller now, so
  benchmark results from 0.2.0 and 0.3.1 don't compare.
- Version 0.3.1 and the branch `v0.3.1`, as asked. The release workflow now takes the
  release title and notes for a version from `CHANGELOG.md`.

## v0.4.0: online over Steam

Asked for: "byg steam login så jeg kan spille online med mine venner". There is no separate
login: the game uses whoever is logged in to Steam on that PC.

- **What Steam does here.**
  - **Lobbies:** the host's game opens a Steam lobby, and friends find it through Steam's
    friends list (*Join Game*) or a code.
  - **Transport:** Steam's P2P networking carries the game's messages through Valve's relays.
    Nobody opens ports, and nobody sees anyone's IP address.
  - **No game servers:** the game still runs on the host's PC, exactly like a LAN game, and
    costs nothing to run.
- **App ID 480 (Spacewar).** Valve's public test app, available to every Steam account, so this
  works before the game has its own App ID ($100 through Steam Direct).
  - Steam shows *Playing Spacewar* while the program runs, because Steam starts as soon as the
    program starts, so a friend's *Join Game* reaches it.
  - *Join Game* only works while SniperValley is already running: Steam would start the real
    Spacewar otherwise.
  - Switching to an own App ID is one constant (`APP_ID` in `electron/steam.cjs`). Then Steam
    starts SniperValley for *Join Game* (`+connect_lobby` is handled already) and lobbies are
    SniperValley's alone.
- **Library: steamworks.js 0.4.0.**
  - It ships Valve's Steam API file for Windows, Linux and macOS, so neither the build (CI)
    nor anyone else needs a Steamworks account.
  - The other option, steamworks-ffi-node, is newer and covers Valve's newer networking API,
    but it needs Valve's SDK downloaded separately with a Steamworks developer login.
  - steamworks.js uses Valve's older P2P API (`ISteamNetworking`). Valve calls it deprecated,
    but it still works, goes through the relays, and has unreliable packets (up to 1200
    bytes) and reliable ones.
  - The library loads in the program's main process. The game page reaches it only through
    `window.desktop.steam`.
- **How it fits the LAN code**, which is unchanged:
  - **Host:** the relay (`server/relay.mjs`) runs in the host's program as for LAN, and each
    Steam friend becomes one more relay peer, sending through Steam instead of a WebSocket. A
    host's game can also have LAN players and Steam friends in the same match.
  - **Friend:** the game connects to its own program (`ws://127.0.0.1:<port>/steamnet`), and
    `electron/steam.cjs` forwards each message to the host over Steam. The game speaks the same
    relay protocol either way.
  - **Packets** are one byte of kind plus text:
    - `D` data (a relay message);
    - `O` open and `C` close (a relay peer comes and goes);
    - `P`/`Q` ping and pong.
  - **Keep-alive and timeouts:** pings go both ways every second. 15 s without a packet means
    the other side is gone, and so does Steam reporting that someone left the lobby or that a
    connection failed.
  - **The lobby stays open while the host's game reloads** (a map change) for up to 60 s.
    Friends' games reload too and rejoin by themselves, over Steam. It closes when the host
    leaves or quits.
  - **Steam friends can't host** on someone else's relay. The bridge only accepts the game's own
    page (Origin check), so a web page open on the same PC can't use it.
- **Codes.** A lobby's Steam ID in Crockford base 32. Lobby IDs share their top 32 bits, so a
  code is 7 characters (for example `2DKXX36`). Lower case, O for 0 and I/L for 1 are accepted,
  and so is a pasted lobby ID. A text with a dot or colon is an IP address (LAN) instead.
- **Netcode for the internet** (also used on LAN):
  - **Unreliable positions.** The host's 20 Hz snapshot goes as several messages of about
    0.9 KB, each fitting one Steam packet, sent unreliably. A lost one is simply replaced 50 ms
    later.
  - **Reliable events.** Zone and bird state moved to a reliable `world` message (zone every
    second, birds on change), next to kills, shots, rounds and respawns.
  - **Stale messages are dropped.** Snapshots carry the host's round count (a late one from
    the previous round is dropped), and every position carries the sender's real clock (an older
    one than already received is dropped).
  - **Drawing others.** Other players and the host's AI were drawn by easing toward the
    newest position. Now each is drawn 0.1 s in the past, between the two received states around
    that moment, or extrapolated up to 0.2 s if packets are late. The sender's clock to local
    time is the lowest transit time seen, which follows changes slowly.
  - Measured with the fake Steam at 50 ± 30 ms one way and 3 % loss: a player walking 3 m/s in
    a circle, seen by the friend, frame by frame (5th–95th percentile of speed):
    - before: 1.64–4.44 m/s (stop and jump);
    - after: 2.86–3.18 m/s.
  - **Traffic, 20v20 with one friend:** 76 packets/s and 0.37 Mbit/s both ways. The largest
    snapshot piece is 974 bytes; the largest reliable message (the round roster) is 3.6 KB. Ten
    friends need about 3–4 Mbit/s of the host's upload.
  - **Hits** are still the shooter's call, and the host confirms them. Over the internet that
    can mean being hit just after reaching cover, and that is accepted for games between
    friends.
- **Same version only.** The lobby (Steam and relay) carries the host's version. A friend with
  another version gets a message instead of joining. The relay also refuses older games that
  don't say their version.
- **Menu (program only).**
  - Status line: `STEAM ● LOGGED IN AS …`, or why not. It checks again every 5 s on the menu,
    so starting Steam later works.
  - *Online (Steam)*: friends (FriendsOnly lobby), anyone with the code (Public lobby), or off.
  - The host sees the code with COPY. Friends type it where the IP address went.
  - The player name defaults to the Steam name.
  - Pings: in the lobby list, the friend's note and the Tab scoreboard.
  - A *Join Game* while playing single player reloads into the menu and joins.
- **`steam-log.txt`** in the settings folder logs what Steam did in the last run (lobbies,
  sessions, connects, timeouts), for bug reports from real Steam.
- **The build check:** CI runs the packed `SniperValley.exe --steam-selftest=<file>`, which
  only loads Steam support and writes the result, so a missing native file fails the build. The
  native files are unpacked from the app archive, and `steam_api64.dll` also sits next to the
  .exe.

### Testing online play (without Steam)

`scripts/fake-steam/` stands in for Steam: `backend.mjs` is the "Steam servers" (lobbies, P2P
packets with a simulated internet), and `index.cjs` replaces steamworks.js in each copy of the
program.

```
npm run build
node scripts/fake-steam/backend.mjs --latency 50 --jitter 30 --loss 0.03
# two copies of the program, each its own Steam user and settings folder:
SNIPERVALLEY_FAKE_STEAM=$PWD/scripts/fake-steam/index.cjs FAKE_STEAM_ID=1001 FAKE_STEAM_NAME=Host npx electron .
SNIPERVALLEY_FAKE_STEAM=$PWD/scripts/fake-steam/index.cjs FAKE_STEAM_ID=1002 FAKE_STEAM_NAME=Friend SNIPERVALLEY_USER_DATA=/tmp/sv-friend npx electron .
```

`FAKE_STEAM_OFF=1` acts as if Steam isn't running; `SNIPERVALLEY_QUERY=norender` adds URL
options. The backend also takes test commands (a friend's *Join Game*, statistics).

- **Tested** that way (two copies of the program, driven by Playwright, at 40–50 ms ± 20–30 ms
  and 2–3 % loss):
  - hosting, the code, joining by code and by *Join Game*;
  - pings, settings and roster, positions agreeing;
  - smooth movement, kills both ways, a respawn and scores;
  - a friend quitting, the host leaving, a map change with automatic rejoin;
  - another version, a wrong code, *Join Game* during single player, no Steam (LAN only);
  - 20v20 traffic;
  - the LAN tests from 0.3.1 (deathmatch and elimination in browsers, the browser test on
    `npm run host`) still pass;
  - the packed Linux program loads Steam support from the unpacked files.
- **Not tested:**
  - **real Steam:** the steamworks.js calls are checked against its source and types, and on
    Linux it loads and reports that Steam isn't running, but no lobby or packet has gone through
    Valve;
  - real internet conditions;
  - the Windows .exe with Steam (CI loads the module only);
  - the Steam overlay (Shift+Tab). It is left off, because steamworks.js turns it on with
    Chromium switches (in-process GPU) that could cost frame rate.

## Known limitations and ideas

- LOD transitions are hard switches; dithered cross-fades would hide popping.
- The AI uses straight-line movement with local trunk avoidance (no navmesh), which is enough
  for open slopes.
- AI don't use the sun direction (glare). The glint dims under clouds but ignores the sun
  angle. Both are cheap next steps if the designer wants sun-side tactics.
- Songbirds don't react to where players are, only to gunfire. Birds going quiet near a
  hidden sniper would be a nice, subtle cue.
- Bird motion is analytic and the flocks don't avoid trees.
- Grass blades can poke through fallen logs.
- Light shafts are screen-space, so they need the sun on screen or near it.
- The light shafts don't affect the AI. Looking into the sun is harder only for the player.
- No points or ranking (out of scope).
- Online play is between friends: the host's game decides everything and trusts each player's
  hits (no cheat protection), there is no host migration, and a friend who joins during a
  deathmatch waits for the next match. Joining a running deathmatch would be a good next step.
- The Steam overlay (Shift+Tab, invites from inside the game) is off; see v0.4.0.

## v5.0: player-requested updates

Asked for (in Danish) as one list. Each point, how I read it and what changed.

- **"Flere sten … og i dag kan man ikke kravle over dem"** (more rocks, and you can't climb
  over them).
  - Rock count 340 → 640 per reference area, with about 12 % placed as outcrops (a big rock with
    2–5 smaller ones leaning on it). Rocks keep clear of trunks, lean with the slope and are sunk
    so no side floats above the ground (the old ones did on slopes).
  - Each rock variant gets a height map of its drawn top surface (rays straight down onto the
    mesh, 36 × 36), baked per placed rock into an 18 × 18 world grid (`rockTopAt` in
    `src/rocks.js`). `World.groundAt` is the terrain or the highest rock/wall/building top.
  - The player (`_move` in `src/player.js`): an obstacle up to `stepHeight` (0.55 m) is walked
    onto; higher blocks you (sliding along it). Holding forward against something up to
    `climbHeight` (2.4 m) for 0.22 s, or pressing jump, climbs onto it: up first, then over the
    edge, 0.35–0.6 s. Steps up and down are eased in the camera instead of popping.
  - Bullets and sight lines march through the rock's footprint against the same height map
    (they used to hit a sphere that reached well above the drawn rock, the same problem the
    trunks had in 0.3.1). The AI still walks around rocks.
  - Test (Narrow valley, 12 rocks 0.8–2.2 m high, walking straight at them for 4 s): on top of
    9; the other 3 were walked around because a neighbouring rock or trunk pushed the player
    aside.
- **Slide.** Crouch while sprinting (and faster than walking): 9.2 m/s, slowed by 6 m/s² on
  level ground, sped up downhill, steered a little with the mouse, ending crouched below
  2.4 m/s (about 1.6 s and 9 m on level ground in a test). Jump ends it with a hop. It counts as
  a loud footstep for the AI. Others see a crouched player moving fast (no new pose, so the
  network message and hit boxes are unchanged).
- **"Ikke noget som indikerer at banen stopper sidelæns"** (nothing shows where the map ends).
  A dry-stone wall along the whole edge, 2.3 m (Ravine) to 2.9 m (Valley) high, with a low weir
  across the river. **Replaced by mountains in v5.1** (below).
- **"Default skal cirklen …"**: read as "the circle (radial zone, *toward the water*) should be
  the default". It is, and saved settings from before 5.0 switch to it once (`zv: 5` in the
  saved match settings).
- **The river.** Deep water used to be a wall. Now the deep channel sweeps you downstream at
  5 m/s (toward −X, the way the surface pattern flows, now about 2 m/s) and into the middle of
  the channel; you can barely steer and can't scope or fire. It drowns you in 3.5 s (*RIVER ✕*
  in the kill feed; in deathmatch you respawn as after any death). The shallows pull at you a
  little. White water streaks show the current. On LAN/Steam the drowning player reports it,
  like a zone death.
- **Gunshot "like an air rifle".** Measured on the rendered buffers (48 kHz):

  | | Peak | RMS 0–100 ms | RMS 0–500 ms | Crest | Audible for |
  |---|---|---|---|---|---|
  | old blast | −0.4 dBFS | −18.8 dB | −25.6 dB | 18.4 dB | 0.22 s |
  | new blast | −0.3 dBFS | −7.6 dB | −12.5 dB | 7.3 dB | 2.8 s |

  So the old one was a click with almost nothing behind it. The new one starts with the bullet's
  N-wave crack (the whip), then a 3 ms blast wave, a saturated hot-gas burst, a chest thump made
  of filtered noise (no tone, so no "bee"), tree reflections, the far slope answering at
  0.4–0.9 s and a rumble rolling away. Distant reports are a little louder and less muffled,
  and the near-miss crack radius is 50 m. **Untested by ear here**, as before.
- **Tuscan Hills.** Same concept as the valleys. 2–3 hamlets per slope on flatter benches
  (3–6 houses along the contour, sometimes a tower), plus lone farmhouses and ruins. Houses are
  one convex solid each (walls plus gable roof: 7 planes), ruins are 4 broken walls of
  1.1–3.6 m in pieces with gaps. Everything is drawn with one procedural masonry shader (dry
  stone, rubble with mortar, ochre plaster falling off in patches, terracotta tiles) with a
  derivative bump that fades out with distance. Trees: cypresses near the hamlets and on the
  ridges, olive groves, umbrella pines; open dry-grass hillsides between the groves.
- **Beech River.** New `lowland` terrain: the same river cross-section with a cut bank, then
  gentle rolling ground (ridges only 8–9 m) and low wooded hills instead of mountains. A broad
  river (12 m deep channel half-width). Beeches are a new broadleaf tree builder: a trunk that
  forks into limbs and a dome of leafy twig cards on the crown shell with normals bent around
  the crown's centre. Fewer, much bigger trees (7.2 m spacing), little undergrowth, a leaf-litter
  ground texture and patches of planted spruce.
- **Graphics** ("looks like something from ten years ago"). The biggest single difference in
  screenshots was the first-person rifle (plain cylinders and boxes), now a detailed modern
  rifle with stippled cerakote, anodised and blued metal, rubber and coated glass. Also: a
  light sharpening pass (`render.sharpen`), more contrast, less fog, fuller grass. The Windows
  build now runs `npm run assets`, so releases get the CC0 photoscans; the procedural textures
  remain the fallback if the download fails. **The real Poly Haven API is still untested
  from here** (blocked); CI is the first real run, and colours may need tuning
  (`assets.adjust`).
- **Kill marker.** Your kills get a skull at the body (head height) with the distance for 8 s,
  clamped to the screen edge with an arrow when off screen. Only your own kills.
- **UI.** Rounded, glassy (backdrop blur) panels in olive drab and khaki, a segmented tab bar,
  styled selects and sliders, pill-shaped HUD pieces. Every id and class the code uses is kept.
- **Start screen with art** (asked for afterwards: "opgradere layout med Higgsfield"). Six
  pictures generated with Higgsfield's Z Image model (the free plan's model): key art (a second
  try put the sniper on the right so the menu on the left doesn't cover him) and one picture per
  map. They are WebP files in `public/ui/` (about 1.1 MB together). The menu moved to the left
  over the key art, the map dropdown became picture cards (they drive the old, now hidden,
  select, so the LAN rule "the host chooses the map" still greys them out), and the loading
  screen shows the map being loaded.
- **"Closer to 2026 than 2016"** (after upgrading Higgsfield): the user wants the existing world
  upgraded (trees, houses, water, ghillie suit, rocks, leaves), not new objects. (A first try with
  new landmark props was removed at once.)
  - *Textures* (`src/hftextures.js`, files in `public/hf/`): every ground, bark and wall texture
    and every foliage/ghillie card is a generated photo. Surfaces are made seamless (an offset
    blend), get a height map from the high-passed luminance and a normal map from that, packed
    like the procedural bakes (albedo + height, normal + roughness), so the existing terrain,
    tree and rock shaders use them unchanged. Cards are generated on magenta and keyed to alpha,
    colour-matched to the old palette (so camouflage still works) and bled into the transparent
    texels. The photoscans (CI) still win for the conifer ground. `?hf=0` shows the old look.
  - *Houses* (`src/models.js`, `Buildings._modelHouse`): three textured house models (farmhouse,
    cottage, ochre village house; a tower house came out grey and was dropped), each on a stone
    plinth that levels the slope, with a light copy beyond 90 m (effective). The collider is the
    same convex house solid as before. Ruins stay procedural, now in photo stone.
  - *Rocks*: three 3D rock models replace the icosphere boulders; the height maps for walking,
    climbing and bullets are baked from the models exactly as from the old meshes.
  - *Walls*: the masonry shader uses the photo walls with their normal maps (a derivative bump
    from the photo's height was pixel noise, and texture reads inside the per-face branches had
    undefined mip levels).
  - *Water*: the mirror image skipped every near tree for speed, so the river reflected a bare
    bank and the sky and looked milky; light copies of the near trees now stand in during the
    reflection. Foam and white water read a real noise channel (they read a constant before), and
    there are finer ripples near the camera.
  - Size: about 14 MB of textures and 2.9 MB of models in the repository.
- **Version 5.0.0** ("kald denne version 5.0"); the start screen shows *VERSION 5.0 ·
  PLAYER-REQUESTED UPDATES*. LAN and Steam players need the same version, as before.
- **Not done / to check on a real PC:** frame rates with the new rifle, crowns and walls; the
  photoscans in the CI build; the new gunshot by ear; shot distances on the new maps.

## v5.1: mountains around every map

Asked for: "the stone wall that marks the edge should be terrain or mountains instead; you
should not see any more of the map, just sky", and "every map must show clearly where it ends,
closed off by mountain or terrain, whether it looks real or not".

- **The mountain ring** (`Terrain._rim` in `src/terrain.js`, part of the height field, so
  bullets, sight lines, the water reflection and the AI's line-of-sight all see it): measured
  by the distance outside the play-area rectangle (`edgeDist`, rounded at the corners), the
  ground rises from exactly the edge to a crest `rimHeight` above the ground there (or above
  80% of the ridge height, so the valley ends, where the river runs out, get as high a wall),
  `0.6 × rimHeight` further out. The profile is steepest at the foot (a cliff, about 70°) and
  rounds off at the crest; the crest has peaks and saddles, the face buttresses and gullies,
  and behind the crest the mountain mass keeps climbing. `rimHeight` follows the map:
  0.21 × the map's width, 30-70 m (Ravine 32 m, Narrow 44, Tuscan 50, Beech 55, Valley 61).
- From anywhere in the play area the mountains rise at least ~15° above the eye in every
  direction (a horizon check in the tests), so nothing beyond them shows but sky (and, in some
  directions, higher mountains further back).
- **Nothing grows on them**: `isFree` now refuses everything outside the play area and keeps a
  2.5 m strip clear at the foot; the scenery forest outside the play area is gone (thousands of
  impostor trees fewer to draw).
- **Look**: the terrain shader projects the rock texture on steep faces (no streaks down a
  cliff), and darkens and warms the rock outside the play area with faint bands. Tuscany's rock
  comes out as warm sandstone, the others as grey rock. The mesh keeps its 2 m spacing over the
  faces and crest.
- The river runs into the mountain wall at both ends of the valley.
- The stone wall (`EdgeWall`) and the `wall` map setting are gone.


## v5.2: the small details

Asked for: "if you were to bring the game experience as close as possible to a sniper in Call
of Duty or Battlefield, what would it take?", then "it must still be a sniper-only game: it's
more the features like sound, graphics standards, hearing close shots, breathing and so on,
all the small technical details". So no new weapons, modes or progression: only the feel.
Most of it lives in `src/feel.js`; the sounds are in `src/audio.js` (synthesised like the
rest; each can be replaced by a recording, see the README).

- **Your hearing** is now a low-pass filter on everything from outside your head (`hearing`
  in `audio.js`), and the sounds inside it (breath, heartbeat, ringing ears, the hit tick) go
  to their own `body` bus that skips it (AUDIO → Breath & heartbeat sets its volume). The
  ambience has its own duck gain.
- **Suppression** (`Feel.nearMiss`, `Feel.nearImpact`): a bullet whose closest point to your
  head is within `feel.suppressRadius` (6 m), or that lands that close, suppresses you by
  k = (1 − miss/6)^0.7 (impacts: 0.85 × (1 − d/6)). It:
  - closes the hearing filter (down to ~650 Hz at k = 1) for 0.1-0.5 s and lets it open over
    about a second, and dips the ambience;
  - rings your ears when the miss was under 1.6 m: a single 3.5-4.1 kHz sine fading over a few
    seconds (one sine only: two close ones would beat, which is a buzz);
  - jolts the aim by up to `feel.flinch` (0.3°) in a random direction, half that prone; it
    settles in half a second, like the recoil;
  - drains the colour, darkens and blurs the edges of the view (`uSuppress` in the final pass);
  - wears off over `feel.suppressTime` (1.6 s); meanwhile the sway is up to 2.2× and the
    breathing and the heart are faster (`player.stress`).
- **The crack** now seems to come from where the shock wave left the bullet's path (0.44 × the
  miss distance back toward the shooter, the Mach angle at 850 m/s), and a bullet within 4 m
  also tears the air: a short broadband hiss whose source runs along the bullet's path past
  your head in 50 ms. A bullet landing within 9 m adds a thud and a patter of dirt, needles or
  splinters coming down. There are still no pitch sweeps or tones in the insect band
  (100-700 Hz): see the measurements below.
- **Breathing** follows the phase that already moves the reticle (`player.breathPhase`): an
  inhale starts at the bottom of the swing and an exhale at the top, each lasting most of the
  half breath. Through the scope it is quiet; after a sprint (fatigue) or out of breath it is
  a pant you also hear unscoped. Breath is noise through a moving formant, not a tone.
- **Heartbeat**: while you hold your breath it comes up after 0.6 s and grows as the breath
  runs out (64 bpm calm, faster with fatigue, stress and the breath hold); also when winded or
  under fire. "Lub-dub" is two low-passed noise thumps (94% of the energy below 700 Hz but
  no pitch). Each beat while holding the breath scoped twitches the aim by `feel.pulse`
  (0.00045 rad, about 4 px at 12× on a 1080p screen), the only thing that still moves it.
- **Rifle foley**: cloth and cheek as the rifle comes up (scopeT leaves 0) and down (leaves
  1), one detent click per zoom step. The bolt got its slides back and forward, the ejector's
  tick and the case landing 0.7-0.85 s later where you stand (`casingSurface`: rock or a wall
  you stand on rings with a few bounces of high inharmonic partials; forest floor ticks; grass
  thumps; mud and water swallow it). In first person the case flies out of the ejection port
  to the right at the end of the back stroke (`Viewmodel._updateBrass`); it lives in camera
  space, so turning the view swings it the other way, as if it stayed in the world.
- **Your own shot** compresses your ears: the hearing filter closes to ~4 kHz 35 ms after the
  shot (after the onset, so the crack is untouched: the first 30 ms measure the same with and
  without), for 50 ms, opening over 0.3 s; the ambience dips by 60%. Shots within 40 m do the
  same, less. The view gets a small roll punch; through the scope the picture jumps (a short
  vertical blur, `uKick`) and the eye box flashes.
- **The scope's eye box** (`uEye` in the final pass): a real scope only shows a full picture
  with the eye exactly behind it. The offset follows how fast the view turns (screen widths
  per second), walking with the rifle up, and the recoil; a dark crescent closes in from the
  side the eye has slipped toward. As the rifle comes up the picture opens from a tunnel
  (0.22 s). GRAPHICS → Scope eye box turns it off.
- **Heat mirage** (`uMirage`): fine wavy bands in the scope picture that boil upward and drift
  with the crosswind (the wind's component across your line of sight, so you can read it like a
  wind flag with ballistics on). Strength grows with the rangefinder distance (140-650 m), the
  magnification (3-9×) and the sunshine (clouds dim it). Up to ~3 px at 1080p. GRAPHICS →
  Heat mirage turns it off.
- **Hits**: a tick right away (head: a crisper double tick) and the far-off thump of the hit
  coming back at the speed of sound. AUDIO → Hit sound.
- **Prone muzzle dust** (`Effects.blastDust`): a shot fired prone with the muzzle within 1.4 m
  of the ground kicks up five low puffs pushed forward and to the sides. Everyone sees it (it
  is a giveaway, as in real life); the AI doesn't use it yet.
- **Graphics presets** (`GRAPHICS_PRESETS` in `config.js`, GRAPHICS → Quality preset and
  `?quality=`): low (70% scale, low shadows, no AO, bloom, shafts, reflections or MSAA, 40%
  grass), medium, high (the default look) and ultra (high shadows, 1.5× grass, pixel ratio up
  to 2). Any change to a single option shows *custom*. MSAA and grass need a reload.

**Measurements** (each sound rendered offline through the real chain; peak in dBFS; "pitch"
is the share of 40 ms windows with a real pitch whose fundamental is in 100-700 Hz):

| Sound | Peak | Pitch in 100-700 Hz | Energy below 700 Hz |
|---|---|---|---|
| Crack at 1 m with the air tear | −2.2 | 0% | |
| Ringing ears | −31 | 0% (a 3.5-4.1 kHz tone) | |
| Breath, calm in/out | −33 / −32 | 0% | 3% |
| Breath, winded | −21 | 0% | |
| Heartbeat, full | −18 | 0% | 94% |
| Scope in / out, zoom click | −27 / −32 / −31 | 0% | |
| Bolt with the case on rock | −14 | windows flagged by the high partials | 0% |
| Hit tick + thump at 300 m | −23 | 0% | |
| Bullet into the ground 3 m away | −8 | 0% | |

The bolt (old clicks too) trips the pitch meter because its high clicks and the case's partials
repeat at multiples of their short periods; with no energy below 700 Hz it can't sound like an
insect. As before, **none of this has been checked by ear here**.

**Tested** (headless, swiftshader): the scope-in foley and tunnel, 4 zoom clicks to 12×,
breathing alternating in/out every 2 s through the scope with no heartbeat, the heartbeat
coming up while holding the breath (4 beats in 3.8 s, rising strength) with no breathing and
a 0.0004 rad twitch per beat, the eye box on a fast swing, suppression at 0.92 with a 0.08-0.12°
flinch wearing off in 2.5 s, the own-shot kick, mirage 0.75 at 520 m and 12×, the case
ejected to the right, the bolt getting the surface, prone dust (5 puffs), panting after a
sprint, and no page errors. One run of the swing screenshot came out magenta; two reruns of
the same sequence didn't, so it looks like a swiftshader glitch, but tell me if you ever see
a pink scope picture.

### v5.2, after playing it

Asked for: "in a game there is no way to choose another game mode and get back to the lobby: make
a button to the lobby both in a game and after a round", "there are lots of small specks
glittering in the game, what are they, can we remove them?" and "the sniper sound is still
hideous, can it sound more like a smeld (a sharp bang)?".

- **LOBBY** (`backToLobby` / `enterLobby` in `main.js`): in the pause menu and on the end screen.
  Single player: back to the start screen (state `menu`); SINGLE PLAYER starts a new match with
  the settings chosen there. LAN host: everyone goes back (a `lobby` message; joined players stay
  in the session and wait, and the host's next START MATCH sends the usual `round` that puts
  them in again). Joined player: LEAVE TO LOBBY leaves the host's game (as LEAVE GAME did); the
  host's own leave button is now END LAN GAME. The pause menu's buttons moved above the settings:
  they were at the bottom of a long, scrolling panel, which is probably why nobody found them.
- **The specks** were `particles.js`: needles and bark drifting down under the canopy and dust
  motes that light up toward the sun. They are off (`render.particles`, GRAPHICS → Drifting
  needles & dust).
- **The gunshot** (`muzzleBlast` in `sfx.js`; the v5 one is kept as `muzzleBlastV5` for the
  comparison): a crack and a sharp blast wave (1.6-2 ms positive phase) with a 3 ms burst of
  bright noise, a low-mid punch over in ~80 ms and a short low thump, the ground reflection and
  seven trunk reflections in the first 70 ms; only the first 60 ms go into a soft clipper (the
  dense front of a real shot), the rest stays clean. The valley's echo (`_valleyIR` in
  `audio.js`) was white noise from t = 0, which put a hiss on every shot: now it is five
  distinct echo bursts, dulled more the later they come, and a low-passed diffuse roll that
  starts once the shot is over. Measured through the whole chain (own shot):

  | | v5 | v5.2 |
  |---|---|---|
  | Peak | −0.8 dBFS | −1.1 dBFS |
  | RMS, first 100 ms | −8.1 dB | −10.9 dB |
  | Energy in the first 100 ms | 37% | 93% |
  | Above −20 dB of the peak until | 250 ms+ | 74 ms |
  | First echoes | −5 / −6 dB | −15 / −19 dB |
  | Tail (0.1-3 s) RMS | −20 dB | −36 dB |

  No pitched windows in the insect band. Still **not checked by ear here**.
- **Played, the short one was wrong too:** "still not it, it should be much more gu-DISHHH. A
  rifle: a short, loud bang. Now it sounds like a lame, dull parlour rifle. It must be much more
  shrill, almost like a whip cracking: dishhh." It kept most of its energy below 1 kHz (a thud), and
  the ear compression after your own shot (a low-pass closing to ~4 kHz 35 ms after the shot)
  cut the highs right after the crack. Now (`muzzleBlast`; the short one is `muzzleBlastShort`):
  a crack and a very sharp blast wave (1.2-1.5 ms) with a burst of bright noise ("DI"), bright
  noise (mostly 2-8 kHz) hissing on for ~0.4 s with 36 dense, bright trunk and ground reflections
  in the first 150 ms ("SHHH"), and a small low thump and body under it ("gu"). Gunshots no longer
  close the hearing filter (bullets cracking past still do), and the valley's echoes are brighter.

  | Own shot, whole chain | v5 boom | short (first v5.2) | whip crack (now) |
  |---|---|---|---|
  | Energy above 2 kHz, crack (0-50 ms) | 34% | 15% | 66% |
  | Energy above 2 kHz, after it (50-400 ms) | 3% | 7% | 92% |
  | Energy in the first 100 ms | 40% | 94% | 96% |
  | Above −20 dB of the peak until | 250 ms+ | 82 ms | 140 ms |
  | First echoes | −7 dB | −13 dB | −18 dB |

  RMS in the first 100 ms is −13 dB (the short one −11), but the energy sits where the ear is
  most sensitive (2-5 kHz), so it should sound louder, not quieter.
- **"Your own shot is perfect, the others' are a bit worse."** Others' shots were played slower
  with distance (1/(1 + d/1200): 20% lower at 300 m, a dull thud), filtered hard by the air
  (down to 2.4 kHz), drowned in echo (send up to 1.4) and dulled by the HRTF panner, which took
  about half of the crack's highs (measured against an equal-power panner: 31% vs 56% of the
  crack above 2 kHz at 60 m). Now: no slow-down, the air low-pass is 20 kHz / (1 + d/400) and
  never below 4.5 kHz, the echo send is 0.35 + d/600 (at most 0.9), level 65 / (d + 35), and a
  +6 dB shelf above 2.2 kHz makes up for the HRTF, which stays (it tells front from behind).

  | Others' shot | crack above 2 kHz (before → now) | hiss above 2 kHz | echo vs. shot |
  |---|---|---|---|
  | 60 m | 31% → 58% | 62% → 84% | −16 → −16 dB |
  | 150 m | 31% → 54% | 43% → 89% | −13 → −17 dB |
  | 300 m | 53% → 56% | 41% → 84% | −9 → −16 dB |
  | 600 m | 36% → 76% | 52% → 73% | −10 → −13 dB |
- **"When you choose a map it loads at once; it should only load when the game starts."**
  `selectMap` marks the map (`pendingMap`, the cards and the MATCH tab follow `hud.selectedMap`,
  the button reads PLAY <MAP>). Starting a game (SINGLE PLAYER, RESTART / NEW MATCH, R) with
  another map chosen saves it and reloads the page with a one-shot `sniperyard.autostart` flag in
  sessionStorage; the new page goes straight into the match and waits for a click (the mouse
  and the sound need a user gesture). A LAN host's START MATCH runs the old map change: everyone
  reloads into the map and the host starts the match again once they are back.

### Megascans on the Valley

Asked for: "I have downloaded new glb assets into public/assets in the repository. Try to dress
one of the maps with them and see if we get closer to something 2026 than 2016 as today."

- **What came in**: twelve Quixel Megascans models from Fab (`generator: fab-model-conversion`,
  the "mid" glTF download): two mossy rocks and a rock cluster, two flat ground rocks, a 7.8 m
  mossy fallen trunk, a branchy log, a broken birch snag, an uprooted tree with its root plate,
  two "fallen pine" scatters (mostly a patch of needle floor with a twig), a patch of surface
  roots and a mushroom. 2-14k triangles each but three 2048 px textures, 9.5-17 MB per file.
- **License**: Megascans on Fab are under the Fab Standard License, which does not allow sharing
  the files. They were uploaded to `public/assets/` on `main` of this public repository; they
  should come out of it (and its history) and live in a private place. Nothing of them is
  committed on this branch: the work copies sit in the git-ignored `public/assets/megascans/`.
- **`npm run megascans`** (`scripts/megascans/optimize.mjs`, gltf-transform + meshoptimizer +
  sharp, dev dependencies): from `megascans-src/` (git-ignored and outside `public/`, so the
  165 MB of originals don't go into every build; also `public/assets/megascans/source/` or loose
  `.glb` files in `public/assets/`), skipping Windows "- Kopi" duplicates, it simplifies each model to a budget
  for its kind (rocks, logs and uprooted trees ~2400-2600 triangles, the snag 1300, the mushroom
  900), scales the textures to 1024 px WebP, meshopt-compresses it, and writes a far copy (about
  a fifth of the triangles, 512 px). 12 models: 11 MB in all, 0.7-0.9 MB per near copy. It
  writes `megascans.json` with each model's role, guessed from the name and the shape (flat
  pieces are patches whatever the name says: the "fallen pine trees" are mostly forest floor).
- **In the game** (`src/megascans.js`, only on maps in `megascans.maps`, now the Valley; a
  missing folder means the game as before; `?megascans=0` compares):
  - rocks: the mossy rock (`rock-boulder`) and the rock cluster and flat ground rock
    (`rock-slab`) replace the generated boulders. Their tops are still baked into height maps,
    so walking, climbing, bullets and sight lines follow the drawn rock. Flat scanned rocks lie
    along the slope and are buried by a third of their own height (the generated rocks' fixed
    burial buried them whole);
  - fallen logs (`log`): fitted to the procedural logs' frame (trunk axis from the middle third
    of the model), so their colliders are the same capsules; a scanned trunk keeps its moss on
    top (only a little roll);
  - stumps (`snag`): the birch snag, collider from its mid-height radius;
  - 14 uprooted trees (`uprooted`): the root plate collides as a wide stump, the trunk as a log;
  - 260 patches of forest floor and mushrooms at the foot of some logs and stumps: no collision,
    no shadows, drawn within 160 m and 30 m (zoom-scaled).
- **`LodInstances`** (`src/lodinst.js`): every frame each piece in view goes to its near copy
  within 70 m (zoom-scaled: through a 12× scope that is 840 m) or its far copy beyond; pieces out
  of view are not drawn (the generated rocks were all drawn, all the time). Valley, measured
  (triangles drawn in a frame, shadow pass included): close views 3.7-3.9 M before, 1.6-1.7 M
  now; through the scope at 6× and 12× 4.1 / 4.0 M before, 1.8 / 1.6 M now.
- **Brightness**: "why are the pictures so dark?" Megascans are calibrated much darker than the
  game's own textures (mean linear albedo: mossy rocks 0.024-0.055 and the uprooted tree 0.042,
  against the game's rock 0.23, barks 0.13-0.14, forest floor 0.09), so they stood out as black
  lumps. `npm run megascans` now measures each model's albedo (`megascans.json`), and the game
  lifts it to a target per role (rocks 0.14-0.15, wood 0.11-0.12, patches 0.085), never darker
  and at most 4×. The rest of the darkness in those pictures was the scene: the low afternoon sun
  (13°), the shade under the trees, and some shots taken against the sun.
- Not done yet: the other maps, the trees themselves (the biggest step toward a 2026 look; the
  European Beech pack waits for its Unreal export), Megascans ground surfaces for the terrain, and
  grass. The patches' ground colour does not always match the terrain under them.

### A stylized Ravine

Asked for: "my vision of Battlefield-like graphics is unrealistic and doesn't fit where we are.
Will you redo a map, the Ravine. Away from photorealism, heavy PBR materials with many maps and
high asset complexity; toward stylized / semi-stylized like Fortnite, Apex or Overwatch: a clear
silhouette, strong colours, simpler materials that still look good, a more gamey and forgiving
look, better performance and faster iteration. Still natural: water, trees, crows, a man in a
ghillie suit, stumps, rocks."

- **`style: 'stylized'`** on the map (`MAPS.ravine` in `config.js`, `CONFIG.map.style`). The
  rest of the game reads it; every system works the same, only how things are drawn changes.
  - Light: sun at 36° (warm, 3.0), clear sky (turbidity 2), thin blue fog, saturation 1.28. The
    fill comes mostly from a neutral sky / green-bounce hemisphere light (1.6) and less from the
    sky's environment map (0.55): the deep-blue sky map turned warm sand and rock grey-blue in
    the shade.
  - Matte: rough surfaces (ground, rocks, bark, cloth) no longer mirror the sky
    (`STYLIZED_MATTE` in `shaders.js`, roughness 0.35-0.75 fades the reflection to 15%). Seen at a
    low angle, the sky reflection turned the flat river banks into blue-grey glass. Glossy things
    (rifle, scope) keep it.
  - No photo, Higgsfield, Megascans or rock-model textures; the textures are baked painted
    versions (`createStylizedTextures` in `textures.js`): broad blotches and a few soft brush
    strokes, almost no fine detail, soft normals. Grass saturated green, forest floor warm soil
    and moss, rock in two cool greys with light facet edges, the banks light warm sand, barks in
    broad bands. The drawn foliage and ghillie textures get more saturation and 12-step
    posterising (`stylizeCanvas`).
  - Trees (`buildStylized` in `trees.js`): spruce and fir are 4-6 stacked tiers, each a cone with
    a jagged, drooping rim; pines are 4-6 round lumps. Solid, opaque meshes (no alpha cards),
    coloured from a 4 × 64 colour ramp (`rampTexture`: dark at the rim, light at the top) and a
    little ambient occlusion in the vertex colours; LODs have fewer tiers and segments. Same
    trunks, colliders and sight-line profiles as before. Snags keep their old shape.
  - Bushes: solid clumps of 3-5 lumps (`buildStylizedShrub`) instead of alpha cards.
  - Rocks: the same generated shapes with less detail and flat facets (non-indexed normals).
  - Water: turquoise (deep 0, 0.085, 0.1; shallow 0.05, 0.27, 0.27). Post: softer vignette, no
    grain, less sharpening.
- **The snipers** (`stylizedsniper.js`, now `sculptedsniper.js`; asked for: "in the Ravine the character may also change to match"; then "the
  map is getting there, but the person still isn't: give it a new go with all the effort you
  can"). The first try (solid jagged skirts on capsules) read as a bush on sticks; the second
  is a sculpted figure:
  - **Sculpted from distance fields** (`sculpt.js`): round cones, ellipsoids, rounded boxes, tori,
    and shells that follow another surface (vest panels, belt, goggle strap), blended with
    smooth unions (k = 2-60 mm) and carved with smooth subtractions, like clay. Each piece is
    its own closed surface with its own resolution (body 15 mm, face 4.8 mm, gloves 4 mm,
    goggles 4.2 mm...), so they meet in crisp seams like real cloth and gear.
  - **Meshing**: narrow-band surface nets (a 4× coarser grid first; only coarse cells within
    1.25 cell diagonals of the surface are refined), one Newton step onto the true surface,
    normals from the field's gradient. Then meshoptimizer's `simplifyWithAttributes` (colour,
    camo, roughness and gear weight count as error, so colour edges stay) down to 1 mm of error
    near (LOD0) and 5 mm far (LOD1): about 190 000 → 26 000 → 4 800 triangles, leaves included.
  - **Shading baked per vertex**: ambient occlusion from the whole figure's field (two scales:
    creases 1-4 cm and cavities 6-13 cm; half strength on the face, which sits deep in the hood),
    roughness, and two masks. `aCamo` 1 = woodland camo and 2 = face paint, both drawn by the
    shader from the bind-pose position so they are crisp at any mesh density and stick to the
    body. `aGear` = the per-sniper gear colour (`sniperparts.js`). Plus a soft rim light (fresnel
    0.22).
  - **Rig**: modelled in an A-pose (arms 0.8 rad out, legs 0.1) so no two limbs blend; the
    skeleton is bound in that pose (`BIND_POSE`) and the game's poses replace it. Skin weights:
    each bone's distance to the point (from its own shapes) falls off over 2 cm beyond the
    nearest bone, then two smoothing passes over the mesh, the top 4 kept. Leg bones only weigh on
    their own side. The face, eyes, goggles and gloves are rigid on their bone; the knee pads are
    on the shins, the boots on shin and foot; the mantle only follows the torso, neck, head and
    upper arms (a cape that follows the thighs swung through the body when kneeling).
  - **The ghillie** (`sniperFoliage`): leaves are folded along the midrib (two halves, each
    shaded flat) with a slight curl, dark at the root (0.5× and the root's occlusion) to light
    and a little warmer at the tip, 14% dry. They grow on the mantle (everything facing away
    from the body, 360), the hood (flowing back, the face and goggles kept clear, 70) and the
    outer and back sides of the limbs (150, pointing down the limb), at least 3 cm apart, lifted
    10-35° off the surface. Each takes its root's skin weights and sways (`aSway`) with the
    existing wind shader. Then 44 jute strands from the cape's hem and the shoulders, six grass
    tufts and the radio's antenna. Far away: 40% of them, as flat diamonds.
  - **Rifle**: sculpted the same way (stock, scope, suppressor, bipod, burlap wraps, leaves),
    near and far versions; the bolt handle is a separate piece so first person can work it. The
    hands follow it by the existing two-bone IK, which now also runs for the stylized snipers.
    Standing and crouching (not aiming) they carry it across the body (`SCULPT_RIFLE`).
  - **First person**: the same rifle, raised 8 mm and moved 4.5 cm forward so its scope sits where
    the old one's did (on the eye when aiming) and the stock clears the camera, the same
    gloves (the right fist round the pistol grip, the left hand cupped under the fore-end) on
    camo sleeves with leaves. The viewmodel's lights take the map's sun and sky colours; the
    leaves are lit the same on both sides.
  - **Variation**: per sniper index, one of four gear colours, a camo offset (the blobs fall
    elsewhere) and one of four leaf tones.
  - **Cost**: built once per load in a worker (`sniperworker.js`) that starts before the
    terrain; about 1.5-2.3 s on one core (the sniper 1-1.8 s, the rifle 0.25 s, first person
    0.3 s), so it finishes while the world is built. Plain arrays come back without copying.
    Without workers it is built on the main thread; without WebAssembly (no simplifier) the
    photoreal suit is used. LOD switch at distance × tan(fov / 2) > 4.6 m (back below 4.0):
    without the scope up to 6.6 m, through it at 6× up to about 40 m (12×: about 80 m).
- **Grass fix (every map)**: with MSAA a blade thinner than a pixel is shaded at the pixel's
  centre, outside the blade, where the blade's height (`vT`) runs below 0. The colour went
  negative (green most), and the resolve left single magenta pixels along thin blades: 10-20 per
  frame in the stylized Ravine, a few on the other maps. `vT` and `vShade` are clamped to 0..1.
- Not done yet: the far mountains still show the bright grass in streaks (cooled a little), the
  canyon's end walls are flat grey rock, and the stumps and logs only got the painted bark.

### A realistic ghillie on Beech River

Asked for: "give the ghillie suit another go, everything you can, on the map with the forest and
the water (not the Valley), but keep that map realistic so I can compare the two maps." That is
Beech River. It gets `ghillie: 'sculpted'` in `MAPS` (`CONFIG.map.ghillie`). The sculpted sniper
(`sculptedsniper.js`, formerly `stylizedsniper.js`) is built there in its `'real'` look; the
Ravine keeps `'stylized'` and the other maps keep the strip suit.

- **The figure underneath** (`defineSniper(F, 'real')`): the same shapes, without the goggles, vest,
  belt, pouches and knee pads (a full ghillie suit hides them), gloves at natural size, and
  a thinner cape. Muted palette: skin, paint, suede boots, olive-tan gloves, dark netting. In
  `sniperparts.js` it gets a muted woodland with soft blob edges and a fine cloth grain (noise at
  700/m, faded by its screen-space derivative so it never shimmers), no rim light. The face
  keeps 85% of its occlusion (it sits in the hood's shadow), and the eyes are a little smaller
  and deeper.
- **The suit** (`realGhillieStrands` in `ghilliestrands.js`): ribbons of 4 segments (2 far away)
  that leave the surface along "down the surface / down the limb", lifted up to 40°, and sag a
  little more toward straight down at every segment. They are twisted along their length and
  taper by 30%, and their normal leans out of the body (soft, volumetric light). The colour
  multiplies the light photo jute by nine tints (straw to dark brown and moss), from about a
  quarter to half brightness at the root (with the root's occlusion) up to 1.15× at the tip.
  - Hood: 420 (15-30 cm, flowing back; 5-11 cm fringes over the brow; the face opening clear).
  - Mantle: 760 (20-48 cm, longer toward the hem).
  - Body: 1050 (the jacket's front 13-26 cm; arms 9-22 cm except the inner side and the
    wrist; legs 10-27 cm except the crotch, fewer on the shins' and knees' front, none on the
    boots).
  - Mixed in: 10-16% synthetic leaf strips and 5-8% burlap. Then 230 single leaves on the
    outside, eight beech twigs and three fern fronds tucked in. Roots at least 1.5-2.1 cm
    apart per layer.
  - About 2100 ribbons, 17 800 triangles near (30 500 with the figure); far: 36% of them, wider,
    5 900 triangles in all.
- **Gravity in the shader** (`ghillieStrandMaterial`): every strand vertex carries its root (bind
  pose), the surface normal there and (how far along it is, how floppy it is).
  - After skinning, the root and its normal are skinned with the same bones. The strand's
    direction then swings from the posed one back toward its bind-pose direction (how it hangs
    when the sniper stands), by along × floppiness. That is gated by whether the bind direction
    points into the body here, so on a prone sniper's back the strands stay lying along the back
    instead of being pulled down through it.
  - Then the same wind, gusts, drag and bob as before, in world space. The shadow map uses a
    depth material with the same hanging (`customDepthMaterial`; the body's uv points at an
    opaque texel so the body isn't cut out of it).
- **The atlas** (`ghillieAtlas`, 1024², made once on the main thread):
  - The map's own photo cards: the Higgsfield jute strips, beech twig and fern.
  - Drawn on a canvas: synthetic leaf strips (oak and beech shapes on a cord), frayed burlap
    and eight single leaves (green and dry).
  - Transparent texels are filled with each region's average colour.
  - The mipmaps keep coverage: per region, each smaller level's alpha is scaled (binary search)
    until as large a share passes the 0.36 alpha test as at full size. Averaged mipmaps thin
    hair-like cards to nothing at a distance.
  - Alpha to coverage with MSAA.
- **Rifle and first person**: the sculpted rifle in dark olive with near-black metal, burlap wraps
  and 34 strands of jute hanging from them (`hangingJute`, the atlas card material), the bolt
  handle separate as before; hands by IK. First person keeps the detailed realistic rifle; the
  sculpted gloves sit round its pistol grip and under its handguard, on camo sleeves with 80
  strands of jute leaning back toward the elbows.
- Built in the same worker (about 1.9 s on one core here); the load of Beech River in the test
  suite went from 10 to 13 s on this two-core container, where the worker and the world share
  the CPU.

### v5.3: a photoreal overhaul of every map

Asked for: "I'm mostly into the photorealistic! Will you give all the maps an overhaul?" Three
parts: the realistic ghillie sniper on every map, the Ravine realistic again, and the maps
themselves, weakest points first.

- **Snipers.** `CONFIG.map.ghillie` defaults to `'sculpted'` on every map (`'strips'` gives the old
  strip suit). The suit is dressed per biome: nine jute tints per forest (`JUTE_TINTS` in
  `ghilliestrands.js`: darker and greener under the conifers, browner in the beech wood, straw and
  khaki in Tuscany), and the twig tucked into it is the map's own card (beech twig, olive sprig,
  spruce sprig). The AI rifles' scope lens is matte now (roughness 0.1 → 0.42): it mirrored the
  sun as one blinding pixel that bloomed into a green ball and gave snipers away from any angle,
  outside the glint rules.
- **The Ravine**: `style: 'stylized'` removed. The stylized code (crowns, rocks, textures, light,
  sniper) stays, for any map that sets it.
- **Survey.** Five views per map (overview, the forest at eye level, the river bank, a sniper 7 m
  away, the same sniper through the scope from the far bank). Weakest points, in order: the
  mountains (flat, pale walls); the rifle glowing toward the sun; Tuscany's grass (orange spikes);
  Beech River (a red leaf carpet, crowns of giant leaves); dark, harsh forests under a deep-blue
  sky.
- **Mountains** (`terrain.js`, realistic maps only):
  - Shape (`_rim`): gullies 4-7 m deep from a 1-D noise along the edge, crags between them, beds
    of 6.5 m (heights pulled 45% toward steps), and small relief. The rim mesh has 104 rings
    outward (64 before).
  - Bays: along the edge (noise at 0.009/m) the wall leans back to a 1.7 times longer climb
    to the crest, blended in from 6 to 30 m out. The crest wanders, and the foot stays as steep
    as before. Measured along every edge of every map (except at the river): 11-16 m of rise
    within 10 m (14-19 m before), at least 19 m within 30 m (19.5-31 before). The suite's edge
    test (8 m and 25 m at one spot) passes.
  - The river's gorge: at both ends the wall is cut down across a Gaussian (half width the
    river's shelf + 6 m) around the river's own meandering line, so the river comes out of a
    winding canyon that closes between 2.5 and 5 wall lengths out (90-180 m on the Valley).
    The water plane already ran the whole length. Players can't go past the edge as before.
  - The walls (shader): the rock darker (× 0.62, 0.6, 0.56), big structure from the macro texture
    at 90 m, beds of lighter and darker stone that wander (± 0.6 bed) and pinch out, narrow
    streaks running down, darker hollows from the rock texture's height, and plants on the less
    steep parts of the walls (the far forest's colours, noise on the wall's own plane).
  - Beyond the edge (8-45 m out, `FAR` per biome): forest canopy below the tree line (conifer
    175 m, beech 230 m, Tuscany 205 m; crowns from the macro texture's cell channel at 120 m,
    stands at 900 m), alpine meadow and scree above it, snow above 255 m around the conifer
    valleys (not too steep, longer in the gullies).
  - Light baked per vertex (`_bakeLight`, about 0.8 s with the mesh on the Valley): sun
    visibility (a march toward the sun over a 4 m grid of the mesh's heights, 3-900 m, soft over
    about 4°) and sky visibility (horizon occlusion in 8 directions at 3-110 m). The sun part
    applies only beyond the play area's edge, where the shadow map doesn't reach. The sky part
    applies everywhere, at 55% inside.
- **Air and sky.** Fog 0.0017 → 0.0012 (Beech River 0.0021 → 0.0015), sun scatter 0.6 → 0.45.
  The environment map is rendered without the sun disc: glossy things mirrored it, and the rifle
  glowed gold toward the sun. The sky dome is desaturated by 20% (photos show a paler blue than
  the scattering model).
- **Eye adaptation** (`AutoExposurePass` in `post.js`):
  - Measuring: log2 luminance on a 64×36 grid (16 taps per cell), then 8×6 blocks weighted
    toward the middle of the view, then one value. It is taken before the rifle is drawn.
  - Following: two 1×1 half-float targets in turn, at 2.2/s when the view gets brighter and
    1.1/s when it gets darker.
  - Exposure: the final pass multiplies by 2^clamp((key − L) × strength, −down, up), with
    `render.autoExposure` = key −2.6, strength 0.75, at most 0.8 stops down and 1.8 up.
  - Measured: L is −5.7 to −4.1 on the Valley (dark conifers, sun at 13°) and −3.4 to −2.5 in
    Tuscany. So the Valley opens up by 1.1-1.8 stops and Tuscany by 0-0.6.
  - Grade: contrast 1.16 → 1.1 and saturation 1.15 → 1.1 (Tuscany 1.06 → 1.04 and warmth
    0.09 → 0.07; Beech River 1.1 → 1.06).
- **No grazing specular on the back of a card** (`patchFoliage`): the specular colour and F90 fade
  out as the (unflipped, crown-shaped) normal turns away from the viewer (dot from 0.3 to
  −0.05). Seen from behind, as the sun side of a crown is when you look toward the sun, the
  Fresnel term went to 1 at the grazing angle and those sides turned cream-white.
- **Light through leaves** (`patchFoliage`): the sun's colour after its shadow and the clouds
  (kept from the light loop as `foliageSun`) instead of the bare sun colour, so only the leaves
  the sun reaches glow: a crown's rim when back-lit, its inside stays dark. The colour is the
  leaf's albedo × (2.4 × albedo + 0.3), capped at 1.2: deeper than the leaf, as light filtered
  twice. Strength × 1.4, then softly limited (÷ (1 + 0.6 × its brightest channel)): a light,
  yellow-green fern frond against the sun first glowed like a lamp and bloomed.
- **The rifle against the sun** (`viewmodel.js`): the viewmodel's sun drops to 40% when you look
  toward it (−sunDirView.z from 0.1 to 0.75). Cerakote roughness 0.62 → 0.72 (metalness 0.15 →
  0.1), anodised 0.38 → 0.46.
- **Ground colours** (`TONE` in `hftextures.js`, applied once on the GPU by `toneTexture` in
  `assets.js`, so terrain, grass, rocks and walls all get it). The generated textures averaged
  sRGB (0.71, 0.56, 0.38) for the dry grass and (0.57, 0.32, 0.20) for the leaf litter.
  - Tuscany: grass saturation 0.84, soil 0.82. Its drier patches are bleached instead of
    yellowed.
  - Beech River: litter saturation 0.62 with gain (0.9, 0.98, 0.8): a warm, dull brown, as old
    litter is under a green summer canopy (0.55 read grey, like gravel).
- **Tuscany's dry grass** (`SHAPES.dry` in `grass.js`): 7 blades per clump (5).
  - Five are thin floppy blades, 0.95 cm wide (4 cm) and drooping twice as much.
  - Two are taller stems (5 segments) that swell into a 1.4 cm seed head near the top and nod.
  - No saturation boost, roots barely darker, tips bleached.
  - 64 vertices per clump (30). The green maps' grass is unchanged.
- **Beech and olive crowns** (`leafSpray` in `cardtex.js`):
  - The problem: one photo twig (about 20 leaves on a 512×256 card) was stretched over crown
    cards 3-6.4 m long, so every leaf was half a metre across.
  - A spray is a 1024×512 canvas: a main stem with 14 side shoots, and the twig drawn about 40
    times at 0.36 scale (olive: 0.44, 12 shoots), inner twigs first and darker.
  - Each twig is shrunk or turned until it lies inside the card, and the spray has
    coverage-keeping mipmaps (coverage 0.29 at every level).
  - Built once per twig texture (about 0.3 s). The ghillie atlas's helpers moved to `cardtex.js`
    and take rectangles now.

### The Tuscan houses hang together

Reported after playing: "the houses don't hang together; where the bottom and the side meet they
are so far apart that I can see through them, and shoot through them".

- **The plinth had no top** (`addBox(..., { top: false })`). A house model is fitted to its bounding
  box, roof overhang included, so its walls stand 0.3-0.5 m inside the plinth's edge. Looking down
  at that ring you looked into the hollow plinth and through its far side to the ground. The
  plinth (and the procedural houses' foundation) has its top now.
- **The ground under the plinth** was sampled at the four corners and the centre, and rose up to
  1.16 m above the plinth's top between them, burying the foot of the walls. `_footprint` samples
  a grid about a metre apart under the whole plinth; the ground is now at least 5 cm below its top
  everywhere.
- **The solid** was a box with a gable roof (eaves at two thirds of the height, ridge along the
  long side). The models' roofs, eaves and overhangs and the plinth's 12 cm rim stuck out of it.
  - Test: rays from 40 m at 8 angles over a 13×13 grid on each of the 24 houses. 258 of about
    20 000 rays met something drawn that didn't stop the bullet: 226 at the roofs (the bullet went
    1-5 m into the roof, or through it at the eaves) and 32 at the plinths' edge.
  - Now each house's solid is a convex hull of the model (near and far copies) and its plinth.
    There are 26 planes: 4 sides, the top, roof slopes along both axes (0.4, 0.8, 1.3), hips
    toward the corners (0.6, 1.1) and the plinth's bottom. Each reaches as far as the farthest
    vertex (`houseModelHull`, once per model, then scaled and lifted onto the plinth;
    `hullSolid`).
  - After: 0 rays pass through anything drawn. About 9% stop where nothing is drawn (under the
    overhangs, which the convex hull fills), as the old box did.

### First person: arms and rifle in view (5.3.1)

Reported after playing 5.3.0 (a photo while running in Tuscany): "some of the arm and the rifle
can't be seen". Two causes, both fixed.

- **The world's depth hid the viewmodel** (`ViewmodelPass` in `post.js`).
  - three's `RenderPass` clears depth before it binds its target. The viewmodel pass
    (`clearDepth = true`) therefore cleared whichever target the pass before it had left bound,
    and drew the rifle and arms into a target that still held the world's depth. That depth
    comes from a different camera: near 0.12 m, far 2,600 m. The viewmodel camera's range is
    0.01-10 m.
  - Result: anything in the world within a few metres hid the parts of the rifle and arms behind
    it on screen (grass, ground, water, a trunk). These are the low parts of the picture, so the
    arms and the underside of the rifle went first.
  - Which target was bound, and what depth it held, depended on the passes before it (AO, light
    shafts, auto exposure).
  - `ViewmodelPass` binds the read buffer, clears its depth, then draws.
  - Test: the same Beech River frames with the old pass and the new one. With the old pass, the
    ground and a trunk 1-2 m away covered most of the rifle and both arms. With the new pass,
    all of it shows.
- **The pose** (`Viewmodel.hip`, `hipRot`, `sprint`, `grip`).
  - **5.3.0 hip pose:** the rifle's origin was 0.43 m ahead of the eye (0.17 right, 0.185
    down), pointing straight ahead. The right hand on the grip was 38° below the view axis,
    outside the 27.5° half-height of the 55° viewmodel camera. The stock reached to within a
    few centimetres of the eye. Seen from straight behind, the cheek riser and butt pad stood
    between the eye and the hands.
  - **Now:** the stock is in the shoulder: origin at (0.155, -0.21, -0.46), pointing straight
    ahead (yaw 0), muzzle up 0.04 and rolled 0.05 (the top toward the eye). You look down on
    the top of the rifle: scope, rail, the left hand and sleeve on the fore-end. On a 16:10
    screen (screen coordinates, -1 to 1):
    - the left hand is at (0.24, -0.57);
    - the grip hand is below the frame at (0.49, -1.49), as it would be with the stock in the
      shoulder;
    - the stock leaves the frame at the bottom right;
    - the muzzle is at (0.14, -0.24), below and right of the crosshair.
  - **Two tries came first.** Both were replaced after playing:
    - Angled 0.28 rad in toward the middle, with a cant, so both hands showed: "the rifle sits
      diagonally in front of the character, can it be straightened".
    - Straight, but 0.66 m ahead and further right, so the eye saw past the stock to the grip:
      "it's abnormal to see the underside of the rifle, it should be at the shoulder, closer to
      the character".
  - **5.3.0 sprint:** the rifle tipped 0.5 rad down and 0.5 rad sideways about its middle. That
    threw the grip, the arms and the stock off the screen.
  - **Now:** the sprint pose turns about the right hand (`grip`, in rifle space), which stays
    where it was: pitched -0.15 (muzzle down), yawed 0.08, rolled 0.06, and moved 3 cm down.
    Aiming blends the hip angles out, so the scope still lines up with the eye.
- The shoulder pose was checked at 16:10 and 4:3 on Beech River and at 16:10 on Tuscany:
  standing, walking, sprinting, halfway to the scope, the bolt cycle and a shot.
  - Your own bullet trail starts at the muzzle as drawn (`ownTrailStart` projects the flash), so
    it follows the new pose.

### Near misses say so (5.3.1)

Reported after playing 5.3.0: "if you get hit but don't die, you can't see your health go down".

- **Every bullet hit kills** (`Combat._hit`). Health only drops outside the zone and in the
  river. What felt like a hit was a near miss. The v5.2 suppression (`feel.js`) works on a
  bullet that passes within 6 m of your head or lands that close: it jolts the aim, drains the
  colour and darkens and blurs the edges of the picture. Within 1.6 m your ears ring too.
- Asked whether arm and leg hits should wound instead, the answer was to keep one hit, one kill
  and make near misses clear.
- **`Hud.nearMiss(dx, dz, metres)`**, called from `combat.onNearMiss` and `onNearImpact` in
  `main.js`:
  - Text under the crosshair: `NEAR MISS · 0.9 m`, the miss distance.
  - An arrow on a ring of 86 px around the crosshair. It points back along the bullet for a
    crack, and toward the shooter for a bullet that landed close. It turns with the view
    (recomputed from the camera's yaw every frame).
  - Amber, not the red used for damage. Shown for 1.8 s, fading over the last 0.5 s; gone when
    you die.
  - A bullet can crack past and then land close: the closer distance is kept.
  - Off with `hud.nearMiss: false` in the config.
- Test: an enemy placed 70 m away, 50° to the right of the view, fired 0.9 m over the player's
  head. The HUD showed `NEAR MISS · 0.9 m` with the arrow at +0.87 rad. After turning 1.2 rad
  to the right it showed -0.33 rad. A shot into the ground 3 m away showed `NEAR MISS · 3 m`.
  Health stayed at 100.

