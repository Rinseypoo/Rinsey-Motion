import React, { useEffect, useRef, useState } from 'react';
import { Image, NativeScrollEvent, NativeSyntheticEvent, PanResponder, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { keyframeFrames } from '../core/edit';
import { isControl } from '../core/layers';
import { Project } from '../core/model';
import { PlacedClip, clampFrame, extentFrames, moveClip, placedClips, setStart, snapStart, trimEnd, trimStart } from '../core/timeline';
import { mediaUri } from '../platform/services';
import { Icon } from '../ui/kit';
import { color, radius } from '../ui/theme';

export type Edge = 'start' | 'end';

/** Height of one layer, and how many show before the rows scroll. */
const ROW = 36;
const VISIBLE = 4;
const RULER = 20;
/** Room left under the rows for the add button when no clip is selected. */
const ADD_GAP = 68;
/** How long a clip is held before it is picked up. Shorter swipes scrub. */
const HOLD_MS = 280;
/** A held clip that travels further than this is being moved rather than checked. */
const SLOP = 8;

interface Props {
  project: Project;
  frame: number;
  pxPerSecond: number;
  selectedId: string | null;
  /** Layers picked out to act on together. While there are any, a tap checks too. */
  checked: string[];
  onCheck: (id: string) => void;
  /** Show only the ruler and the selected layer, to leave room for the graph. */
  compact: boolean;
  onSelect: (id: string | null) => void;
  onScrub: (frame: number) => void;
  onScrubStart: () => void;
  onTrim: (clipId: string, edge: Edge, deltaFrames: number) => void;
  /** A clip was dragged to a new time and layer. */
  onArrange: (clipId: string, start: number, layer: number) => void;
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

interface BlockProps {
  label: string;
  style: StyleProp<ViewStyle>;
  onTap: () => void;
  /** Picked up, or put down again. */
  onHold: (held: boolean) => void;
  /** Held and let go without moving. */
  onCheck: () => void;
  onMove: (dx: number, dy: number) => void;
  /** null when the drag was interrupted. */
  onDrop: (to: { dx: number; dy: number } | null) => void;
  children: React.ReactNode;
}

/** A clip on the timeline: tap to select it, hold to check it, hold then drag to move it. */
function ClipBlock(props: BlockProps) {
  const callbacks = useRef(props);
  callbacks.current = props;
  const [responder] = useState(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lifted = false;
    let moved = false;
    let dragged = false;
    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const putDown = () => {
      stop();
      if (lifted) callbacks.current.onHold(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // Until the clip is lifted, a swipe belongs to the timeline.
      onPanResponderTerminationRequest: () => !lifted,
      onShouldBlockNativeResponder: () => false,
      onPanResponderGrant: () => {
        lifted = false;
        moved = false;
        dragged = false;
        stop();
        timer = setTimeout(() => {
          lifted = true;
          callbacks.current.onHold(true);
        }, HOLD_MS);
      },
      onPanResponderMove: (_, g) => {
        const travelled = Math.abs(g.dx) + Math.abs(g.dy) > SLOP;
        if (lifted) {
          dragged = dragged || travelled;
          if (dragged) callbacks.current.onMove(g.dx, g.dy);
        } else if (travelled) {
          moved = true;
          stop();
        }
      },
      onPanResponderRelease: (_, g) => {
        putDown();
        if (lifted && dragged) callbacks.current.onDrop({ dx: g.dx, dy: g.dy });
        else if (lifted) callbacks.current.onCheck();
        else if (!moved) callbacks.current.onTap();
        lifted = false;
      },
      onPanResponderTerminate: () => {
        putDown();
        if (lifted && dragged) callbacks.current.onDrop(null);
        lifted = false;
      },
    });
  });
  return (
    <View {...responder.panHandlers} accessible accessibilityRole="button" accessibilityLabel={props.label} style={props.style}>
      {props.children}
    </View>
  );
}

/** Android can ignore a scroll sent while content is still being laid out, so ask again. */
function useRetry() {
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  return (go: () => void) => {
    timers.current.forEach(clearTimeout);
    go();
    timers.current = [setTimeout(go, 60), setTimeout(go, 300)];
  };
}

/** The timeline's height while the tool box is showing under it. */
export const TIMELINE_HEIGHT = RULER + VISIBLE * ROW + 4;
/** Its height when only the selected layer shows. */
export const COMPACT_HEIGHT = RULER + ROW + 4;

export function Timeline(props: Props) {
  const { project, frame, pxPerSecond, selectedId, checked, compact } = props;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const layers = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const userScrolling = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [trim, setTrim] = useState<{ id: string; edge: Edge; delta: number } | null>(null);
  const [move, setMove] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const ppf = pxPerSecond / project.fps;

  /** Where a clip would land if it were dropped after moving this far. */
  const landing = (id: string, dx: number, dy: number) => {
    const layer = project.clips.findIndex((c) => c.id === id);
    const clip = project.clips[layer]!;
    // A sideways drag should not jitter off a snap point, hence the whole-row rounding for height.
    const start = snapStart(project, id, Math.max(0, clip.start + Math.round(dx / ppf)), Math.round(8 / ppf), frame);
    return { start, layer: Math.max(0, Math.min(project.clips.length - 1, layer - Math.round(dy / ROW))) };
  };

  let shown = project;
  if (trim) shown = (trim.edge === 'start' ? trimStart : trimEnd)(project, trim.id, trim.delta);
  if (move) {
    const to = landing(move.id, move.dx, move.dy);
    shown = moveClip(setStart(project, move.id, to.start), move.id, to.layer);
  }
  const busy = !!trim || !!move || !!held;

  const retryAcross = useRetry();
  const target = useRef(0);
  target.current = frame * ppf;
  const follow = () =>
    retryAcross(() => {
      if (!userScrolling.current) scroll.current?.scrollTo({ x: target.current, animated: false });
    });
  useEffect(follow, [frame, ppf, width]);

  // The bottom layer starts in view; after that the rows follow what was selected or added.
  const retryDown = useRetry();
  const count = project.clips.length;
  const rows = Math.max(count, VISIBLE);
  const selectedLayer = project.clips.findIndex((c) => c.id === selectedId);
  // With nothing selected the tool box is gone, and the rows take all of the space it leaves.
  const rowsHeight = compact ? ROW : Math.max(VISIBLE * ROW, height - RULER - 4 - (selectedLayer < 0 ? ADD_GAP : 0));
  const before = useRef(0);
  useEffect(() => {
    const opened = before.current === 0;
    const added = count > before.current;
    before.current = count;
    if (!count) return;
    if (selectedLayer >= 0) {
      const y = Math.max(0, (rows - 1 - selectedLayer - (compact ? 0 : 1)) * ROW);
      retryDown(() => layers.current?.scrollTo({ y, animated: false }));
    } else if (opened) retryDown(() => layers.current?.scrollTo({ y: (rows - VISIBLE) * ROW, animated: false }));
    else if (added) retryDown(() => layers.current?.scrollTo({ y: 0, animated: false }));
  }, [count, selectedLayer, width, rowsHeight]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (userScrolling.current) props.onScrub(clampFrame(project, e.nativeEvent.contentOffset.x / ppf));
  };
  const cancelSettle = () => {
    if (settle.current) clearTimeout(settle.current);
  };

  const seconds = Math.ceil(extentFrames(shown) / project.fps);
  const step = [1, 2, 5, 10, 30, 60].find((n) => n * pxPerSecond >= 56) ?? 120;
  const ticks = Array.from({ length: Math.floor(seconds / step) + 1 }, (_, i) => i * step);
  const length = Math.max(extentFrames(shown) * ppf, 1);
  // Drawn in a fixed order, so dragging one to another layer does not re-create its view mid-touch.
  const blocks: (PlacedClip & { layer: number })[] = placedClips(shown)
    .map((c, layer) => ({ ...c, layer }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  return (
    <View
      style={s.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
      }}>
      <ScrollView
        ref={scroll}
        horizontal
        scrollEnabled={!busy}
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
        contentContainerStyle={{ flexGrow: 1 }}>
        {/* A tap on any empty part of the timeline, including either side of it, lets go of the clip. */}
        <Pressable accessible={false} onPress={() => props.onSelect(null)} style={{ paddingHorizontal: width / 2 }}>
          <View style={{ width: length }}>
            <Pressable onPress={() => props.onSelect(null)} style={s.ruler}>
              {ticks.map((t) => (
                <Text key={t} style={[s.tick, { left: t * pxPerSecond }]}>
                  {t}s
                </Text>
              ))}
            </Pressable>
            <ScrollView ref={layers} nestedScrollEnabled scrollEnabled={!busy} style={{ height: rowsHeight }}>
              <Pressable onPress={() => props.onSelect(null)} style={{ height: rows * ROW }}>
                {blocks.map((c) => {
                  const asset = shown.assets[c.assetId];
                  const selected = c.id === selectedId;
                  const lifted = c.id === move?.id || c.id === held;
                  const ticked = checked.includes(c.id);
                  const title = c.name ?? asset?.name ?? '';
                  const follows = shown.clips.find((o) => o.id === c.parentId)?.name;
                  const group = shown.clips.find((o) => o.id === c.groupId)?.name;
                  return (
                    <ClipBlock
                      key={c.id}
                      label={`Clip ${title}`}
                      onTap={() => (checked.length ? props.onCheck(c.id) : props.onSelect(c.id))}
                      onHold={(on) => setHeld(on ? c.id : null)}
                      onCheck={() => props.onCheck(c.id)}
                      onMove={(dx, dy) => setMove({ id: c.id, dx, dy })}
                      onDrop={(to) => {
                        setMove(null);
                        if (!to) return;
                        const next = landing(c.id, to.dx, to.dy);
                        props.onArrange(c.id, next.start, next.layer);
                      }}
                      style={[
                        s.clip,
                        {
                          left: c.start * ppf,
                          top: (rows - 1 - c.layer) * ROW + 2,
                          width: c.durationFrames * ppf,
                          backgroundColor: c.kind === 'null' ? '#6B5318' : c.kind === 'group' ? '#1E5B43' : asset?.kind === 'video' ? '#3B2F6B' : '#14505C',
                        },
                        selected && s.selected,
                        ticked && s.ticked,
                        lifted && s.lifted,
                      ]}>
                      {asset?.kind === 'image' && <Image source={{ uri: mediaUri(asset.file) }} style={[StyleSheet.absoluteFill, { opacity: 0.45 }]} />}
                      {!!c.groupId && <View pointerEvents="none" style={s.member} />}
                      <Text numberOfLines={1} style={s.clipName}>
                        {title} <Text style={s.clipTime}>{isControl(c) ? '' : `${(c.durationFrames / project.fps).toFixed(2)}s`}</Text>
                        {follows ? <Text style={s.follows}> ↳ {follows}</Text> : null}
                        {group ? <Text style={s.inGroup}> · {group}</Text> : null}
                      </Text>
                      {(ticked || (c.id === held && !move)) && (
                        <View pointerEvents="none" style={s.tickMark}>
                          <Icon name="check" size={14} tint={color.bg} />
                        </View>
                      )}
                      {keyframeFrames(c)
                        .filter((f) => f >= c.inFrame && f < c.inFrame + c.durationFrames)
                        .map((f) => (
                          <View key={f} pointerEvents="none" style={[s.key, { left: (f - c.inFrame) * ppf - 4 }]} />
                        ))}
                      {selected &&
                        !move &&
                        c.kind !== 'group' &&
                        (['start', 'end'] as const).map((edge) => {
                          // Dragging the start right removes frames; dragging the end right adds them.
                          const toFrames = (dx: number) => Math.round(dx / ppf);
                          return (
                            <TrimHandle
                              key={edge}
                              edge={edge}
                              onDrag={(dx) => setTrim({ id: c.id, edge, delta: toFrames(dx) })}
                              onRelease={(dx) => {
                                setTrim(null);
                                if (dx !== null) props.onTrim(c.id, edge, toFrames(dx));
                              }}
                            />
                          );
                        })}
                    </ClipBlock>
                  );
                })}
              </Pressable>
            </ScrollView>
          </View>
        </Pressable>
      </ScrollView>
      <View pointerEvents="none" style={[s.playhead, { left: width / 2 - 1 }]} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden', backgroundColor: color.surface },
  ruler: { height: RULER },
  tick: { position: 'absolute', top: 5, color: color.dim, fontSize: 10 },
  clip: { position: 'absolute', height: ROW - 4, borderRadius: radius.s, overflow: 'hidden', borderWidth: 1, borderColor: color.bg, justifyContent: 'center' },
  selected: { borderColor: color.cyan, borderWidth: 2 },
  lifted: { borderColor: color.text, borderWidth: 2, opacity: 0.85 },
  ticked: { borderColor: '#5CF2A0', borderWidth: 2 },
  tickMark: { position: 'absolute', left: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: '#5CF2A0', alignItems: 'center', justifyContent: 'center' },
  member: { position: 'absolute', left: 0, right: 0, top: 0, height: 3, backgroundColor: '#5CF2A0' },
  follows: { color: '#FFD873', fontWeight: '400' },
  inGroup: { color: '#5CF2A0', fontWeight: '400' },
  clipName: { position: 'absolute', left: 22, right: 2, color: color.text, fontSize: 11, fontWeight: '600' },
  clipTime: { color: color.dim, fontWeight: '400' },
  handle: { position: 'absolute', top: 0, bottom: 0, width: 18, backgroundColor: color.cyan, alignItems: 'center', justifyContent: 'center' },
  key: { position: 'absolute', bottom: 2, width: 7, height: 7, backgroundColor: color.cyan, transform: [{ rotate: '45deg' }] },
  grip: { width: 3, height: 14, borderRadius: 2, backgroundColor: color.bg },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: color.text },
});
