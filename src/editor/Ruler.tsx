import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { steady } from '../ui/steady';
import { color, glass, radius } from '../ui/theme';
import { NumberEntry } from './NumberEntry';

interface Props {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  /** Called when the finger lifts, so one drag is one undo step. */
  onDone?: () => void;
  label: string;
  /** Written in a box to the left, when there is nothing above naming it. */
  name?: string;
  unit?: string;
  /** Change per point of finger travel, where the range alone would make it too quick. */
  rate?: number;
}

const HEIGHT = 44;
const SPACING = 9;
const NEEDLE = color.accentSoft;

const stepFor = (min: number, max: number) => (max - min > 50 ? 1 : max - min > 10 ? 0.1 : 0.01);
/** How much one point of finger travel changes the value. */
const perPoint = (min: number, max: number) => Math.min(1, (max - min) / 300);

/** A tape of tick marks that slides under a fixed needle. Drag right to turn the value up. */
export const Ruler = steady(function Ruler(props: Props) {
  const [width, setWidth] = useState(0);
  const live = useRef(props);
  live.current = props;

  const [responder] = useState(() => {
    let from = 0;
    let origin = 0;
    let active = false;
    const finish = () => {
      if (active) live.current.onDone?.();
      active = false;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // A swipe up or down scrolls the list; only a sideways one turns the ruler.
      onPanResponderTerminationRequest: () => !active,
      onShouldBlockNativeResponder: () => false,
      onPanResponderGrant: () => {
        from = live.current.value;
        active = false;
      },
      onPanResponderMove: (_, g) => {
        if (!active) {
          if (Math.abs(g.dx) < 6 || Math.abs(g.dx) < Math.abs(g.dy)) return;
          active = true;
          origin = g.dx;
        }
        const { min, max, onChange } = live.current;
        const step = stepFor(min, max);
        const raw = from + (g.dx - origin) * (live.current.rate ?? perPoint(min, max));
        onChange(Math.max(min, Math.min(max, Math.round(raw / step) * step)));
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  });

  const travel = (props.value - props.min) / (props.rate ?? (perPoint(props.min, props.max) || 1));
  const offset = ((travel % SPACING) + SPACING) % SPACING;
  const middle = width / 2;
  // The marks fade toward the ends. Each shade is drawn as one path.
  const marks = ['', '', ''];
  for (let x = offset; x < width; x += SPACING) {
    const near = Math.max(0, 1 - Math.abs(x - middle) / (middle || 1));
    marks[Math.min(2, Math.floor(near * 3))] += `M${x.toFixed(1)} 8V${HEIGHT - 8}`;
  }
  const digits = stepFor(props.min, props.max) < 0.1 ? 2 : 1;

  return (
    <View style={s.row}>
      {!!props.name && (
        <View style={s.name}>
          <Text numberOfLines={2} style={s.nameText}>
            {props.name}
          </Text>
        </View>
      )}
      <View
        {...responder.panHandlers}
        style={s.tape}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={props.label}>
        <View pointerEvents="none">
          <Svg width={width} height={HEIGHT}>
            {marks.map((d, i) => (d ? <Path key={i} d={d} stroke={color.text} strokeWidth={1} opacity={0.15 + 0.14 * i} fill="none" /> : null))}
          </Svg>
        </View>
        <View pointerEvents="none" style={[s.needle, { left: middle - 1 }]} />
      </View>
      <NumberEntry
        style={s.value}
        label={props.label}
        value={props.value}
        min={props.min}
        max={props.max}
        onSubmit={(v) => {
          props.onChange(v);
          props.onDone?.();
        }}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.valueText}>
          {props.value.toFixed(digits)}
          {props.unit ?? ''}
        </Text>
      </NumberEntry>
    </View>
  );
});

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...glass, width: 58, height: HEIGHT, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  nameText: { color: color.text, fontSize: 11, textAlign: 'center' },
  tape: { flex: 1, height: HEIGHT, overflow: 'hidden' },
  needle: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: NEEDLE },
  value: { ...glass, width: 72, height: HEIGHT, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  valueText: { color: color.text, fontSize: 15, fontVariant: ['tabular-nums'] },
});
