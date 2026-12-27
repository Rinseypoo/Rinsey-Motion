import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, IconName } from '../ui/kit';
import { color, radius } from '../ui/theme';

export type Tool = 'color' | 'frame' | 'opacity' | 'transform' | 'arrange' | 'presets' | 'effects';

interface Props {
  /** The playhead is inside the clip, so it can be cut there. */
  canCut: boolean;
  hasSound: boolean;
  muted: boolean;
  onClose: () => void;
  onTrimStart: () => void;
  onSplit: () => void;
  onTrimEnd: () => void;
  onMute: () => void;
  onTool: (tool: Tool) => void;
}

/** The tools for the clip that was tapped. */
export function ClipMenu(props: Props) {
  const small = (icon: IconName, label: string, onPress: () => void, disabled = false, grouped = false) => (
    <Pressable
      key={label}
      style={({ pressed }) => [s.small, grouped && s.grouped, pressed && s.pressed, disabled && s.off]}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Icon name={icon} size={24} />
    </Pressable>
  );
  const tile = (tool: Tool, icon: IconName, label: string) => (
    <Pressable
      key={tool}
      style={({ pressed }) => [s.tile, pressed && s.pressed]}
      onPress={() => props.onTool(tool)}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Icon name={icon} size={28} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={s.label}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={s.root}>
      <View style={s.top}>
        {small('close', 'Close clip tools', props.onClose)}
        <View style={s.cuts}>
          {small('cutStart', 'Trim start', props.onTrimStart, !props.canCut, true)}
          {small('cutBoth', 'Split', props.onSplit, !props.canCut, true)}
          {small('cutEnd', 'Trim end', props.onTrimEnd, !props.canCut, true)}
        </View>
        {small(props.muted ? 'muted' : 'sound', props.muted ? 'Unmute' : 'Mute', props.onMute, !props.hasSound)}
      </View>
      <View style={s.row}>
        {tile('color', 'color', 'Color & Fill')}
        {tile('frame', 'frame', 'Border & Shadow')}
        {tile('opacity', 'opacity', 'Opacity')}
      </View>
      <View style={s.row}>
        {tile('transform', 'transform', 'Move & Transform')}
        {tile('arrange', 'arrange', 'Arrange')}
        {tile('presets', 'star', 'Presets')}
        {tile('effects', 'effects', 'Effects')}
      </View>
    </View>
  );
}

export const TILE = '#272B3D';

const s = StyleSheet.create({
  root: { flex: 1, padding: 10, gap: 8 },
  top: { flexDirection: 'row', gap: 8, height: 46 },
  cuts: { flex: 1, flexDirection: 'row', gap: 2, borderRadius: radius.s, overflow: 'hidden' },
  small: { width: 50, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, backgroundColor: TILE },
  grouped: { flex: 1, width: undefined, borderRadius: 0 },
  row: { flex: 1, flexDirection: 'row', gap: 8 },
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.s, backgroundColor: TILE, paddingHorizontal: 4 },
  label: { color: color.text, fontSize: 12 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.3 },
});
