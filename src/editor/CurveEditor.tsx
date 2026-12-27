import React, { useRef, useState } from 'react';
import { PanResponder, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { CURVES, bezier, segmentKey } from '../core/anim';
import { Target, animatedOf, setEase } from '../core/edit';
import { Curve } from '../core/model';
import { Button } from '../ui/kit';
import { color, radius } from '../ui/theme';
import { PanelProps } from './panel';

const SIZE = 150;
/** Room above and below for overshoot. */
const PAD = 34;

const px = (x: number) => x * SIZE;
const py = (y: number) => PAD + (1 - y) * SIZE;

/** Graph editor for the segment that starts at the keyframe before the playhead. */
export function CurveEditor(props: PanelProps & { targets: Target[]; title: string; onClose: () => void }) {
  const { clip, at, targets } = props;
  const target = targets.find((t) => animatedOf(clip, t).keys.length > 0);
  const key = target ? segmentKey(animatedOf(clip, target), at) : undefined;
  const curve: Curve = key?.curve ?? CURVES[0]!.curve;
  const live = useRef({ props, curve });
  live.current = { props, curve };
  const [handles] = useState(() =>
    [0, 2].map((i) => {
      let from: Curve = [0, 0, 1, 1];
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => {
          from = live.current.curve;
        },
        onPanResponderMove: (_, g) => {
          const next: Curve = [...from];
          next[i] = Math.max(0, Math.min(1, from[i]! + g.dx / SIZE));
          next[i + 1] = Math.max(-0.2, Math.min(1.6, from[i + 1]! - g.dy / SIZE));
          const { props: p } = live.current;
          p.onLive((project) => setEase(project, p.clip.id, p.targets, p.at, next));
        },
        onPanResponderRelease: () => live.current.props.onDone(),
        onPanResponderTerminate: () => live.current.props.onDone(),
      });
    }),
  );

  const [x1, y1, x2, y2] = curve;
  const path = Array.from({ length: 49 }, (_, i) => `${i ? 'L' : 'M'}${px(i / 48)} ${py(bezier(curve, i / 48))}`).join(' ');

  return (
    <View style={s.root}>
      <View style={s.head}>
        <Text style={s.title}>Curve: {props.title}</Text>
        <Button title="Done" onPress={props.onClose} />
      </View>
      {!key ? (
        <Text style={s.dim}>Add keyframes first.</Text>
      ) : (
        <View style={s.body}>
          <View style={{ width: SIZE, height: SIZE + PAD * 2 }}>
            <Svg width={SIZE} height={SIZE + PAD * 2} style={s.svg}>
              <Path d={`M0 ${py(0)}H${SIZE}M0 ${py(1)}H${SIZE}`} stroke={color.line} strokeWidth={1} />
              <Line x1={0} y1={py(0)} x2={px(x1)} y2={py(y1)} stroke={color.dim} strokeWidth={1.5} />
              <Line x1={SIZE} y1={py(1)} x2={px(x2)} y2={py(y2)} stroke={color.dim} strokeWidth={1.5} />
              <Path d={path} stroke={color.cyan} strokeWidth={3} fill="none" />
              <Circle cx={px(x1)} cy={py(y1)} r={9} fill={color.accent} />
              <Circle cx={px(x2)} cy={py(y2)} r={9} fill={color.text} />
            </Svg>
            {[
              [x1, y1],
              [x2, y2],
            ].map(([x, y], i) => (
              <View key={i} {...handles[i]!.panHandlers} style={[s.handle, { left: px(x!) - 22, top: py(y!) - 22 }]} accessibilityLabel={`Curve handle ${i + 1}`} />
            ))}
          </View>
          <ScrollView contentContainerStyle={{ gap: 5 }} style={{ flex: 1 }}>
            {CURVES.map((c) => (
              <Button key={c.name} title={c.name} onPress={() => props.onApply((p) => setEase(p, clip.id, targets, at, c.curve))} />
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 12, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: color.text, fontWeight: '700' },
  body: { flex: 1, flexDirection: 'row', gap: 20 },
  svg: { backgroundColor: color.surface, borderRadius: radius.s, overflow: 'visible' },
  handle: { position: 'absolute', width: 44, height: 44 },
  dim: { color: color.dim },
});
