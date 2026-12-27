import React, { useEffect, useRef, useState } from 'react';
import { Image, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { useEventListener } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Project } from '../core/model';
import { clipAt, totalFrames } from '../core/timeline';
import { mediaUri } from '../platform/services';
import { color } from '../ui/theme';

interface Props {
  project: Project;
  frame: number;
  playing: boolean;
  onFrame: (frame: number) => void;
  onEnd: () => void;
}

/**
 * Stage 1 preview: one hardware decoder that follows the playhead.
 * There is a short pause when playback moves to a different source file.
 */
export function Preview({ project, frame, playing, onFrame, onEnd }: Props) {
  const player = useVideoPlayer(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ended = useRef(false);
  const frameRef = useRef(frame);
  frameRef.current = frame;

  const clip = clipAt(project, frame);
  const asset = clip ? project.assets[clip.assetId] : undefined;
  const videoUri = asset?.kind === 'video' ? mediaUri(asset.file) : null;
  const fps = project.fps;

  const sourceSeconds = (at: number) => {
    if (!clip) return 0;
    const offset = Math.max(0, Math.min(at - clip.startFrame, clip.durationFrames - 1));
    return (clip.inFrame + offset) / fps;
  };

  useEventListener(player, 'playToEnd', () => {
    ended.current = true;
  });
  useEventListener(player, 'statusChange', ({ error: e }) => setError(e ? e.message : null));

  // The ref tracks what the player was last asked for, even while that load is still running.
  const requested = useRef<string | null>(null);
  useEffect(() => {
    if (!videoUri) {
      player.pause();
      return;
    }
    if (videoUri === requested.current) return;
    requested.current = videoUri;
    setLoaded(null);
    player.pause();
    player
      .replaceAsync(videoUri)
      .then(() => requested.current === videoUri && setLoaded(videoUri))
      .catch((e: unknown) => {
        if (requested.current !== videoUri) return;
        requested.current = null;
        setError(String(e));
        onEnd();
      });
  }, [videoUri, player]);

  // Paused: show the exact frame under the playhead.
  useEffect(() => {
    if (!playing && videoUri && loaded === videoUri) {
      player.pause();
      player.currentTime = sourceSeconds(frame);
    }
  }, [playing, frame, loaded, videoUri, clip?.id, clip?.inFrame]);

  // Playing: the video decoder is the clock for video clips, the system clock for stills.
  useEffect(() => {
    if (!playing) return;
    if (!clip) {
      onEnd();
      return;
    }
    if (videoUri && loaded !== videoUri) return;

    const end = clip.startFrame + clip.durationFrames;
    const from = Math.max(clip.startFrame, Math.min(frameRef.current, end - 1));
    const target = sourceSeconds(from);
    const began = Date.now();
    let settled = false;
    let handle = 0;
    ended.current = false;
    if (videoUri) {
      if (Math.abs(player.currentTime - target) > 0.08) player.currentTime = target;
      player.play();
    }

    const finish = () => {
      if (end >= totalFrames(project)) {
        onFrame(totalFrames(project));
        onEnd();
      } else {
        onFrame(end);
      }
    };

    const tick = () => {
      let now = from + Math.floor(((Date.now() - began) / 1000) * fps);
      if (videoUri) {
        const t = player.currentTime;
        // Ignore stale positions reported before a seek has landed.
        settled = settled || Math.abs(t - target) < 0.5 || Date.now() - began > 700;
        now = settled ? clip.startFrame + Math.floor(t * fps + 0.001) - clip.inFrame : from;
      }
      if (now >= end || (videoUri && settled && ended.current)) {
        finish();
        return;
      }
      onFrame(Math.max(clip.startFrame, now));
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing, loaded, videoUri, clip?.id]);

  const scale = Math.min(box.width / project.width, box.height / project.height) || 0;
  const size = { width: project.width * scale, height: project.height * scale };
  const onLayout = (e: LayoutChangeEvent) => setBox(e.nativeEvent.layout);

  return (
    <View style={s.area} onLayout={onLayout}>
      <View style={[s.canvas, size]}>
        <VideoView
          player={player}
          style={[StyleSheet.absoluteFill, { opacity: videoUri ? 1 : 0 }]}
          contentFit="contain"
          nativeControls={false}
          surfaceType="textureView"
        />
        {asset?.kind === 'image' && <Image source={{ uri: mediaUri(asset.file) }} style={StyleSheet.absoluteFill} resizeMode="contain" />}
        {!clip && <Text style={s.hint}>Add a video or image to begin</Text>}
        {!!error && <Text style={[s.hint, { color: color.danger }]}>Cannot play this file: {error}</Text>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  area: { flex: 1, alignItems: 'center', justifyContent: 'center', margin: 8 },
  canvas: { backgroundColor: '#000', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  hint: { color: color.dim, textAlign: 'center', padding: 12 },
});
