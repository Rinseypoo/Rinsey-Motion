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
| 1 | Interface, home, projects, saving, import, basic timeline | Written; core tested; needs a device test |
| 2 | Layers, keyframes, graph editor, transforms, playback | Not started |
| 3 | Effects, oscillate, tiles, blur, shake, color | Not started |
| 4 | 3D objects, camera, lighting, model import | Not started |
| 5 | Presets, audio, text, masks | Not started |
| 6 | Export, optimization, Android and iOS testing | Not started |

## Stage 1 limits

- One main track; clips play back to back. Free positioning arrives with layers.
- Reordering uses Move left / Move right, not drag and drop.
- Zoom uses buttons, not pinch.
- Video clips show names, not frame thumbnails.
- Preview uses one decoder, so changing source file pauses briefly.
- Undo history is not kept after closing a project. The project itself is.

## Rendering plan (Stages 2 to 6)

The preview in Stage 1 is a media player. It cannot draw keyframes or effects, so
it must be replaced by a compositor before effects work:

1. A frame description in TypeScript: for frame N, a list of layers with their
   transforms, masks, blend modes and effect parameters. Keyframes and oscillate
   are evaluated here, once, for both preview and export.
2. A native renderer that draws that description: OpenGL ES in Kotlin (frames from
   MediaCodec) and Metal in Swift (frames from AVFoundation).
3. Export runs the same renderer into the hardware encoder, which is what keeps
   the exported video matching the preview.

Each effect is one shader per platform plus one parameter schema in TypeScript.
The settings panel is generated from the schema.
