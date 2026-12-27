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
| 2 | Layers, keyframes, graph editor, transforms, playback | All but layers |
| 3 | Effects, oscillate, tiles, blur, shake, color | Built; no color curves or wheels |
| 4 | 3D objects, camera, lighting, model import | Not started |
| 5 | Presets, audio, text, masks | Presets and mute only |
| 6 | Export, optimization, Android and iOS testing | Android export built; iOS never run |

## Preview

`core/render.ts` turns a clip and a frame number into a transform, a list of shader
passes and a blur amount. Keyframes and the motion effects are worked out there.
`editor/Preview.tsx` draws that with Skia: one SkSL shader per effect, nested so each
reads the one before. Tiles always applies first, to the picture itself, so the clip's
position and scale move the repeating pattern. Gaussian blur is applied last.

Each effect is one entry in `core/effects.ts` (settings plus shader). The settings
panel is generated from it.

`tools/patch-skia.mjs` changes the Skia library's Android video seek after install,
because the original stops at the nearest key frame. Recheck it when upgrading Skia.

## Limits

- One main track; clips play back to back. Free positioning arrives with layers.
- Reordering uses Move left / Move right, not drag and drop. Zoom uses buttons.
- Scrubbing backwards decodes from the previous key frame, so it can lag on large videos.
- Preview uses one decoder, so changing source file pauses briefly.
- Undo history is not kept after closing a project. The project itself is.

## Export

`platform/exporter.tsx` draws each output frame with the same `Scene` and shaders as the
preview, offscreen at the output size, and passes the pixels to `modules/rinse-export`
(Kotlin). That encodes H.264, mixes the clips' sound to AAC and saves to the gallery.
Android only. The speed is limited by reading pixels back and converting them on the CPU;
an OpenGL path into the encoder's surface would be much faster.
