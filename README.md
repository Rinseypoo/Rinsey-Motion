# Rinse Motion

A mobile video editor built with React Native (Expo SDK 58) and TypeScript.

## Get an APK without a computer

1. Put these files in a GitHub repository (keep the folder structure, including `.github`).
2. Open the repository's **Actions** tab. The "Android APK" run starts on each push.
3. When the APK steps finish, open **Releases** on your phone and download `rinse-motion.apk`.
4. Allow your browser to install apps when Android asks.

The test build is signed with the template's debug key. It is not for the Play Store.

## With a computer

    npm run setup
    npm test
    npm run typecheck
    npm run android     # needs Android Studio
    npm run ios         # needs a Mac with Xcode

## What works

- Projects with autosave and recovery, video and image import
- Layered timeline: every clip has its own row; hold and drag to move it in time or to another layer
- Overlays on top of other clips, in preview and export, with all layers' sound mixed
- Nulls: link layers to a null to move, turn, scale and fade them together; nulls can follow nulls
- Hold layers to check them, then group, link or delete them together
- Ruler sliders, a rotation dial and a large graph editor
- Split, trim, duplicate, delete, undo, redo
- Move, scale, stretch, rotate, opacity and anchor with a trackpad and two-finger gestures
- Keyframes on transforms and effect settings, with a curve editor. Each setting keeps its own, and
  holding a keyframe on the timeline moves it
- Nulls and groups have depth (Z)
- Extract a video's sound onto its own layer
- Zooming the timeline makes clips wider and taller, with pictures on them
- Over 140 effects: color and light, drawing and edge, blur, distortion, procedural (speed lines, snow, rain and more), movement, repeat, matte and keying (green screen, luma), opacity, wipes, stylize, border and shadow
- 3D effects: flip layer, 3D rotate and swing, cube, box, sphere, cylinder, pyramid and extrude
- 3D nulls: turn or tilt a null and the layers linked to it swing and turn with it
- Masks: include or exclude, as any built-in shape cutting one layer, as a soft shape cut into a layer, or as a whole layer masking those under it
- Four editor layouts, switched from the top bar: Rinse, and ones arranged like Blurrr, CapCut and Node Video
- Guide lines and snapping to the middle and edges while moving a layer
- Tap the number beside a slider, or in the middle of the rotate dial, to type it
- A username and password login, saved on the phone only, with log out in Settings
- A glass look: a home screen with a Continue card and a grid of projects, and frosted panels in the editor
- 67 built-in shapes on their own layers, in any color, with the same moves, keyframes, effects and masks as pictures
- Effect browser with previews, search and recent effects; saved presets
- Export to MP4 (720p to 4K, 24/30/60 fps) with the clips' sound, saved to the gallery
- A full screen button on the preview, with its own scrub bar and play controls
- Kept light while working: a video is only redrawn when its picture changes, timeline and effect
  pictures are made once and saved, and with effects on, the preview is drawn at up to two dots per
  point and scaled up (exports are full quality)
- Swiping the timeline stays responsive on large videos: they are looked up on a thread of their
  own, places you have already swiped past are skipped, and videos larger than the preview needs
  are shrunk before they are drawn

Not built yet: text, audio editing beyond mute, blend modes, speed ramps, drawn masks, or a 3D scene with a movable camera and lights.

## Phone checklist

- [ ] Import a video, scrub it, and check the picture follows the playhead
- [ ] Drag the trackpad, pinch and rotate with two fingers
- [ ] Add a keyframe at two times and play
- [ ] Add Oscillate, Tiles, a blur and Color
- [ ] Add an overlay, hold and drag it in time and to another layer, then play
- [ ] Hold two layers, group them, and rotate the group with the dial
- [ ] Add a null, link a layer to it, move the null, then export
- [ ] Put Aura on a cut-out picture, and keyframe a Wipe from 0 to 100
- [ ] Put 3D Cube on a layer with Auto spin, then export it
- [ ] Extract a video's audio, move it, then export and listen
- [ ] Force-close the app and reopen: edits are still there
- [ ] Export, then play the video from the gallery and listen to it

See `docs/ARCHITECTURE.md` for how it works and what is left.
