import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, IconName } from '../ui/kit';
import { steady } from '../ui/steady';
import { color, glass, radius } from '../ui/theme';

export type Tool = 'color' | 'frame' | 'opacity' | 'transform' | 'arrange' | 'presets' | 'effects' | 'mask';

interface Props {
  /** Set for a null, group or audio layer, which have no picture of their own. */
  kind?: 'null' | 'group' | 'audio';
  /** The layer is a video whose sound can be taken out. */
  canExtract: boolean;
  onExtract: () => void;
  onLink: () => void;
  onUngroup: () => void;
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
export const ClipMenu = steady(function ClipMenu(props: Props) {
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
          {small('cutStart', 'Trim start', props.onTrimStart, !props.canCut || props.kind === 'group', true)}
          {small('cutBoth', 'Split', props.onSplit, !props.canCut || props.kind === 'null' || props.kind === 'group', true)}
          {small('cutEnd', 'Trim end', props.onTrimEnd, !props.canCut || props.kind === 'group', true)}
        </View>
        {props.kind !== 'audio' && small('link', 'Link to null', props.onLink)}
        {small(props.muted ? 'muted' : 'sound', props.muted ? 'Unmute' : 'Mute', props.onMute, !props.hasSound)}
      </View>
      <View style={s.row}>
        {!props.kind && tile('color', 'color', 'Color & Fill')}
        {!props.kind && tile('frame', 'frame', 'Border & Shadow')}
        {props.kind !== 'audio' && tile('opacity', 'opacity', 'Opacity')}
        {!props.kind && tile('mask', 'mask', 'Mask')}
        {props.canExtract && (
          <Pressable style={({ pressed }) => [s.tile, pressed && s.pressed]} onPress={props.onExtract} accessibilityRole="button" accessibilityLabel="Extract audio">
            <Icon name="sound" size={28} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={s.label}>
              Extract audio
            </Text>
          </Pressable>
        )}
        {props.kind === 'group' && (
          <Pressable style={({ pressed }) => [s.tile, pressed && s.pressed]} onPress={props.onUngroup} accessibilityRole="button" accessibilityLabel="Ungroup">
            <Icon name="ungroup" size={28} />
            <Text style={s.label}>Ungroup</Text>
          </Pressable>
        )}
      </View>
      <View style={s.row}>
        {props.kind !== 'audio' && tile('transform', 'transform', 'Move & Transform')}
        {tile('arrange', 'arrange', 'Arrange')}
        {!props.kind && tile('presets', 'star', 'Presets')}
        {!props.kind && tile('effects', 'effects', 'Effects')}
      </View>
    </View>
  );
});

export const TILE = glass.backgroundColor;

const s = StyleSheet.create({
  root: { flex: 1, padding: 8, gap: 6 },
  top: { flexDirection: 'row', gap: 8, height: 40 },
  cuts: { flex: 1, flexDirection: 'row', gap: 2, borderRadius: radius.s, overflow: 'hidden' },
  small: { ...glass, width: 50, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s },
  grouped: { flex: 1, width: undefined, borderRadius: 0 },
  row: { flex: 1, flexDirection: 'row', gap: 8 },
  tile: { ...glass, flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: radius.m, paddingHorizontal: 4 },
  label: { color: color.text, fontSize: 12 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.3 },
});
