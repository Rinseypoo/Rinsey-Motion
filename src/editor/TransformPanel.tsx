import React, { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { keyAt, valueAt } from '../core/anim';
import { resetTransform, setParam, toggleKeyframe } from '../core/edit';
import { Clip, Project, TRANSFORM_DEFAULTS, TransformProp } from '../core/model';
import { color, radius } from '../ui/theme';
import { KeyButton } from './KeyButton';
import { PanelProps } from './panel';

const MODES = ['Move', 'Scale', 'Stretch', 'Rotate', 'Opacity', 'Anchor'] as const;
type Mode = (typeof MODES)[number];

export const MODE_PROPS: Record<Mode, TransformProp[]> = {
  Move: ['x', 'y'],
  Scale: ['scaleX', 'scaleY'],
  Stretch: ['scaleX', 'scaleY'],
  Rotate: ['rotation'],
  Opacity: ['opacity'],
  Anchor: ['anchorX', 'anchorY'],
};

const LIMITS: Record<TransformProp, [number, number]> = {
  x: [-300, 300],
  y: [-300, 300],
  scaleX: [1, 1000],
  scaleY: [1, 1000],
  rotation: [-3600, 3600],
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
 * Trackpad for placing the clip. One finger drags the current mode;
 * two fingers pinch to scale and twist to rotate in any mode.
 */
export function TransformPanel(props: PanelProps & { onCurve: (targets: TransformProp[]) => void }) {
  const { clip, at } = props;
  const [mode, setMode] = useState<Mode>('Move');
  const [padWidth, setPadWidth] = useState(300);
  const live = useRef({ props, mode, padWidth });
  live.current = { props, mode, padWidth };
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
      live.current.props.onDone();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        const { clip: c, at: f } = live.current.props;
        gesture.current = { clip: c, frame: f, touches: 1, dx: 0, dy: 0, distance: 0, angle: 0, set: {} };
      },
      onPanResponderMove: (e, g) => {
        const start = gesture.current;
        if (!start) return;
        const { props: now, mode: m, padWidth: w } = live.current;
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
          if (m === 'Move') changes.push(['x', from('x') + dx], ['y', from('y') + dy * 0.5625]);
          if (m === 'Anchor') changes.push(['anchorX', from('anchorX') + dx], ['anchorY', from('anchorY') + dy * 0.5625]);
          if (m === 'Scale') {
            const k = Math.exp((dx - dy) / 60);
            changes.push(['scaleX', from('scaleX') * k], ['scaleY', from('scaleY') * k]);
          }
          if (m === 'Stretch') changes.push(['scaleX', from('scaleX') + dx], ['scaleY', from('scaleY') - dy]);
          if (m === 'Rotate') changes.push(['rotation', from('rotation') + dx * 1.8]);
          if (m === 'Opacity') changes.push(['opacity', from('opacity') + dx]);
        }
        for (const [prop, v] of changes) start.set[prop] = clamp(prop, v);
        const all = Object.entries(start.set) as [TransformProp, number][];
        now.onLive((p: Project) => all.reduce((acc, [prop, v]) => setParam(acc, start.clip.id, { prop }, start.frame, v), p));
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  });

  const targets = MODE_PROPS[mode];
  const animated = targets.some((t) => clip.transform[t].keys.length > 0);
  const onKey = targets.some((t) => !!keyAt(clip.transform[t], at));
  const readout = targets.map((t) => `${t} ${valueAt(clip.transform[t], at).toFixed(1)}`).join('   ');

  const nudge = (label: string, prop: TransformProp, by: number) => (
    <Pressable
      style={s.nudge}
      accessibilityRole="button"
      accessibilityLabel={`Nudge ${prop} ${by}`}
      onPress={() => props.onApply((p) => setParam(p, clip.id, { prop }, at, clamp(prop, valueAt(clip.transform[prop], at) + by)))}>
      <Text style={s.text}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={s.root}>
      <View style={s.modes}>
        {MODES.map((m) => (
          <Pressable key={m} style={[s.mode, m === mode && s.modeOn]} onPress={() => setMode(m)} accessibilityRole="button">
            <Text style={s.small}>{m}</Text>
          </Pressable>
        ))}
      </View>
      <View style={s.row}>
        <Text style={[s.dim, { flex: 1 }]}>{readout}</Text>
        <KeyButton
          animated={animated}
          onKey={onKey}
          label={mode}
          onPress={() => {
            // Toggle all of the mode's properties together, even if only some have a key here.
            const which = targets.filter((t) => (onKey ? !!keyAt(clip.transform[t], at) : true));
            props.onApply((p) => toggleKeyframe(p, clip.id, which.map((prop) => ({ prop })), at));
          }}
        />
        <Pressable style={s.nudge} disabled={!animated} onPress={() => props.onCurve(targets)} accessibilityRole="button">
          <Text style={[s.small, !animated && { opacity: 0.3 }]}>Curve</Text>
        </Pressable>
        <Pressable
          style={s.nudge}
          accessibilityRole="button"
          onPress={() => props.onApply((p) => resetTransform(p, clip.id))}
          accessibilityLabel={`Reset all transforms to ${TRANSFORM_DEFAULTS.scaleX} percent`}>
          <Text style={s.small}>Reset</Text>
        </Pressable>
      </View>
      <View {...responder.panHandlers} style={s.pad} onLayout={(e) => setPadWidth(e.nativeEvent.layout.width)} accessibilityLabel="Trackpad">
        <View pointerEvents="none" style={s.crossH} />
        <View pointerEvents="none" style={s.crossV} />
        <Text pointerEvents="none" style={s.padHint}>
          Drag to {mode.toLowerCase()} · pinch to scale and rotate
        </Text>
      </View>
      <View style={s.row}>
        {nudge('◀', targets[0]!, -1)}
        {nudge('▶', targets[0]!, 1)}
        {targets[1] && nudge('▲', targets[1], mode === 'Scale' || mode === 'Stretch' ? 1 : -1)}
        {targets[1] && nudge('▼', targets[1], mode === 'Scale' || mode === 'Stretch' ? -1 : 1)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 10, gap: 6 },
  modes: { flexDirection: 'row', gap: 4 },
  mode: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: radius.s, backgroundColor: color.raised },
  modeOn: { backgroundColor: color.accent },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pad: { flex: 1, minHeight: 90, borderRadius: radius.m, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line, justifyContent: 'flex-end', alignItems: 'center' },
  crossH: { position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: color.line },
  crossV: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, backgroundColor: color.line },
  padHint: { color: color.dim, fontSize: 11, marginBottom: 6 },
  nudge: { minWidth: 44, height: 32, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, backgroundColor: color.raised },
  text: { color: color.text, fontSize: 14 },
  small: { color: color.text, fontSize: 12, fontWeight: '600' },
  dim: { color: color.dim, fontSize: 12, fontVariant: ['tabular-nums'] },
});
