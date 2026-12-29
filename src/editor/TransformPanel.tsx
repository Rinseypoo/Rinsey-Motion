import React, { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { valueAt } from '../core/anim';
import { setParam } from '../core/edit';
import { isControl } from '../core/layers';
import { Clip, Project, TransformProp } from '../core/model';
import { Icon, IconName } from '../ui/kit';
import { color, radius } from '../ui/theme';
import { Dial } from './Dial';
import { NumberEntry } from './NumberEntry';
import { PanelProps } from './panel';
import { Ruler } from './Ruler';

const MODES = ['Move', 'Rotate', 'Scale', 'Stretch', 'Opacity', 'Anchor'] as const;
export type Mode = (typeof MODES)[number];

const MODE_ICONS: Record<Mode, IconName> = { Move: 'transform', Rotate: 'rotate', Scale: 'scale', Stretch: 'stretch', Opacity: 'opacity', Anchor: 'anchor' };

const MODE_PROPS: Record<Mode, TransformProp[]> = {
  Move: ['x', 'y', 'z'],
  Scale: ['scaleX', 'scaleY'],
  Stretch: ['scaleX', 'scaleY'],
  Rotate: ['rotation', 'rotationY', 'rotationX'],
  Opacity: ['opacity'],
  Anchor: ['anchorX', 'anchorY'],
};

/** Depth and turning in 3D, which only nulls and groups have. */
const SPATIAL: TransformProp[] = ['z', 'rotationX', 'rotationY'];

/** The settings a mode edits, which are keyframed together. */
export const modeProps = (mode: Mode, clip: Clip): TransformProp[] => MODE_PROPS[mode].filter((p) => isControl(clip) || !SPATIAL.includes(p));

/** The turns offered for a null or group. */
const AXES: { prop: TransformProp; label: string }[] = [
  { prop: 'rotationY', label: '3D Turn' },
  { prop: 'rotationX', label: '3D Tilt' },
  { prop: 'rotation', label: 'Spin' },
];

// Close to the middle or an edge of the screen, a dragged layer snaps onto it.
const snap = (v: number) => [-50, 0, 50].find((mark) => Math.abs(v - mark) < 1.5) ?? v;

const LIMITS: Record<TransformProp, [number, number]> = {
  x: [-300, 300],
  y: [-300, 300],
  z: [-900, 90],
  scaleX: [1, 1000],
  scaleY: [1, 1000],
  rotation: [-3600, 3600],
  rotationX: [-3600, 3600],
  rotationY: [-3600, 3600],
  opacity: [0, 100],
  anchorX: [-100, 100],
  anchorY: [-100, 100],
};

const clamp = (prop: TransformProp, v: number) => Math.max(LIMITS[prop][0], Math.min(LIMITS[prop][1], Math.round(v * 10) / 10));

interface Gesture {
  clip: Clip;
  frame: number;
  touches: number;
  dx: number;
  dy: number;
  distance: number;
  angle: number;
  /** Values changed so far in this gesture, so adding a finger keeps the earlier move. */
  set: Partial<Record<TransformProp, number>>;
}

/**
 * Placing a layer. Move has a trackpad (two fingers also pinch to scale and twist to
 * rotate), Rotate has a dial, and the rest have rulers.
 */
export function TransformPanel(props: PanelProps & { mode: Mode; onMode: (mode: Mode) => void; onMoving: (moving: boolean) => void }) {
  const { clip, at, mode, onMode: setMode } = props;
  const [padWidth, setPadWidth] = useState(300);
  // A null starts on its 3D turn, and a group on its ordinary spin.
  const [axis, setAxis] = useState<TransformProp>(clip.kind === 'null' ? 'rotationY' : 'rotation');
  const live = useRef({ props, padWidth });
  live.current = { props, padWidth };
  const gesture = useRef<Gesture | null>(null);

  const [responder] = useState(() => {
    const pinch = (touches: readonly { pageX: number; pageY: number }[]) => {
      const [a, b] = touches;
      const x = b!.pageX - a!.pageX;
      const y = b!.pageY - a!.pageY;
      return { distance: Math.hypot(x, y), angle: (Math.atan2(y, x) * 180) / Math.PI };
    };
    const end = () => {
      gesture.current = null;
      live.current.props.onMoving(false);
      live.current.props.onDone();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        const { clip: c, at: f } = live.current.props;
        gesture.current = { clip: c, frame: f, touches: 1, dx: 0, dy: 0, distance: 0, angle: 0, set: {} };
        live.current.props.onMoving(true);
      },
      onPanResponderMove: (e, g) => {
        const start = gesture.current;
        if (!start) return;
        const { props: now, padWidth: w } = live.current;
        const touches = e.nativeEvent.touches;
        const count = touches.length >= 2 ? 2 : 1;
        // Restart from the current values when a finger is added or lifted.
        if (count !== start.touches) {
          const p = count === 2 ? pinch(touches) : { distance: 0, angle: 0 };
          Object.assign(start, { clip: now.clip, touches: count, dx: g.dx, dy: g.dy, ...p });
          return;
        }
        const from = (prop: TransformProp) => valueAt(start.clip.transform[prop], start.frame);
        const changes: [TransformProp, number][] = [];
        if (count === 2) {
          const p = pinch(touches);
          if (start.distance > 0) {
            const k = p.distance / start.distance;
            const turn = ((p.angle - start.angle + 540) % 360) - 180;
            changes.push(['scaleX', from('scaleX') * k], ['scaleY', from('scaleY') * k], ['rotation', from('rotation') + turn]);
          }
        } else {
          const dx = ((g.dx - start.dx) / w) * 100;
          const dy = ((g.dy - start.dy) / w) * 100;
          changes.push(['x', snap(from('x') + dx)], ['y', snap(from('y') + dy * 0.5625)]);
        }
        for (const [prop, v] of changes) start.set[prop] = clamp(prop, v);
        const all = Object.entries(start.set) as [TransformProp, number][];
        now.onLive((p: Project) => all.reduce((acc, [prop, v]) => setParam(acc, start.clip.id, { prop }, start.frame, v), p));
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  });

  const value = (prop: TransformProp) => valueAt(clip.transform[prop], at);
  const set = (changes: [TransformProp, number][]) => (p: Project) =>
    changes.reduce((acc, [prop, v]) => setParam(acc, clip.id, { prop }, at, clamp(prop, v)), p);

  const ruler = (prop: TransformProp, name: string, unit = '%') => (
    <Ruler
      key={prop}
      // A small step in Z is a big change in size.
      rate={prop === 'z' ? 0.4 : undefined}
      name={name}
      label={name}
      unit={unit}
      value={value(prop)}
      min={LIMITS[prop][0]}
      max={LIMITS[prop][1]}
      onChange={(v) => props.onLive(set([[prop, v]]))}
      onDone={props.onDone}
    />
  );

  const nudge = (label: string, prop: TransformProp, by: number) => (
    <Pressable style={s.nudge} accessibilityRole="button" accessibilityLabel={`Nudge ${prop} ${by}`} onPress={() => props.onApply(set([[prop, value(prop) + by]]))}>
      <Text style={s.text}>{label}</Text>
    </Pressable>
  );

  const body = () => {
    switch (mode) {
      case 'Rotate': {
        const turning = isControl(clip) ? axis : 'rotation';
        return (
          <>
            {isControl(clip) && (
              <View style={s.row}>
                {AXES.map((a) => (
                  <Pressable
                    key={a.prop}
                    style={[s.nudge, a.prop === turning && s.axisOn]}
                    onPress={() => setAxis(a.prop)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: a.prop === turning }}
                    accessibilityLabel={a.label}>
                    <Text style={s.text}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Dial key={turning} label={turning === 'rotation' ? 'Rotation' : AXES.find((a) => a.prop === turning)!.label} limit={LIMITS[turning][1]} value={value(turning)} onChange={(v) => props.onLive(set([[turning, v]]))} onDone={props.onDone} />
          </>
        );
      }
      case 'Scale':
        // Width leads and height keeps its proportion, so a stretched layer stays stretched.
        return (
          <View style={s.rulers}>
            <Ruler
              name="Size"
              label="Size"
              unit="%"
              value={value('scaleX')}
              min={LIMITS.scaleX[0]}
              max={LIMITS.scaleX[1]}
              onChange={(v) =>
                props.onLive(
                  set([
                    ['scaleX', v],
                    ['scaleY', (value('scaleY') * v) / value('scaleX')],
                  ]),
                )
              }
              onDone={props.onDone}
            />
          </View>
        );
      case 'Stretch':
        return (
          <View style={s.rulers}>
            {ruler('scaleX', 'Width')}
            {ruler('scaleY', 'Height')}
          </View>
        );
      case 'Opacity':
        return <View style={s.rulers}>{ruler('opacity', 'Opacity')}</View>;
      case 'Anchor':
        return (
          <View style={s.rulers}>
            {ruler('anchorX', 'Anchor X')}
            {ruler('anchorY', 'Anchor Y')}
          </View>
        );
      default:
        return (
          <>
            <View style={s.row}>
              {(['x', 'y'] as const).map((prop) => (
                <NumberEntry
                  key={prop}
                  style={s.nudge}
                  label={prop.toUpperCase()}
                  value={value(prop)}
                  min={LIMITS[prop][0]}
                  max={LIMITS[prop][1]}
                  onSubmit={(v) => props.onApply(set([[prop, v]]))}>
                  <Text style={s.text}>
                    {prop.toUpperCase()} {value(prop).toFixed(1)}
                  </Text>
                </NumberEntry>
              ))}
            </View>
            <View {...responder.panHandlers} style={s.pad} onLayout={(e) => setPadWidth(e.nativeEvent.layout.width)} accessibilityLabel="Trackpad">
              <View pointerEvents="none" style={s.crossH} />
              <View pointerEvents="none" style={s.crossV} />
              <Text pointerEvents="none" style={s.padHint}>
                Drag to move · pinch to scale and rotate
              </Text>
            </View>
            {isControl(clip) ? (
              ruler('z', 'Z', '')
            ) : (
              <View style={s.row}>
                {nudge('◀', 'x', -1)}
                {nudge('▶', 'x', 1)}
                {nudge('▲', 'y', -1)}
                {nudge('▼', 'y', 1)}
              </View>
            )}
          </>
        );
    }
  };

  return (
    <View style={s.root}>
      <View style={s.body}>{body()}</View>
      <View style={s.modes}>
        {MODES.map((m) => (
          <Pressable key={m} style={[s.mode, m === mode && s.modeOn]} onPress={() => setMode(m)} accessibilityRole="button" accessibilityLabel={m}>
            <Icon name={MODE_ICONS[m]} tint={m === mode ? color.accentSoft : color.text} />
            {/* A diamond marks the settings that are animated, each with keyframes of its own. */}
            {modeProps(m, clip).some((p) => clip.transform[p].keys.length > 0) && <View pointerEvents="none" style={s.animated} />}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  body: { flex: 1, padding: 8, gap: 6 },
  rulers: { flex: 1, justifyContent: 'center', gap: 14 },
  modes: { width: 48, borderLeftWidth: 1, borderLeftColor: color.bg, alignItems: 'center', justifyContent: 'space-evenly' },
  animated: { position: 'absolute', right: 4, top: 4, width: 6, height: 6, backgroundColor: color.cyan, transform: [{ rotate: '45deg' }] },
  mode: { width: 42, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s },
  modeOn: { backgroundColor: '#161722' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pad: { flex: 1, minHeight: 90, borderRadius: radius.m, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line, justifyContent: 'flex-end', alignItems: 'center' },
  crossH: { position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: color.line },
  crossV: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, backgroundColor: color.line },
  padHint: { color: color.dim, fontSize: 11, marginBottom: 6 },
  nudge: { minWidth: 44, height: 32, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, backgroundColor: color.raised },
  axisOn: { backgroundColor: color.accent },
  text: { color: color.text, fontSize: 14 },
});
