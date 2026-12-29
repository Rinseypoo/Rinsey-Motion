import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { color } from './theme';

/** Where the purple light falls on the background: across, down, size and strength. */
const LIGHTS = [
  { x: '8%', y: '0%', r: '75%', tint: color.accent, strength: 0.34 },
  { x: '100%', y: '38%', r: '60%', tint: '#4F46E5', strength: 0.18 },
  { x: '20%', y: '100%', r: '70%', tint: '#7C3AED', strength: 0.2 },
];

/** The lit background behind a whole screen, which the panes of glass show through to. */
export function Backdrop() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.base]}>
      <Svg width="100%" height="100%">
        <Defs>
          {LIGHTS.map((l, i) => (
            <RadialGradient key={i} id={`light${i}`} cx={l.x} cy={l.y} r={l.r} fx={l.x} fy={l.y}>
              <Stop offset="0" stopColor={l.tint} stopOpacity={l.strength} />
              <Stop offset="1" stopColor={l.tint} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {LIGHTS.map((_, i) => (
          <Rect key={i} width="100%" height="100%" fill={`url(#light${i})`} />
        ))}
      </Svg>
    </View>
  );
}

/** A slanting shine, or a shade rising from the bottom, inside a pane. The pane clips it. */
export function Sheen({ shade }: { shade?: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="sheen" x1="0" y1="0" x2={shade ? '0' : '1'} y2="1">
            <Stop offset="0" stopColor={shade ? '#000000' : '#FFFFFF'} stopOpacity={shade ? 0 : 0.12} />
            <Stop offset="0.5" stopColor={shade ? '#000000' : '#FFFFFF'} stopOpacity={shade ? 0.1 : 0.02} />
            <Stop offset="1" stopColor={shade ? '#000000' : color.accent} stopOpacity={shade ? 0.85 : 0.14} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#sheen)" />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({
  base: { backgroundColor: color.bg },
});
