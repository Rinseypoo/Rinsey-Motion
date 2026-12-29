# Architecture and roadmap

## Layers

| Folder | Role | Depends on the phone? |
|---|---|---|
| `src/core` | Project model, timeline edits, undo, crash-safe saving | No (unit tested) |
| `src/platform` | File system and media import | Yes |
| `src/editor`, `src/screens`, `src/ui` | Interface | Yes |

Rules that later stages must keep:

- Times are integer frames at the project frame rate.
- Edits are pure functions on `Project`, so undo and autosave work for every new feature.
- Media paths are relative to app storage.
- A change to the saved format raises `SCHEMA_VERSION` and adds a migration in `parseProject`.

## Stage status

| Stage | Scope | Status |
|---|---|---|
| 1 | Interface, home, projects, saving, import, basic timeline | Done |
| 2 | Layers, keyframes, graph editor, transforms, playback | Built |
| 3 | Effects, oscillate, tiles, blur, shake, color | Built; no color curves or wheels |
| 4 | 3D objects, camera, lighting, model import | Per-layer 3D effects only |
| 5 | Presets, audio, text, masks | Presets and mute only |
| 6 | Export, optimization, Android and iOS testing | Android export built; iOS never run |

## Nulls and groups

A null or group is a clip with a `kind` and no asset. `parentId` is the null a layer follows and
`groupId` the group it is in. `carriers` in `src/core/layers.ts` lists everything that moves a
layer, outermost first, and the preview and export apply those transforms around the layer's own.
They draw nothing and do not lengthen the video. A group is not rendered as one picture, so
effects cannot yet be put on a whole group, and its members keep their own rows.

## Layers in the editor

`Project.clips` is the layer stack, bottom first, and each clip has its own `start` frame.
The preview and the export draw every clip covering a frame in that order onto one canvas,
so effects apply to their own layer only. The Android mixer adds the layers' sound together.

## Preview

`core/render.ts` turns a clip and a frame number into a transform, a list of shader
passes and a blur amount. Keyframes and the motion effects are worked out there.
`editor/Preview.tsx` draws that with Skia: one SkSL shader per effect, nested so each
reads the one before. Tiles and the wipes always apply first, to the picture itself, so the
clip's position and scale move the result. Gaussian blur is applied last.

Z is a single perspective scale about the middle of the screen, `100 / (100 - z)`, added up
over a layer's nulls and groups. It does not reorder layers.

The 3D effects trace a ray through each pixel of the layer's own box and meet it with a card,
box, sphere, cylinder, pyramid or a stack of copies. A shape is cut off if it grows past that box.
Each layer is separate: shapes do not intersect or share a camera or lights.

A null or group can tilt and turn (`core/space.ts`). What it carries is then posed in space and
seen from one fixed viewpoint: flat layers through a perspective matrix, 3D shapes facing the
viewer and turned inside their own box. Turned layers are drawn farthest first, judged by
their middles, so layers never cut through one another.

A layer marked as a mask is not drawn: `core/mask.ts` combines it with the layers under it in
the same group, keeping (include) or removing (exclude) what its shape covers.

Aura finds the silhouette by sampling rings around each pixel, so it needs a cut-out picture or
a dark background. It does not separate a person from a busy background.

An audio layer is a clip of kind `audio` that points at a video file. Export mixes it like any
other sound; the preview plays up to two through their own decoders.

Each effect is one entry in `core/effects.ts` (settings plus shader). The settings
panel is generated from it.

`tools/patch-skia.mjs` changes the Skia library's Android video seek after install,
because the original stops at the nearest key frame. Recheck it when upgrading Skia.

## Limits

- One clip per layer. Layers are reordered by holding and dragging, or Forward / Backward.
- The preview runs at most four video decoders at once.
- Zoom uses buttons.
- Scrubbing backwards decodes from the previous key frame, so it can lag on large videos.
- While playing, the lowest video on screen is the clock; videos above it can drift slightly.
- Undo history is not kept after closing a project. The project itself is.

## Export

`platform/exporter.tsx` draws each output frame with the same `Scene` and shaders as the
preview, offscreen at the output size, and passes the pixels to `modules/rinse-export`
(Kotlin). That encodes H.264, mixes the clips' sound to AAC and saves to the gallery.
Android only. The speed is limited by reading pixels back and converting them on the CPU;
an OpenGL path into the encoder's surface would be much faster.
