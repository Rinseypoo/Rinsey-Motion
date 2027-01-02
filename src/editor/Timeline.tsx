import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, NativeScrollEvent, NativeSyntheticEvent, PanResponder, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Target, keyframeFrames } from '../core/edit';
import { isControl } from '../core/layers';
import { ShapeGlyph } from './ShapePicker';
import { Skin } from './skins';
import { Asset, Project } from '../core/model';
import { PlacedClip, clampFrame, extentFrames, moveClip, placedClips, setStart, snapStart, trimEnd, trimStart } from '../core/timeline';
import { mediaUri } from '../platform/services';
import { Icon } from '../ui/kit';
import { steady, usePerFrame } from '../ui/steady';
import { color, radius } from '../ui/theme';
import { useVideoThumb } from './videoThumb';

export type Edge = 'start' | 'end';

/** Height of one layer. Zooming in makes the clips taller as well as wider. */
export const rowHeight = (pxPerSecond: number) => Math.round(Math.max(36, Math.min(68, 36 + 16 * Math.log2(pxPerSecond / 40))));
const RULER = 20;
/** Room either side of the video for the trim handles, which sit outside their clip. */
const HANDLE = 18;
/** Room left under the rows for the add button when no clip is selected. */
const ADD_GAP = 68;
/** How long a clip is held before it is picked up. Shorter swipes scrub. */
const HOLD_MS = 280;
/** A held clip that travels further than this is being moved rather than checked. */
const SLOP = 8;

interface Props {
  /** The colors of the layout being used. */
  skin: Skin['timeline'];
  /** Room to leave under the rows for a button floating over them when nothing is selected. */
  gap?: number;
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
  onScrubEnd: () => void;
  /** The settings being edited. Only their keyframes show on the selected clip; absent for all. */
  keyTargets?: Target[];
  /** A keyframe was held and dragged, from one source frame of the clip to another. */
  onMoveKey: (clipId: string, from: number, to: number) => void;
  onTrim: (clipId: string, edge: Edge, deltaFrames: number) => void;
  /** A clip was dragged to a new time and layer. */
  onArrange: (clipId: string, start: number, layer: number) => void;
}

function TrimHandle(props: { edge: Edge; left: number; top: number; height: number; onDrag: (dx: number) => void; onRelease: (dx: number | null) => void }) {
  const { edge, left, top, height, onDrag, onRelease } = props;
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
    <View {...responder.panHandlers} style={[s.handle, edge === 'start' ? s.handleStart : s.handleEnd, { left, top, height }]} accessible accessibilityLabel={`Trim ${edge}`}>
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

/** The picture of a clip, repeated along it like a strip of film. */
const Filmstrip = React.memo(function Filmstrip({ asset, width, height }: { asset: Asset; width: number; height: number }) {
  const video = useVideoThumb(asset.kind === 'video' ? mediaUri(asset.file) : null);
  const uri = asset.kind === 'image' ? mediaUri(asset.file) : video?.uri;
  if (!uri) return null;
  const aspect = asset.kind === 'image' ? asset.width / asset.height : video!.aspect;
  const each = Math.max(24, Math.round(height * (aspect || 1)));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row', opacity: height >= 46 ? 0.85 : 0.6 }]}>
      {Array.from({ length: Math.min(30, Math.ceil(width / each)) }, (_, i) => (
        <Image key={i} source={{ uri }} style={{ width: each, height }} fadeDuration={0} />
      ))}
    </View>
  );
});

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
export const TIMELINE_HEIGHT = RULER + 104 + 4;
/** Its height when only the selected layer shows. */
export const compactHeight = (pxPerSecond: number) => RULER + rowHeight(pxPerSecond) + 4;

export function Timeline(props: Props) {
  const { project, frame, pxPerSecond, skin } = props;
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const userScrolling = useRef(false);
  // A finger is down, and may be about to swipe.
  const touching = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [trim, setTrim] = useState<Trim | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  // A keyframe being held, and how far it has been dragged.
  const [key, setKey] = useState<KeyDrag | null>(null);
  const ppf = pxPerSecond / project.fps;
  const busy = !!trim || !!move || !!held || !!key;

  // The playhead moves every frame while playing. The rows only need to know it when a clip
  // is dropped, so they read it from here and are not redrawn for it.
  const playhead = useRef(frame);
  playhead.current = frame;
  // The same arrays for as long as they hold the same things, so that the rows stay as they are.
  const checked = useMemo(() => props.checked, [props.checked.join()]);
  const keyTargets = useMemo(() => props.keyTargets, [JSON.stringify(props.keyTargets)]);

  const retryAcross = useRetry();
  const target = useRef(0);
  target.current = frame * ppf;
  // While playing, following the playhead must not pull the timeline out from under a finger.
  const jump = () => {
    if (!userScrolling.current && !touching.current) scroll.current?.scrollTo({ x: target.current, animated: false });
  };
  const follow = () => retryAcross(jump);
  useEffect(follow, [ppf, width]);
  useEffect(jump, [frame]);

  const scrubbed = usePerFrame((at: number) => {
    if (at !== playhead.current) props.onScrub(at);
  });
  const trimming = usePerFrame((to: Trim) =>
    setTrim((was) => (was && was.id === to.id && was.edge === to.edge && was.delta === to.delta ? was : to)),
  );
  const moving = usePerFrame((to: Move) => setMove(to));
  const keying = usePerFrame((to: KeyDrag) => setKey(to));
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (userScrolling.current) scrubbed.put(clampFrame(project, e.nativeEvent.contentOffset.x / ppf));
  };
  const cancelSettle = () => {
    if (settle.current) clearTimeout(settle.current);
  };
  const settled = () => {
    userScrolling.current = false;
    props.onScrubEnd();
  };

  return (
    <View
      style={[s.root, { backgroundColor: skin.background, borderColor: skin.line }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
      }}
      onTouchStart={() => (touching.current = true)}
      onTouchEnd={() => (touching.current = false)}
      onTouchCancel={() => (touching.current = false)}>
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
          settle.current = setTimeout(settled, 120);
        }}
        onMomentumScrollBegin={cancelSettle}
        onMomentumScrollEnd={settled}
        contentContainerStyle={{ flexGrow: 1 }}>
        <Tracks
          project={project}
          pxPerSecond={pxPerSecond}
          selectedId={props.selectedId}
          checked={checked}
          compact={props.compact}
          skin={skin}
          gap={props.gap ?? ADD_GAP}
          width={width}
          height={height}
          keyTargets={keyTargets}
          playhead={playhead}
          trim={trim}
          move={move}
          held={held}
          keyDrag={key}
          setTrim={(to) => (to ? trimming.put(to) : (trimming.drop(), setTrim(null)))}
          setMove={(to) => (to ? moving.put(to) : (moving.drop(), setMove(null)))}
          setHeld={setHeld}
          setKey={(to) => (to ? keying.put(to) : (keying.drop(), setKey(null)))}
          onSelect={props.onSelect}
          onCheck={props.onCheck}
          onScrub={props.onScrub}
          onTrim={props.onTrim}
          onArrange={props.onArrange}
          onMoveKey={props.onMoveKey}
        />
      </ScrollView>
      <View pointerEvents="none" style={[s.playhead, { left: width / 2 - 1, backgroundColor: skin.playhead }]} />
    </View>
  );
}

type Trim = { id: string; edge: Edge; delta: number };
type Move = { id: string; dx: number; dy: number };
type KeyDrag = { from: number; dx: number };

type TracksProps = Pick<Props, 'project' | 'pxPerSecond' | 'selectedId' | 'checked' | 'compact' | 'skin' | 'keyTargets' | 'onSelect' | 'onCheck' | 'onScrub' | 'onTrim' | 'onArrange' | 'onMoveKey'> & {
  gap: number;
  width: number;
  height: number;
  playhead: React.RefObject<number>;
  trim: Trim | null;
  move: Move | null;
  held: string | null;
  keyDrag: KeyDrag | null;
  setTrim: (to: Trim | null) => void;
  setMove: (to: Move | null) => void;
  setHeld: (to: string | null) => void;
  setKey: (to: KeyDrag | null) => void;
};

/** The ruler and the rows of clips. */
const Tracks = steady(function Tracks(props: TracksProps) {
  const { project, pxPerSecond, selectedId, checked, compact, skin, gap, width, height, trim, move, held, playhead } = props;
  const { setTrim, setMove, setHeld, setKey } = props;
  const key = props.keyDrag;
  const layers = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const busy = !!trim || !!move || !!held || !!key;
  const ppf = pxPerSecond / project.fps;
  const row = rowHeight(pxPerSecond);

  /** Where a clip would land if it were dropped after moving this far. */
  const landing = (id: string, dx: number, dy: number) => {
    const layer = project.clips.findIndex((c) => c.id === id);
    const clip = project.clips[layer]!;
    // A sideways drag should not jitter off a snap point, hence the whole-row rounding for height.
    const start = snapStart(project, id, Math.max(0, clip.start + Math.round(dx / ppf)), Math.round(8 / ppf), playhead.current);
    return { start, layer: Math.max(0, Math.min(project.clips.length - 1, layer - Math.round(dy / row))) };
  };

  let shown = project;
  if (trim) shown = (trim.edge === 'start' ? trimStart : trimEnd)(project, trim.id, trim.delta);
  if (move) {
    const to = landing(move.id, move.dx, move.dy);
    shown = moveClip(setStart(project, move.id, to.start), move.id, to.layer);
  }

  // The bottom layer starts in view; after that the rows follow what was selected or added.
  const retryDown = useRetry();
  const count = project.clips.length;
  const selectedLayer = project.clips.findIndex((c) => c.id === selectedId);
  // With nothing selected the tool box is gone, and the rows take all of the space it leaves.
  const rowsHeight = compact ? row : Math.max(TIMELINE_HEIGHT - RULER - 4, height - RULER - 4 - (selectedLayer < 0 ? gap : 0));
  // Layers stack up from the bottom of the space.
  const stack = Math.max(count * row, rowsHeight);
  const topOf = (layer: number) => stack - (layer + 1) * row;
  const before = useRef(0);
  useEffect(() => {
    const opened = before.current === 0;
    const added = count > before.current;
    before.current = count;
    if (!count) return;
    if (selectedLayer >= 0) {
      const y = Math.max(0, topOf(selectedLayer) - (compact ? 0 : row));
      retryDown(() => layers.current?.scrollTo({ y, animated: false }));
    } else if (opened) retryDown(() => layers.current?.scrollTo({ y: stack - rowsHeight, animated: false }));
    else if (added) retryDown(() => layers.current?.scrollTo({ y: 0, animated: false }));
  }, [count, selectedLayer, width, rowsHeight, row]);

  const seconds = Math.ceil(extentFrames(shown) / project.fps);
  const step = [1, 2, 5, 10, 30, 60].find((n) => n * pxPerSecond >= 56) ?? 120;
  const ticks = Array.from({ length: Math.floor(seconds / step) + 1 }, (_, i) => i * step);
  const length = Math.max(extentFrames(shown) * ppf, 1);
  // Drawn in a fixed order, so dragging one to another layer does not re-create its view mid-touch.
  const blocks: (PlacedClip & { layer: number })[] = placedClips(shown)
    .map((c, layer) => ({ ...c, layer }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  // A tap on any empty part of the timeline, including either side of it, lets go of the clip.
  return (
      <Pressable accessible={false} onPress={() => props.onSelect(null)} style={{ paddingHorizontal: Math.max(0, width / 2 - HANDLE) }}>
        <View style={{ width: length + 2 * HANDLE }}>
          <Pressable onPress={() => props.onSelect(null)} style={s.ruler}>
            {ticks.map((t) => (
              <Text key={t} style={[s.tick, { left: HANDLE + t * pxPerSecond, color: skin.tick }]}>
                {t}s
              </Text>
            ))}
          </Pressable>
          <ScrollView ref={layers} nestedScrollEnabled scrollEnabled={!busy} style={{ height: rowsHeight }}>
            <Pressable onPress={() => props.onSelect(null)} style={{ height: stack }}>
              {blocks.map((c) => {
                const asset = shown.assets[c.assetId];
                const selected = c.id === selectedId;
                const lifted = c.id === move?.id || c.id === held;
                const ticked = checked.includes(c.id);
                const title = c.name ?? asset?.name ?? '';
                // A layer used as a mask is marked, as it is not seen itself.
                const badge = c.mask === 'include' ? '◉ ' : c.mask === 'exclude' ? '◌ ' : '';
                const sound = c.kind === 'audio';
                const left = HANDLE + c.start * ppf;
                const top = topOf(c.layer) + 2;
                const wide = c.durationFrames * ppf;
                const inside = (f: number) => f >= c.inFrame && f <= c.inFrame + c.durationFrames;
                const follows = shown.clips.find((o) => o.id === c.parentId)?.name;
                const group = shown.clips.find((o) => o.id === c.groupId)?.name;
                return (
                  <React.Fragment key={c.id}>
                    <ClipBlock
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
                          left,
                          top,
                          width: wide,
                          height: row - 4,
                          justifyContent: row >= 44 ? 'flex-start' : 'center',
                          backgroundColor: skin.clip[c.kind ?? (c.shape ? 'shape' : asset?.kind === 'video' ? 'video' : 'image')],
                          borderColor: skin.line,
                        },
                        selected && [s.selected, { borderColor: skin.selected }],
                        ticked && s.ticked,
                        lifted && s.lifted,
                      ]}>
                      {asset && !c.kind && <Filmstrip asset={asset} width={wide} height={row - 4} />}
                      {!!c.shape && row >= 44 && (
                        <View pointerEvents="none" style={s.shapeMark}>
                          <ShapeGlyph shape={c.shape} fill={c.fill} size={Math.min(row - 30, 34)} />
                        </View>
                      )}
                      {!!c.groupId && <View pointerEvents="none" style={s.member} />}
                      <Text numberOfLines={1} style={[s.clipName, { fontSize: row >= 52 ? 13 : 11 }, row >= 44 && { top: 4 }]}>
                        {sound ? '♪ ' : ''}
                        {badge}
                        {title} <Text style={s.clipTime}>{isControl(c) ? '' : `${(c.durationFrames / project.fps).toFixed(2)}s`}</Text>
                        {follows ? <Text style={s.follows}> ↳ {follows}</Text> : null}
                        {group ? <Text style={s.inGroup}> · {group}</Text> : null}
                      </Text>
                      {(ticked || (c.id === held && !move)) && (
                        <View pointerEvents="none" style={s.tickMark}>
                          <Icon name="check" size={14} tint={color.text} />
                        </View>
                      )}
                      {(!selected || !!move) &&
                        keyframeFrames(c)
                          .filter(inside)
                          .map((f) => <View key={f} pointerEvents="none" style={[s.key, { left: (f - c.inFrame) * ppf - 4 }]} />)}
                    </ClipBlock>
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
                            left={edge === 'start' ? left - HANDLE : left + wide}
                            top={top}
                            height={row - 4}
                            onDrag={(dx) => setTrim({ id: c.id, edge, delta: toFrames(dx) })}
                            onRelease={(dx) => {
                              setTrim(null);
                              if (dx !== null) props.onTrim(c.id, edge, toFrames(dx));
                            }}
                          />
                        );
                      })}
                    {selected &&
                      !move &&
                      keyframeFrames(c, props.keyTargets)
                        .filter(inside)
                        .map((f) => {
                          const dragged = key && key.from === f ? key : null;
                          const landsAt = (dx: number) =>
                            Math.max(c.inFrame, Math.min(c.inFrame + c.durationFrames - 1, f + Math.round(dx / ppf)));
                          const at = dragged && dragged.dx ? landsAt(dragged.dx) : f;
                          const timeline = c.start + f - c.inFrame;
                          return (
                            <ClipBlock
                              key={f}
                              label={`Keyframe ${timeline}`}
                              onTap={() => props.onScrub(timeline)}
                              onHold={(on) => setKey(on ? { from: f, dx: 0 } : null)}
                              onCheck={() => {}}
                              onMove={(dx) => setKey({ from: f, dx })}
                              onDrop={(to) => {
                                setKey(null);
                                if (to) props.onMoveKey(c.id, f, landsAt(to.dx));
                              }}
                              style={[s.keyTouch, { left: left + (at - c.inFrame) * ppf - 13, top: top + row - 4 - 24 }]}>
                              <View pointerEvents="none" style={[s.keyBig, !!dragged && s.keyHeld]} />
                            </ClipBlock>
                          );
                        })}
                  </React.Fragment>
                );
              })}
            </Pressable>
          </ScrollView>
        </View>
      </Pressable>
  );
});

const s = StyleSheet.create({
  shapeMark: { position: 'absolute', left: 8, bottom: 4 },
  root: { flex: 1, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.03)', borderTopWidth: 1, borderColor: color.line },
  ruler: { height: RULER },
  tick: { position: 'absolute', top: 5, color: color.dim, fontSize: 10 },
  clip: { position: 'absolute', borderRadius: radius.s, overflow: 'hidden', borderWidth: 1, borderColor: color.bg },
  selected: { borderColor: color.cyan, borderWidth: 2 },
  lifted: { borderColor: color.text, borderWidth: 2, opacity: 0.85 },
  ticked: { borderColor: color.accent, borderWidth: 2 },
  tickMark: { position: 'absolute', left: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  member: { position: 'absolute', left: 0, right: 0, top: 0, height: 3, backgroundColor: color.accentSoft },
  follows: { color: '#FFD873', fontWeight: '400' },
  inGroup: { color: color.accentSoft, fontWeight: '400' },
  clipName: { position: 'absolute', left: 22, right: 2, color: color.text, fontSize: 11, fontWeight: '600', textShadowColor: '#000', textShadowRadius: 4 },
  clipTime: { color: '#D5D5E0', fontWeight: '400' },
  handle: { position: 'absolute', width: HANDLE, backgroundColor: color.cyan, alignItems: 'center', justifyContent: 'center' },
  handleStart: { borderTopLeftRadius: radius.s, borderBottomLeftRadius: radius.s },
  handleEnd: { borderTopRightRadius: radius.s, borderBottomRightRadius: radius.s },
  key: { position: 'absolute', bottom: 2, width: 7, height: 7, backgroundColor: color.cyan, transform: [{ rotate: '45deg' }] },
  keyTouch: { position: 'absolute', width: 26, height: 24, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 4 },
  keyBig: { width: 11, height: 11, backgroundColor: color.cyan, borderWidth: 1.5, borderColor: color.bg, transform: [{ rotate: '45deg' }] },
  keyHeld: { width: 16, height: 16, backgroundColor: color.text, borderColor: color.accent },
  grip: { width: 3, height: 14, borderRadius: 2, backgroundColor: color.bg },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: color.text },
});
