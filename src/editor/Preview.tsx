import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, PixelRatio, StyleSheet, Text, View } from 'react-native';
import { Blur, Canvas, Group, ImageShader, Paint, Rect, Shader, Skia, useImage, useVideo } from '@shopify/react-native-skia';
import type { Matrix4, SkImage } from '@shopify/react-native-skia';
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { EFFECTS, effectDef, shaderSource } from '../core/effects';
import { carriers, isControl, isPicture } from '../core/layers';
import { applyMasks } from '../core/mask';
import { Clip, Project } from '../core/model';
import { FrameDescription, Placement, depthScale, describeFrame, describeLayer } from '../core/render';
import { flatten, inDepthOrder, isTurned, onScreen, pose } from '../core/space';
import { PlacedClip, clipsAt, placedClips, soundsAt, totalFrames } from '../core/timeline';
import { SHAPE_FILL } from '../core/shapes';
import { mediaUri } from '../platform/services';
import { color } from '../ui/theme';
import { SHAPE_PIXELS, shapeImage } from './shapeImage';

const programs = new Map<string, ReturnType<typeof Skia.RuntimeEffect.Make>>();

/** An effect's program, compiled the first time it is wanted. Null if this phone cannot. */
function programFor(type: string) {
  let made = programs.get(type);
  if (made === undefined) {
    const def = effectDef(type);
    made = def?.sksl ? Skia.RuntimeEffect.Make(shaderSource(def)) : null;
    programs.set(type, made);
  }
  return made;
}

/** Compiles the rest a few at a time once the app is on screen, so that opening it is not held up. */
export function warmUpEffects() {
  const left = EFFECTS.filter((e) => e.sksl);
  const total = left.length;
  let timer: ReturnType<typeof setTimeout>;
  const next = (): void => {
    for (const e of left.splice(0, 6)) programFor(e.type);
    if (left.length) return void (timer = setTimeout(next, 40));
    // The device test reads this, so an effect one phone cannot compile is found without using it.
    const failed = [...programs].filter(([type, program]) => !program && effectDef(type)?.sksl).map(([type]) => type);
    console.log(failed.length ? `Effects that did not compile: ${failed.join(', ')}` : `All ${total} effect programs compiled`);
  };
  timer = setTimeout(next, 800);
  return () => clearTimeout(timer);
}

/** The most pixels per point the preview draws effects at. Phones often have more than they need. */
const SHARPEST = 2;

interface Size {
  width: number;
  height: number;
}

interface SceneProps {
  image: SkImage | ReturnType<typeof useVideo>['currentFrame'] | null;
  raw: Size;
  /** Rotation stored in the video file, in degrees. */
  turn: number;
  canvas: Size;
  frame: FrameDescription;
}

type Step = { translateX: number } | { translateY: number } | { rotate: number } | { scaleX: number } | { scaleY: number } | { scale: number } | { matrix: Matrix4 };

/** The canvas-wide movement a null or group puts on the layers it carries. */
function carry(t: Placement, canvas: Size): Step[] {
  const pivotX = canvas.width / 2 + (t.anchorX / 100) * canvas.width;
  const pivotY = canvas.height / 2 + (t.anchorY / 100) * canvas.height;
  return [
    { translateX: pivotX + (t.x / 100) * canvas.width },
    { translateY: pivotY + (t.y / 100) * canvas.height },
    { rotate: (t.rotation * Math.PI) / 180 },
    { scaleX: t.scaleX / 100 },
    { scaleY: t.scaleY / 100 },
    { translateX: -pivotX },
    { translateY: -pivotY },
  ];
}

function perspective(scale: number, canvas: Size): Step[] {
  return [{ translateX: canvas.width / 2 }, { translateY: canvas.height / 2 }, { scale }, { translateX: -canvas.width / 2 }, { translateY: -canvas.height / 2 }];
}

/** Draws the source with its transform, then each effect over the result of the one before. */
function SceneView({ image, raw, turn, canvas, frame }: SceneProps) {
  if (!image || !raw.width || !raw.height) return null;
  const t = frame.transform;
  const sideways = turn === 90 || turn === 270;
  const fit = Math.min(canvas.width / (sideways ? raw.height : raw.width), canvas.height / (sideways ? raw.width : raw.height));
  const anchorX = (t.anchorX / 100) * canvas.width;
  const anchorY = (t.anchorY / 100) * canvas.height;

  // Tiles repeats the picture itself, and wipes cut across it, so these work in the picture's
  // own box and the clip's position, scale and rotation move the result. The rest work on the canvas.
  const local = frame.passes.filter((pass) => effectDef(pass.type)?.onLayer && programFor(pass.type));
  const tiled = local.some((pass) => pass.type === 'tiles');
  const boxWidth = (sideways ? raw.height : raw.width) * fit;
  const boxHeight = (sideways ? raw.width : raw.height) * fit;
  // Depth grows or shrinks everything about the middle of the screen.
  const depth = frame.depth ?? 1;
  let passes = frame.passes;
  let place: Step[] = [
    ...(depth !== 1 ? perspective(depth, canvas) : []),
    ...(frame.parents ?? []).flatMap((parent) => carry(parent, canvas)),
    { translateX: canvas.width / 2 + (t.x / 100) * canvas.width + anchorX },
    { translateY: canvas.height / 2 + (t.y / 100) * canvas.height + anchorY },
    { rotate: (t.rotation * Math.PI) / 180 },
    { scaleX: t.scaleX / 100 },
    { scaleY: t.scaleY / 100 },
    { translateX: -anchorX },
    { translateY: -anchorY },
  ];
  if (frame.turned) {
    const space = pose(t, frame.parents ?? [], canvas);
    const shape = local.find((pass) => effectDef(pass.type)?.category === '3D');
    if (shape) {
      // A 3D shape faces the viewer, and turns inside its own box instead of being tilted flat.
      const at = onScreen(space, canvas);
      if (!at) return null;
      const b = space.basis;
      const turned = { ...shape, uniforms: { ...shape.uniforms, basisX: [b[0]!, b[3]!, b[6]!], basisY: [b[1]!, b[4]!, b[7]!], basisZ: [b[2]!, b[5]!, b[8]!] } };
      passes = passes.map((pass) => (pass === shape ? turned : pass));
      place = [{ translateX: at.x }, { translateY: at.y }, { scaleX: space.scaleX * at.scale }, { scaleY: space.scaleY * at.scale }];
    } else {
      const matrix = flatten(space, canvas, boxWidth, boxHeight);
      if (!matrix) return null;
      place = [{ matrix: matrix as unknown as Matrix4 }];
    }
  }
  const source: Step[] = [{ rotate: (turn * Math.PI) / 180 }, { scale: fit }, { translateX: -raw.width / 2 }, { translateY: -raw.height / 2 }];
  const edge = tiled ? 'clamp' : 'decal';

  let node = (
    <ImageShader
      image={image}
      x={0}
      y={0}
      width={raw.width}
      height={raw.height}
      fit="fill"
      tx={edge}
      ty={edge}
      transform={[...(local.length ? [{ translateX: boxWidth / 2 }, { translateY: boxHeight / 2 }] : place), ...source]}
    />
  );
  const boxed = passes.filter((pass) => effectDef(pass.type)?.onLayer && programFor(pass.type));
  const rest = passes.filter((pass) => !boxed.includes(pass));
  [...boxed, ...rest].forEach((pass, i) => {
    const program = programFor(pass.type);
    if (!program) return;
    const box = i < boxed.length ? [boxWidth, boxHeight] : [canvas.width, canvas.height];
    node = (
      <Shader
        key={`${i}-${pass.type}`}
        source={program}
        uniforms={{ size: box, time: frame.time, ...pass.uniforms }}
        // The last of these carries the result from the picture's box onto the canvas.
        transform={i === boxed.length - 1 ? [...place, { translateX: -boxWidth / 2 }, { translateY: -boxHeight / 2 }] : undefined}>
        {node}
      </Shader>
    );
  });

  const rect = <Rect x={0} y={0} width={canvas.width} height={canvas.height} opacity={Math.max(0, Math.min(1, t.opacity / 100))}>{node}</Rect>;
  if (frame.blur <= 0) return rect;
  return (
    <Group
      layer={
        <Paint>
          <Blur blur={(frame.blur / 100) * canvas.width} mode="clamp" />
        </Paint>
      }>
      {rect}
    </Group>
  );
}

// Time only shows through the effects that are drawn with it.
const look = (frame: FrameDescription) => JSON.stringify(frame.passes.length ? frame : { ...frame, time: 0 });

/** A layer that would come out the same is left as it is, not drawn up again. */
export const Scene = React.memo(
  SceneView,
  (a, b) =>
    a.image === b.image &&
    a.turn === b.turn &&
    a.raw.width === b.raw.width &&
    a.raw.height === b.raw.height &&
    a.canvas.width === b.canvas.width &&
    a.canvas.height === b.canvas.height &&
    look(a.frame) === look(b.frame),
);

export interface Layer {
  clip: Clip;
  frame: FrameDescription;
  scene: React.ReactElement;
}

/**
 * The layers of one frame as they are drawn, for the preview and for exports: turned ones in
 * order of depth, and masks cutting what is under them.
 */
export function stack(layers: Layer[], clips: Clip[], canvas: Size): React.ReactElement[] {
  const ordered = inDepthOrder(layers, canvas).map((l) => ({ clip: l.clip, node: l.scene }));
  return applyMasks(ordered, clips, (below, mask, mode, id) => (
    <Group key={`mask-${id}`} layer={<Paint />}>
      {below}
      <Group layer={<Paint blendMode={mode === 'include' ? 'dstIn' : 'dstOut'} />}>{mask}</Group>
    </Group>
  ));
}

/** A decoded picture ready to draw, reported up by whatever is decoding it. */
interface Source {
  image: SceneProps['image'];
  raw: Size;
  turn: number;
  /** Position of a playing video, in milliseconds. */
  time?: { ms: number };
  duration?: number;
}

type Report = (key: string, source: Source | null) => void;

/** Video decoders are scarce on phones, so the preview runs only this many at once. */
const MAX_DECODERS = 4;
/** Audio layers are heard through decoders of their own. */
const MAX_SOUNDS = 2;

const offsetIn = (clip: PlacedClip, frame: number) => Math.max(0, Math.min(frame - clip.startFrame, clip.durationFrames - 1));
const covers = (clip: PlacedClip, frame: number) => frame >= clip.startFrame && frame < clip.startFrame + clip.durationFrames;

function StillSource({ id, uri, report }: { id: string; uri: string; report: Report }) {
  const image = useImage(uri);
  useEffect(() => {
    report(id, image ? { image, raw: { width: image.width(), height: image.height() }, turn: 0 } : null);
  }, [image]);
  useEffect(() => () => report(id, null), []);
  return null;
}

interface VideoProps {
  id: string;
  uri: string;
  clip: PlacedClip;
  frame: number;
  fps: number;
  playing: boolean;
  report: Report;
}

/** One decoder. It plays while its clip is on screen, and otherwise waits on the right frame. */
function VideoSource({ id, uri, clip, frame, fps, playing, report }: VideoProps) {
  const paused = useSharedValue(true);
  const seek = useSharedValue<number | null>(null);
  const volume = useSharedValue(clip.muted ? 0 : 1);
  const video = useVideo(uri, { paused, seek, volume });
  useEffect(() => {
    volume.value = clip.muted ? 0 : 1;
  }, [clip.muted, clip.id]);
  const ready = video.duration > 0;
  // Where the video has got to. Reading it straight from the drawing thread would make this
  // one wait for it, so it is sent over whenever it changes.
  const [position] = useState(() => ({ ms: 0 }));
  const [note] = useState(() => (ms: number) => {
    position.ms = ms;
  });
  useAnimatedReaction(
    () => video.currentTime.value,
    (ms) => scheduleOnRN(note, ms),
  );
  const [hasFrame, setHasFrame] = useState(false);
  useAnimatedReaction(
    () => video.currentFrame.value !== null,
    (has, before) => {
      if (has !== before) scheduleOnRN(setHasFrame, has);
    },
  );
  useEffect(() => {
    report(
      id,
      hasFrame ? { image: video.currentFrame, raw: video.size, turn: video.rotation, time: position, duration: video.duration } : null,
    );
  }, [hasFrame, video.duration, video.size.width, video.size.height, video.rotation]);
  useEffect(() => () => report(id, null), []);

  const running = playing && covers(clip, frame);
  const at = offsetIn(clip, frame);
  const sourceMs = ((clip.inFrame + at) / fps) * 1000;

  // Scrubbing asks for a new picture many times a second, and each is decoded on the thread
  // that also moves the screen. Going back starts again from a key frame, so that is asked
  // for less often. The last one asked for is always shown.
  const asked = useRef({ when: 0, ms: 0 });
  useEffect(() => {
    if (running || !ready) return;
    paused.value = true;
    const last = asked.current;
    const onward = sourceMs >= last.ms && sourceMs - last.ms < 1000;
    const go = () => {
      asked.current = { when: Date.now(), ms: sourceMs };
      seek.value = sourceMs;
    };
    const wait = last.when + (onward ? 50 : 180) - Date.now();
    if (wait <= 0) return go();
    const later = setTimeout(go, wait);
    return () => clearTimeout(later);
  }, [running, ready, at, clip.id, clip.inFrame]);

  useEffect(() => {
    if (!running || !ready) return;
    seek.value = sourceMs;
    paused.value = false;
    return () => {
      paused.value = true;
    };
  }, [running, ready, clip.id]);

  return null;
}

/** A drawing error must not take the editor, and the unsaved work, down with it. */
class Guard extends React.Component<{ resetKey: string; children: React.ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  componentDidUpdate(previous: { resetKey: string }) {
    if (previous.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  static getDerivedStateFromError(e: unknown) {
    return { error: String(e) };
  }
  render() {
    return this.state.error ? <Text style={s.hint}>Preview failed: {this.state.error}</Text> : this.props.children;
  }
}

interface Props {
  project: Project;
  frame: number;
  playing: boolean;
  /** A selected null or group has no picture, so where it is gets marked. */
  selectedId: string | null;
  /** The selected layer is being dragged, so guide lines are shown through it. */
  moving: boolean;
  onFrame: (frame: number) => void;
  onEnd: () => void;
}

export function Preview({ project, frame, playing, selectedId, moving, onFrame, onEnd }: Props) {
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const [sources, setSources] = useState<Record<string, Source>>({});
  const [report] = useState<Report>(() => (key: string, source: Source | null) => {
    setSources((all) => {
      if (source) return { ...all, [key]: source };
      if (!(key in all)) return all;
      const { [key]: _gone, ...rest } = all;
      return rest;
    });
  });

  const size = useMemo(() => {
    const scale = Math.min(box.width / project.width, box.height / project.height) || 0;
    return { width: Math.floor(project.width * scale), height: Math.floor(project.height * scale) };
  }, [box, project.width, project.height]);

  const shaded = project.clips.some((c) => c.effects.some((e) => e.enabled && effectDef(e.type)?.sksl));
  const shrink = shaded ? Math.min(1, SHARPEST / PixelRatio.get()) : 1;
  const draw = useMemo(() => ({ width: Math.round(size.width * shrink), height: Math.round(size.height * shrink) }), [size, shrink]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox({ width, height });
  };

  const fps = project.fps;
  const total = totalFrames(project);
  const active = clipsAt(project, frame);
  // A shape has no file.
  const kind = (c: PlacedClip) => project.assets[c.assetId]?.kind;

  // Decoders: what is on screen (topmost first), then what starts within the next second.
  const coming = placedClips(project).filter((c) => c.startFrame > frame && c.startFrame <= frame + fps);
  const soon = coming.filter(isPicture);
  const sounds = [...soundsAt(project, frame), ...coming.filter((c) => c.kind === 'audio')].slice(0, MAX_SOUNDS);
  const videos = [...[...active].reverse(), ...soon].filter((c) => kind(c) === 'video').slice(0, MAX_DECODERS);
  // A decoder is tied to a file, not a clip, so cutting between parts of one video reuses it.
  const slots = useRef(new Map<string, string>());
  for (const id of [...slots.current.keys()]) if (!videos.some((c) => c.id === id)) slots.current.delete(id);
  for (const c of videos) {
    if (slots.current.has(c.id)) continue;
    const taken = new Set(slots.current.values());
    let n = 0;
    while (taken.has(`${c.assetId}#${n}`)) n++;
    slots.current.set(c.id, `${c.assetId}#${n}`);
  }
  const keyOf = (c: PlacedClip) => (kind(c) === 'video' ? slots.current.get(c.id) : `still:${c.assetId}`);
  const sourceOf = (c: PlacedClip): Source | undefined => {
    if (!c.shape) return sources[keyOf(c) ?? ''];
    const image = shapeImage(c.shape, c.fill ?? SHAPE_FILL);
    return image ? { image, raw: { width: SHAPE_PIXELS, height: SHAPE_PIXELS }, turn: 0 } : undefined;
  };
  const stills = [...new Set([...active, ...soon].filter((c) => kind(c) === 'image').map((c) => c.assetId))];

  const live = useRef({ project, frame, total, sources, onFrame, onEnd, keyOf });
  live.current = { project, frame, total, sources, onFrame, onEnd, keyOf };

  // The clock. It follows the lowest video on screen so sound and picture stay together,
  // and counts real time wherever there is no video to follow.
  useEffect(() => {
    if (!playing) return;
    let position = live.current.frame;
    let previous = Date.now();
    let leader = '';
    let since = previous;
    let lastMs = -1;
    let movedAt = previous;
    let handle = 0;
    let reported = live.current.frame;
    let reportedAt = 0;
    let pictures = 0;
    const began = previous;
    const from = position;
    const tick = () => {
      const { project: p, total: end, sources: all, keyOf: key } = live.current;
      const now = Date.now();
      const passed = ((now - previous) / 1000) * p.fps;
      previous = now;
      const clip = clipsAt(p, Math.floor(position)).find((c) => p.assets[c.assetId]?.kind === 'video' && all[key(c) ?? '']);
      if (clip?.id !== leader) {
        leader = clip?.id ?? '';
        since = movedAt = now;
        lastMs = -1;
      }
      const source = clip ? all[key(clip)!] : undefined;
      const ms = source?.time?.ms ?? 0;
      if (ms !== lastMs) {
        lastMs = ms;
        movedAt = now;
      }
      // A file can end slightly before its reported length, so a stuck decoder is not waited on.
      if (clip && source && now - movedAt < 600) {
        const at = clip.startFrame + (ms / 1000) * p.fps - clip.inFrame;
        if (Math.abs(at - position) < p.fps) position = Math.max(position, at);
        else if (now - since > 700) position += passed;
      } else position += passed;

      if (position >= end) {
        live.current.onFrame(end);
        return live.current.onEnd();
      }
      // No oftener than thirty times a second, which is as much as the eye gets from a preview.
      const next = Math.floor(position + 0.001);
      if (next !== reported && now - reportedAt >= 30) {
        reported = next;
        reportedAt = now;
        pictures++;
        live.current.onFrame(next);
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      // Read by the device test, which compares how far it got with the time that took.
      const seconds = (position - from) / live.current.project.fps;
      console.log(`Played ${pictures} pictures, ${seconds.toFixed(1)} s of video, in ${Date.now() - began} ms`);
    };
  }, [playing]);

  const layers: Layer[] = active.flatMap((c) => {
    const source = sourceOf(c);
    if (!source) return [];
    const described = describeLayer(project.clips, c, offsetIn(c, frame), fps);
    return [
      {
        clip: c,
        frame: described,
        scene: <Scene key={c.id} image={source.image} raw={source.raw} turn={source.turn} canvas={draw} frame={described} />,
      },
    ];
  });
  const broken = active.flatMap((c) => c.effects.filter((e) => effectDef(e.type)?.sksl && !programFor(e.type)));
  const hidden = active.filter((c) => kind(c) === 'video').length - MAX_DECODERS;

  const chosen = placedClips(project).find((c) => c.id === selectedId);
  const posed = (c: PlacedClip) => describeFrame(c, offsetIn(c, frame), fps).transform;
  const carrying = chosen ? carriers(project.clips, chosen).map((c) => describeFrame(c, Math.max(0, Math.min(frame - c.start, c.durationFrames - 1)), fps).transform) : [];
  // A selected null or group has no picture, so it is marked, tilting and turning with it.
  const placing = chosen && isControl(chosen) ? [...carrying, posed(chosen)] : null;
  const flat = placing && !isTurned(placing);
  const marker = placing && flat
    ? [
        ...perspective(depthScale(placing.reduce((z, t) => z + t.z, 0)) || 1, draw),
        ...placing.flatMap((t) => carry(t, draw)),
        { translateX: draw.width / 2 },
        { translateY: draw.height / 2 },
      ]
    : null;
  let tilted: Step[] | null = marker;
  if (placing && !flat) {
    const matrix = flatten(pose(placing[placing.length - 1]!, carrying, draw), draw, 56, 56);
    tilted = matrix ? [{ matrix: matrix as unknown as Matrix4 }] : null;
  }
  const spot = moving && chosen ? onScreen(pose(posed(chosen), carrying, draw), draw) : null;
  // A line turns purple once the layer is exactly on the middle or an edge of the screen.
  const lined = (at: number, length: number) => [0, length / 2, length].some((mark) => Math.abs(at - mark) < 0.6);

  return (
    <View style={s.area} onLayout={onLayout}>
      {videos.map((c) => (
        <VideoSource
          key={slots.current.get(c.id)}
          id={slots.current.get(c.id)!}
          uri={mediaUri(project.assets[c.assetId]!.file)}
          {...{ clip: c, frame, fps, playing, report }}
        />
      ))}
      {sounds.map((c) => (
        <VideoSource
          key={`sound:${c.id}`}
          id={`sound:${c.id}`}
          uri={mediaUri(project.assets[c.assetId]!.file)}
          {...{ clip: c, frame, fps, playing, report }}
        />
      ))}
      {stills.map((id) => (
        <StillSource key={id} id={`still:${id}`} uri={mediaUri(project.assets[id]!.file)} report={report} />
      ))}
      <View style={[s.canvas, size]}>
        <Guard resetKey={active.map((c) => `${c.id}${c.effects.map((e) => `${e.id}${e.enabled}`).join()}`).join(' ')}>
          <View collapsable={false} style={[draw, shrink < 1 && draw.width > 0 && { transform: [{ scaleX: size.width / draw.width }, { scaleY: size.height / draw.height }] }]}>
            <Canvas style={draw}>
              {stack(layers, project.clips, draw)}
              {/* The mask being worked on is shown faintly, so that it can be placed. */}
              {layers.filter((l) => l.clip.mask && l.clip.id === selectedId).map((l) => (
                <Group key={`ghost-${l.clip.id}`} opacity={0.35}>
                  {l.scene}
                </Group>
              ))}
              {spot && (
                <>
                  <Rect x={draw.width / 2 - 0.5} y={0} width={1} height={draw.height} color="rgba(255,255,255,0.35)" />
                  <Rect x={0} y={draw.height / 2 - 0.5} width={draw.width} height={1} color="rgba(255,255,255,0.35)" />
                  <Rect x={spot.x - 1} y={0} width={2} height={draw.height} color={lined(spot.x, draw.width) ? color.accentSoft : color.cyan} />
                  <Rect x={0} y={spot.y - 1} width={draw.width} height={2} color={lined(spot.y, draw.height) ? color.accentSoft : color.cyan} />
                </>
              )}
              {tilted && (
                <Group transform={tilted}>
                  <Rect x={-28} y={-28} width={56} height={56} color={color.cyan} style="stroke" strokeWidth={2} />
                  <Rect x={-12} y={-1} width={24} height={2} color={color.cyan} />
                  <Rect x={-1} y={-12} width={2} height={24} color={color.cyan} />
                </Group>
              )}
            </Canvas>
          </View>
        </Guard>
        {!project.clips.some((c) => !isControl(c)) && <Text style={s.hint}>Add a video, image or shape to begin</Text>}
        {hidden > 0 && <Text style={s.hint}>The preview shows {MAX_DECODERS} videos at once. Export tries to include them all.</Text>}
        {broken.length > 0 && <Text style={s.hint}>Effect not supported on this device: {broken.map((e) => e.type).join(', ')}</Text>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  area: { flex: 1, alignItems: 'center', justifyContent: 'center', margin: 6 },
  canvas: { backgroundColor: '#000', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  hint: { position: 'absolute', color: color.dim, textAlign: 'center', padding: 12 },
});
