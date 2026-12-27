import React, { useEffect, useRef, useState } from 'react';
import { Image, NativeScrollEvent, NativeSyntheticEvent, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { keyframeFrames } from '../core/edit';
import { Project } from '../core/model';
import { clampFrame, placedClips, totalFrames, trimEnd, trimStart } from '../core/timeline';
import { mediaUri } from '../platform/services';
import { color, radius } from '../ui/theme';

export type Edge = 'start' | 'end';

interface Props {
  project: Project;
  frame: number;
  pxPerSecond: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onScrub: (frame: number) => void;
  onScrubStart: () => void;
  onTrim: (clipId: string, edge: Edge, deltaFrames: number) => void;
}

function TrimHandle({ edge, onDrag, onRelease }: { edge: Edge; onDrag: (dx: number) => void; onRelease: (dx: number | null) => void }) {
  const callbacks = useRef({ onDrag, onRelease });
  callbacks.current = { onDrag, onRelease };
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => callbacks.current.onDrag(0),
      onPanResponderMove: (_, g) => callbacks.current.onDrag(g.dx),
      onPanResponderRelease: (_, g) => callbacks.current.onRelease(g.dx),
      onPanResponderTerminate: () => callbacks.current.onRelease(null),
    }),
  );
  return (
    <View {...responder.panHandlers} style={[s.handle, edge === 'start' ? { left: 0 } : { right: 0 }]} accessibilityLabel={`Trim ${edge}`}>
      <View style={s.grip} />
    </View>
  );
}

export function Timeline(props: Props) {
  const { project, frame, pxPerSecond, selectedId } = props;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const userScrolling = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<{ id: string; edge: Edge; delta: number } | null>(null);
  const ppf = pxPerSecond / project.fps;

  const shown = drag ? (drag.edge === 'start' ? trimStart : trimEnd)(project, drag.id, drag.delta) : project;

  const target = useRef(0);
  target.current = frame * ppf;
  const retries = useRef<ReturnType<typeof setTimeout>[]>([]);
  const follow = () => {
    const go = () => {
      if (!userScrolling.current) scroll.current?.scrollTo({ x: target.current, animated: false });
    };
    retries.current.forEach(clearTimeout);
    go();
    // Android can ignore a scroll sent while the content is still being laid out, which left
    // the timeline at 0s on opening, so ask again once it has had time to settle.
    retries.current = [setTimeout(go, 60), setTimeout(go, 300)];
  };
  useEffect(follow, [frame, ppf, width]);
  useEffect(() => () => retries.current.forEach(clearTimeout), []);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (userScrolling.current) props.onScrub(clampFrame(project, e.nativeEvent.contentOffset.x / ppf));
  };
  const cancelSettle = () => {
    if (settle.current) clearTimeout(settle.current);
  };

  const seconds = Math.ceil(totalFrames(shown) / project.fps);
  const step = [1, 2, 5, 10, 30, 60].find((n) => n * pxPerSecond >= 56) ?? 120;
  const ticks = Array.from({ length: Math.floor(seconds / step) + 1 }, (_, i) => i * step);

  return (
    <View style={s.root} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scroll}
        horizontal
        scrollEnabled={!drag}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onContentSizeChange={follow}
        onScrollBeginDrag={() => {
          cancelSettle();
          userScrolling.current = true;
          props.onScrubStart();
        }}
        onScrollEndDrag={() => {
          // Wait to see whether a fling follows.
          settle.current = setTimeout(() => (userScrolling.current = false), 120);
        }}
        onMomentumScrollBegin={cancelSettle}
        onMomentumScrollEnd={() => (userScrolling.current = false)}
        contentContainerStyle={{ paddingHorizontal: width / 2 }}>
        <Pressable onPress={() => props.onSelect(null)}>
          <View style={[s.ruler, { width: Math.max(totalFrames(shown) * ppf, 1) }]}>
            {ticks.map((t) => (
              <Text key={t} style={[s.tick, { left: t * pxPerSecond }]}>
                {t}s
              </Text>
            ))}
          </View>
          <View style={s.track}>
            {placedClips(shown).map((c) => {
              const asset = shown.assets[c.assetId]!;
              const selected = c.id === selectedId;
              // Keeps the dragged left edge under the finger.
              const original = project.clips.find((o) => o.id === c.id)!;
              const shift = drag?.id === c.id && drag.edge === 'start' ? (original.durationFrames - c.durationFrames) * ppf : 0;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => props.onSelect(c.id)}
                  accessibilityLabel={`Clip ${asset.name}`}
                  style={[
                    s.clip,
                    { width: c.durationFrames * ppf, marginLeft: shift, backgroundColor: asset.kind === 'video' ? '#3B2F6B' : '#14505C' },
                    selected && s.selected,
                  ]}>
                  {asset.kind === 'image' && <Image source={{ uri: mediaUri(asset.file) }} style={[StyleSheet.absoluteFill, { opacity: 0.45 }]} />}
                  <View style={s.clipLabel}>
                    <Text numberOfLines={1} style={s.clipName}>
                      {asset.name}
                    </Text>
                    <Text numberOfLines={1} style={s.clipTime}>
                      {(c.durationFrames / project.fps).toFixed(2)}s
                    </Text>
                  </View>
                  {keyframeFrames(c)
                    .filter((f) => f >= c.inFrame && f < c.inFrame + c.durationFrames)
                    .map((f) => (
                      <View key={f} pointerEvents="none" style={[s.key, { left: (f - c.inFrame) * ppf - 4 }]} />
                    ))}
                  {selected &&
                    (['start', 'end'] as const).map((edge) => {
                      // Dragging the start right removes frames; dragging the end right adds them.
                      const toFrames = (dx: number) => Math.round(dx / ppf);
                      return (
                        <TrimHandle
                          key={edge}
                          edge={edge}
                          onDrag={(dx) => setDrag({ id: c.id, edge, delta: toFrames(dx) })}
                          onRelease={(dx) => {
                            setDrag(null);
                            if (dx !== null) props.onTrim(c.id, edge, toFrames(dx));
                          }}
                        />
                      );
                    })}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </ScrollView>
      <View pointerEvents="none" style={[s.playhead, { left: width / 2 - 1 }]} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { height: 96, backgroundColor: color.surface },
  ruler: { height: 20 },
  tick: { position: 'absolute', top: 5, color: color.dim, fontSize: 10 },
  track: { flexDirection: 'row', height: 64, marginTop: 4 },
  clip: { height: 64, borderRadius: radius.s, overflow: 'hidden', borderWidth: 1, borderColor: color.bg, justifyContent: 'center' },
  clipLabel: { position: 'absolute', left: 22, right: 2 },
  selected: { borderColor: color.cyan, borderWidth: 2 },
  clipName: { color: color.text, fontSize: 12, fontWeight: '600' },
  clipTime: { color: color.dim, fontSize: 11 },
  handle: { position: 'absolute', top: 0, bottom: 0, width: 18, backgroundColor: color.cyan, alignItems: 'center', justifyContent: 'center' },
  key: { position: 'absolute', bottom: 4, width: 8, height: 8, backgroundColor: color.cyan, transform: [{ rotate: '45deg' }] },
  grip: { width: 3, height: 22, borderRadius: 2, backgroundColor: color.bg },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: color.text },
});
