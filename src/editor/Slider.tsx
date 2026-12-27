import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { color } from '../ui/theme';

interface Props {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  /** Called when the finger lifts, so one drag is one undo step. */
  onDone?: () => void;
  label: string;
}

export function Slider(props: Props) {
  const [width, setWidth] = useState(1);
  const live = useRef({ ...props, width, from: 0 });
  Object.assign(live.current, props, { width });

  const [responder] = useState(() => {
    const emit = (x: number) => {
      const { min, max, width: w, onChange } = live.current;
      const raw = min + (max - min) * Math.max(0, Math.min(1, x / w));
      const step = max - min > 50 ? 1 : max - min > 10 ? 0.1 : 0.01;
      onChange(Math.round(raw / step) * step);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        live.current.from = e.nativeEvent.locationX;
        emit(live.current.from);
      },
      onPanResponderMove: (_, g) => emit(live.current.from + g.dx),
      onPanResponderRelease: () => live.current.onDone?.(),
      onPanResponderTerminate: () => live.current.onDone?.(),
    });
  });

  const part = Math.max(0, Math.min(1, (props.value - props.min) / (props.max - props.min || 1)));
  return (
    <View
      {...responder.panHandlers}
      style={s.hit}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="adjustable"
      accessibilityLabel={props.label}>
      <View pointerEvents="none" style={s.rail}>
        <View style={[s.fill, { width: part * width }]} />
      </View>
      <View pointerEvents="none" style={[s.knob, { left: part * width - 8 }]} />
    </View>
  );
}

const s = StyleSheet.create({
  hit: { height: 30, justifyContent: 'center', marginHorizontal: 8 },
  rail: { height: 4, borderRadius: 2, backgroundColor: color.line },
  fill: { height: 4, borderRadius: 2, backgroundColor: color.accent },
  knob: { position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: color.text },
});
