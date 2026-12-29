import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { color, glass, radius } from '../ui/theme';
import { NumberEntry } from './NumberEntry';

interface Props {
  /** Degrees, clockwise. More than a full turn is allowed. */
  value: number;
  /** What is being turned, and how far a typed angle may go either way. */
  label: string;
  limit: number;
  onChange: (v: number) => void;
  onDone: () => void;
}

const KNOB = 17;
const ARC = color.accentSoft;

/** Turn the circle to rotate: the knob follows the finger round, and keeps counting past a full turn. */
export function Dial(props: Props) {
  const [size, setSize] = useState(0);
  const live = useRef({ ...props, size });
  Object.assign(live.current, props, { size });

  const [responder] = useState(() => {
    let from = 0;
    let turned = 0;
    let last = 0;
    let startX = 0;
    let startY = 0;
    const angleAt = (x: number, y: number) => (Math.atan2(y - live.current.size / 2, x - live.current.size / 2) * 180) / Math.PI;
    const finish = () => live.current.onDone();
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        startX = e.nativeEvent.locationX;
        startY = e.nativeEvent.locationY;
        from = live.current.value;
        turned = 0;
        last = angleAt(startX, startY);
      },
      onPanResponderMove: (_, g) => {
        const angle = angleAt(startX + g.dx, startY + g.dy);
        turned += ((angle - last + 540) % 360) - 180;
        last = angle;
        let next = from + turned;
        // Quarter turns catch, so that straight is easy to find.
        const square = Math.round(next / 90) * 90;
        if (Math.abs(next - square) < 3) next = square;
        live.current.onChange(Math.round(next * 10) / 10);
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  });

  const centre = size / 2;
  const r = Math.max(0, centre - KNOB - 1);
  const point = (degrees: number) => ({ x: centre + r * Math.cos((degrees * Math.PI) / 180), y: centre + r * Math.sin((degrees * Math.PI) / 180) });
  const sweep = props.value % 360;
  const knob = point(props.value);
  const zero = point(0);
  const arc = `M${zero.x} ${zero.y}A${r} ${r} 0 ${Math.abs(sweep) > 180 ? 1 : 0} ${sweep > 0 ? 1 : 0} ${knob.x} ${knob.y}`;

  return (
    <View style={s.area} onLayout={(e) => setSize(Math.floor(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height)))}>
      {size > 0 && (
        <View style={{ width: size, height: size }}>
          <View {...responder.panHandlers} style={{ width: size, height: size }} accessible accessibilityRole="adjustable" accessibilityLabel="Rotation dial">
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={size} height={size}>
                <Circle cx={centre} cy={centre} r={r} stroke="rgba(255,255,255,0.12)" strokeWidth={6} fill="none" />
                {Math.abs(sweep) > 0.5 && <Path d={arc} stroke={ARC} strokeWidth={6} fill="none" />}
                <Circle cx={knob.x} cy={knob.y} r={KNOB} fill={color.text} />
              </Svg>
            </View>
          </View>
          {/* Over the middle of the dial, so that tapping the number types it instead of turning. */}
          <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, s.middle]}>
            <NumberEntry
              style={s.box}
              label={props.label}
              value={props.value}
              min={-props.limit}
              max={props.limit}
              onSubmit={(v) => {
                props.onChange(v);
                props.onDone();
              }}>
              <Text style={s.value}>{Math.round(props.value * 10) / 10}°</Text>
            </NumberEntry>
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  area: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  middle: { alignItems: 'center', justifyContent: 'center' },
  box: { ...glass, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.m },
  value: { color: ARC, fontSize: 30, fontVariant: ['tabular-nums'] },
});
