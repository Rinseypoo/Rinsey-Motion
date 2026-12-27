import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { Blur, Canvas, Group, ImageShader, Paint, Rect, Shader, Skia, useImage, useVideo } from '@shopify/react-native-skia';
import type { SkImage } from '@shopify/react-native-skia';
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { EFFECTS, shaderSource } from '../core/effects';
import { Project } from '../core/model';
import { FrameDescription, describeFrame } from '../core/render';
import { PlacedClip, clipAt, totalFrames } from '../core/timeline';
import { mediaUri } from '../platform/services';
import { color } from '../ui/theme';

/** Compiled once; an effect that fails to compile is reported instead of silently ignored. */
const programs = new Map(EFFECTS.filter((e) => e.sksl).map((e) => [e.type, Skia.RuntimeEffect.Make(shaderSource(e))]));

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

/** Draws the source with its transform, then each effect over the result of the one before. */
export function Scene({ image, raw, turn, canvas, frame }: SceneProps) {
  if (!image || !raw.width || !raw.height) return null;
  const t = frame.transform;
  const sideways = turn === 90 || turn === 270;
  const fit = Math.min(canvas.width / (sideways ? raw.height : raw.width), canvas.height / (sideways ? raw.width : raw.height));
  const anchorX = (t.anchorX / 100) * canvas.width;
  const anchorY = (t.anchorY / 100) * canvas.height;

  // Tiles repeats the picture itself, so it works in the picture's own box and the clip's
  // position, scale and rotation move the whole repeating pattern. The rest work on the canvas.
  const tiles = frame.passes.filter((pass) => pass.type === 'tiles' && programs.get(pass.type));
  const boxWidth = (sideways ? raw.height : raw.width) * fit;
  const boxHeight = (sideways ? raw.width : raw.height) * fit;
  const place = [
    { translateX: canvas.width / 2 + (t.x / 100) * canvas.width + anchorX },
    { translateY: canvas.height / 2 + (t.y / 100) * canvas.height + anchorY },
    { rotate: (t.rotation * Math.PI) / 180 },
    { scaleX: t.scaleX / 100 },
    { scaleY: t.scaleY / 100 },
    { translateX: -anchorX },
    { translateY: -anchorY },
  ];
  const source = [{ rotate: (turn * Math.PI) / 180 }, { scale: fit }, { translateX: -raw.width / 2 }, { translateY: -raw.height / 2 }];
  const edge = tiles.length ? 'clamp' : 'decal';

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
      transform={[...(tiles.length ? [{ translateX: boxWidth / 2 }, { translateY: boxHeight / 2 }] : place), ...source]}
    />
  );
  const rest = frame.passes.filter((pass) => !tiles.includes(pass));
  [...tiles, ...rest].forEach((pass, i) => {
    const program = programs.get(pass.type);
    if (!program) return;
    const box = i < tiles.length ? [boxWidth, boxHeight] : [canvas.width, canvas.height];
    node = (
      <Shader
        key={`${i}-${pass.type}`}
        source={program}
        uniforms={{ size: box, time: frame.time, ...pass.uniforms }}
        // The last tiles pass carries the pattern from the picture's box onto the canvas.
        transform={i === tiles.length - 1 ? [...place, { translateX: -boxWidth / 2 }, { translateY: -boxHeight / 2 }] : undefined}>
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

interface LayerProps {
  project: Project;
  clip: PlacedClip;
  frame: number;
  playing: boolean;
  canvas: Size;
  onFrame: (frame: number) => void;
  onEnd: () => void;
}

/** Moves past the current clip, or stops at the end of the timeline. */
function finishClip(project: Project, clip: PlacedClip, onFrame: (f: number) => void, onEnd: () => void) {
  const end = clip.startFrame + clip.durationFrames;
  onFrame(Math.min(end, totalFrames(project)));
  if (end >= totalFrames(project)) onEnd();
}

function StillLayer({ project, clip, frame, playing, canvas, onFrame, onEnd }: LayerProps) {
  const image = useImage(mediaUri(project.assets[clip.assetId]!.file));
  const frameRef = useRef(frame);
  frameRef.current = frame;

  useEffect(() => {
    if (!playing) return;
    const from = Math.max(clip.startFrame, frameRef.current);
    const began = Date.now();
    let handle = 0;
    const tick = () => {
      const now = from + Math.floor(((Date.now() - began) / 1000) * project.fps);
      if (now >= clip.startFrame + clip.durationFrames) return finishClip(project, clip, onFrame, onEnd);
      onFrame(now);
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing, clip.id]);

  return (
    <Canvas style={canvas}>
      <Scene
        image={image}
        raw={{ width: image?.width() ?? 0, height: image?.height() ?? 0 }}
        turn={0}
        canvas={canvas}
        frame={describeFrame(clip, offsetIn(clip, frame), project.fps)}
      />
    </Canvas>
  );
}

const offsetIn = (clip: PlacedClip, frame: number) => Math.max(0, Math.min(frame - clip.startFrame, clip.durationFrames - 1));

/** One per source file, so a clip change within the same file keeps its decoder. */
function VideoLayer({ project, clip, frame, playing, canvas, onFrame, onEnd }: LayerProps) {
  const paused = useSharedValue(true);
  const seek = useSharedValue<number | null>(null);
  const volume = useSharedValue(clip.muted ? 0 : 1);
  const video = useVideo(mediaUri(project.assets[clip.assetId]!.file), { paused, seek, volume });
  useEffect(() => {
    volume.value = clip.muted ? 0 : 1;
  }, [clip.muted, clip.id]);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const ready = video.duration > 0;
  const [hasFrame, setHasFrame] = useState(false);
  useAnimatedReaction(
    () => video.currentFrame.value !== null,
    (has, before) => {
      if (has !== before) scheduleOnRN(setHasFrame, has);
    },
  );
  const fps = project.fps;
  const sourceMs = (at: number) => ((clip.inFrame + offsetIn(clip, at)) / fps) * 1000;

  // Paused: show the frame under the playhead.
  useEffect(() => {
    if (playing || !ready) return;
    paused.value = true;
    seek.value = sourceMs(frame);
  }, [playing, ready, frame, clip.id, clip.inFrame]);

  // Playing: the decoder is the clock.
  useEffect(() => {
    if (!playing || !ready) return;
    const end = clip.startFrame + clip.durationFrames;
    const from = Math.max(clip.startFrame, Math.min(frameRef.current, end - 1));
    const target = sourceMs(from);
    const began = Date.now();
    let settled = false;
    let last = -1;
    let lastMoved = began;
    let handle = 0;
    seek.value = target;
    paused.value = false;

    const tick = () => {
      const ms = video.currentTime.value;
      // Ignore stale positions reported before the seek lands.
      settled = settled || Math.abs(ms - target) < 500 || Date.now() - began > 700;
      if (ms !== last) {
        last = ms;
        lastMoved = Date.now();
      }
      const now = settled ? clip.startFrame + Math.floor((ms / 1000) * fps + 0.001) - clip.inFrame : from;
      // A file can end slightly before its reported length, which would otherwise stall.
      if (now >= end || (settled && Date.now() - lastMoved > 600 && ms > video.duration - 500)) {
        return finishClip(project, clip, onFrame, onEnd);
      }
      onFrame(Math.max(clip.startFrame, now));
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      paused.value = true;
    };
  }, [playing, ready, clip.id]);

  return (
    <Canvas style={canvas}>
      {/* A shader must not be built before its source image exists. */}
      {hasFrame && (
        <Scene
          image={video.currentFrame}
          raw={video.size}
          turn={video.rotation}
          canvas={canvas}
          frame={describeFrame(clip, offsetIn(clip, frame), fps)}
        />
      )}
    </Canvas>
  );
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
  onFrame: (frame: number) => void;
  onEnd: () => void;
}

export function Preview({ project, frame, playing, onFrame, onEnd }: Props) {
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const clip = clipAt(project, frame);
  const asset = clip ? project.assets[clip.assetId] : undefined;

  const size = useMemo(() => {
    const scale = Math.min(box.width / project.width, box.height / project.height) || 0;
    return { width: Math.floor(project.width * scale), height: Math.floor(project.height * scale) };
  }, [box, project.width, project.height]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox({ width, height });
  };
  const broken = clip?.effects.filter((e) => programs.has(e.type) && !programs.get(e.type)) ?? [];

  return (
    <View style={s.area} onLayout={onLayout}>
      <View style={[s.canvas, size]}>
        <Guard resetKey={`${clip?.id} ${clip?.effects.map((e) => `${e.id}${e.enabled}`).join()}`}>
          {clip && asset?.kind === 'video' && (
            <VideoLayer key={asset.id} {...{ project, clip, frame, playing, onFrame, onEnd }} canvas={size} />
          )}
          {clip && asset?.kind === 'image' && (
            <StillLayer key={asset.id} {...{ project, clip, frame, playing, onFrame, onEnd }} canvas={size} />
          )}
        </Guard>
        {!clip && <Text style={s.hint}>Add a video or image to begin</Text>}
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
