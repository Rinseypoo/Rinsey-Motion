import React, { useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { CURVES, bezier, segmentKey } from '../core/anim';
import { Target, animatedOf, setEase } from '../core/edit';
import { Curve } from '../core/model';
import { color, radius } from '../ui/theme';
import { PanelProps } from './panel';

/** Room above and below for overshoot. */
const PAD = 30;
/** Room at the sides so the handles at either end are not cut off. */
const SIDE = 14;

/** Graph editor for the stretch between the two keyframes around the playhead. */
export function CurveEditor(props: PanelProps & { targets: Target[]; title: string }) {
  const { clip, at, targets } = props;
  const target = targets.find((t) => animatedOf(clip, t).keys.length > 0);
  const key = target ? segmentKey(animatedOf(clip, target), at) : undefined;
  const curve: Curve = key?.curve ?? CURVES[0]!.curve;
  const keys = target ? animatedOf(clip, target).keys : [];
  const next = key ? keys[keys.findIndex((k) => k.f === key.f) + 1] : undefined;
  // How far the playhead is through this stretch, to mark it on the graph.
  const progress = key && next ? Math.max(0, Math.min(1, (at - key.f) / (next.f - key.f))) : null;
  // The graph fills whatever room it is given.
  const [area, setArea] = useState({ width: 0, height: 0 });
  const wide = Math.max(1, area.width - SIDE * 2);
  const tall = Math.max(1, area.height - PAD * 2);
  const px = (x: number) => SIDE + x * wide;
  const py = (y: number) => PAD + (1 - y) * tall;
  const live = useRef({ props, curve, wide, tall });
  live.current = { props, curve, wide, tall };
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
          next[i] = Math.max(0, Math.min(1, from[i]! + g.dx / live.current.wide));
          next[i + 1] = Math.max(-0.2, Math.min(1.6, from[i + 1]! - g.dy / live.current.tall));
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
      <Text numberOfLines={1} style={s.title}>
        Graph: {props.title}
      </Text>
      {!next ? (
        <Text style={s.dim}>
          A graph needs two keyframes. Tap the diamond, drag the timeline to a later moment, then change the value.
        </Text>
      ) : (
        <View style={s.body}>
          <View
            style={s.plot}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setArea({ width, height });
            }}>
            {area.width > 0 && (
              <>
                <Svg width={area.width} height={area.height} style={s.svg}>
                  <Path d={`M${px(0)} ${py(0)}H${px(1)}M${px(0)} ${py(1)}H${px(1)}`} stroke={color.line} strokeWidth={1} />
                  <Line x1={px(0)} y1={py(0)} x2={px(x1)} y2={py(y1)} stroke={color.dim} strokeWidth={1.5} />
                  <Line x1={px(1)} y1={py(1)} x2={px(x2)} y2={py(y2)} stroke={color.dim} strokeWidth={1.5} />
                  <Path d={path} stroke={color.cyan} strokeWidth={4} fill="none" />
                  {progress !== null && (
                    <>
                      <Line x1={px(progress)} y1={0} x2={px(progress)} y2={area.height} stroke={color.line} strokeWidth={1} />
                      <Circle cx={px(progress)} cy={py(bezier(curve, progress))} r={6} fill={color.text} />
                    </>
                  )}
                  <Circle cx={px(x1)} cy={py(y1)} r={12} fill={color.accent} />
                  <Circle cx={px(x2)} cy={py(y2)} r={12} fill={color.text} />
                </Svg>
                {[
                  [x1, y1],
                  [x2, y2],
                ].map(([x, y], i) => (
                  <View key={i} {...handles[i]!.panHandlers} style={[s.handle, { left: px(x!) - 24, top: py(y!) - 24 }]} accessibilityLabel={`Curve handle ${i + 1}`} />
                ))}
              </>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={s.presets}>
            {CURVES.map((c) => (
              <Pressable key={c.name} style={s.preset} accessibilityRole="button" onPress={() => props.onApply((p) => setEase(p, clip.id, targets, at, c.curve))}>
                <Text style={s.presetText}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8, gap: 6 },
  preset: { paddingVertical: 9, paddingHorizontal: 14, alignItems: 'center', borderRadius: radius.pill, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
  presetText: { color: color.text, fontSize: 13, fontWeight: '600' },
  title: { color: color.text, fontWeight: '700' },
  body: { flex: 1, gap: 8 },
  plot: { flex: 1 },
  presets: { flexGrow: 0 },
  svg: { backgroundColor: color.surface, borderRadius: radius.s, overflow: 'visible' },
  handle: { position: 'absolute', width: 48, height: 48 },
  dim: { color: color.dim },
});
