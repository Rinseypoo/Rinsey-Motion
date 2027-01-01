import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { steady } from './steady';
import { color, glass, glow, radius } from './theme';

const ICONS = {
  play: 'M7 4.5v15l12-7.5z',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  rotate: 'M19 12a7 7 0 11-2.5-5.4M17 2v5h-5',
  scale: 'M4 13h7v7H4zM12 12l8-8M13 4h7v7',
  stretch: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  anchor: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 10a2 2 0 100 4 2 2 0 000-4z',
  link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1',
  check: 'M5 12l5 5 9-10',
  shapes: 'M7 3a4 4 0 100 8 4 4 0 000-8zM13 13h8v8h-8zM7 13l4 8H3zM17 3l4 7h-8z',
  null: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 9v6M9 12h6',
  group: 'M4 4h11v11H4zM9 9h11v11H9z',
  ungroup: 'M3 3h8v8H3zM13 13h8v8h-8z',
  layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  transform: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  effects: 'M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.2-6.3L3 12l6.8-2.7z',
  pause: 'M8 5v14M16 5v14',
  stepBack: 'M17 5l-9 7 9 7zM6 5v14',
  stepForward: 'M7 5l9 7-9 7zM18 5v14',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 016 6',
  redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  split: 'M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4',
  trimIn: 'M8 4v16M8 4h4M8 20h4M13 12h7M17 9l3 3-3 3',
  trimOut: 'M16 4v16M16 4h-4M16 20h-4M11 12H4M7 9l-3 3 3 3',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  left: 'M19 12H5M11 6l-6 6 6 6',
  right: 'M5 12h14M13 6l6 6-6 6',
  back: 'M15 5l-7 7 7 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  folder: 'M3 6h6l2 2h10v11H3z',
  layout: 'M4 4h16v16H4zM4 10h16M10 10v10',
  media: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
  library: 'M5 4v16M10 4v16M14 5l5 14',
  gear: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4 4',
  cutStart: 'M12 3v18M21 8h-6v8h6M9 8H7M4 8H3M9 16H7M4 16H3M9 11v2',
  cutBoth: 'M12 3v18M21 8h-6v8h6M3 8h6v8H3',
  cutEnd: 'M12 3v18M3 8h6v8H3M15 8h2M20 8h1M15 16h2M20 16h1M15 11v2',
  sound: 'M4 9h4l6-5v16l-6-5H4zM17 9a4 4 0 010 6M19.5 6.5a8 8 0 010 11',
  muted: 'M4 9h4l6-5v16l-6-5H4zM17 9l5 6M22 9l-5 6',
  color: 'M12 3c3 4 6 7.5 6 11a6 6 0 01-12 0c0-3.500 3-7 6-11zM9 15a3 3 0 003 3',
  frame: 'M4 4h16v16H4zM8 8h8v8H8z',
  opacity: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M15 5v14M18 7.500v9',
  arrange: 'M4 4h11v11H4zM9 15v5h11V9h-5',
  mask: 'M4 4h16v16H4zM12 7a5 5 0 100 10 5 5 0 000-10z',
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.2-5.6-3.1-5.6 3.1 1.2-6.2L3 9.600l6.3-.8z',
  keyAdd: 'M12 3l8 9-8 9-8-9zM12 9v6M9 12h6',
  graph: 'M4 4v16h16M6 18c7 0 4-12 13-12',
  reset: 'M5 12a7 7 0 107-7H8M10 2L7 5l3 3',
};

export type IconName = keyof typeof ICONS;

export const Icon = React.memo(function Icon({ name, size = 22, tint = color.text }: { name: IconName; size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={ICONS[name]} stroke={tint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
});

export const IconButton = steady(function IconButton(props: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  caption?: boolean;
  tint?: string;
  /** For rows with many buttons, where the room is better given to the picture. */
  small?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [s.iconButton, props.small && s.smallButton, pressed && s.pressed, props.disabled && s.disabled]}>
      <Icon name={props.icon} tint={props.tint} />
      {props.caption && <Text style={s.caption}>{props.label}</Text>}
    </Pressable>
  );
});

export function Button(props: { title: string; onPress: () => void; primary?: boolean; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [s.button, props.primary && s.primary, pressed && s.pressed, props.disabled && s.disabled]}>
      <Text style={[s.buttonText, props.danger && { color: color.danger }]}>{props.title}</Text>
    </Pressable>
  );
}

export function Header({ title, onBack, right, tint, slim }: { title: string; onBack: () => void; right?: React.ReactNode; tint?: string; slim?: boolean }) {
  return (
    <View style={[s.header, slim && s.slim]}>
      <View style={s.back}>
        <IconButton icon="back" label="Back" onPress={onBack} tint={tint} />
      </View>
      <Text numberOfLines={1} style={[s.headerTitle, !!tint && { color: tint }]}>
        {title}
      </Text>
      {right}
    </View>
  );
}

export function Chips<T extends string | number>(props: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={s.chips}>
      {props.options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="button"
          accessibilityState={{ selected: o.value === props.value }}
          onPress={() => props.onChange(o.value)}
          style={[s.chip, o.value === props.value && s.chipOn]}>
          <Text style={s.buttonText}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>{children}</View>
      </View>
    </Modal>
  );
}

/** Text entry dialog. Alert.prompt exists only on iOS, so this works on both. */
export function RenameSheet(props: {
  initial: string;
  title?: string;
  action?: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const [value, setValue] = useState(props.initial);
  return (
    <Sheet visible onClose={props.onClose}>
      <Text style={s.sheetTitle}>{props.title ?? 'Rename project'}</Text>
      <TextInput autoFocus selectTextOnFocus value={value} onChangeText={setValue} style={s.input} maxLength={80} />
      <Button primary title={props.action ?? 'Save name'} onPress={() => props.onSubmit(value)} />
    </Sheet>
  );
}

export const s = StyleSheet.create({
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRadius: radius.pill },
  smallButton: { minWidth: 36, minHeight: 40, paddingHorizontal: 4 },
  slim: { paddingVertical: 1 },
  back: { ...glass, borderRadius: radius.pill },
  caption: { color: color.dim, fontSize: 11, marginTop: 3 },
  pressed: { backgroundColor: color.raised },
  disabled: { opacity: 0.3 },
  button: { ...glass, borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center' },
  primary: { backgroundColor: color.accent, ...glow },
  buttonText: { color: color.text, fontSize: 15, fontWeight: '600' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 6 },
  headerTitle: { flex: 1, color: color.text, fontSize: 18, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { ...glass, paddingVertical: 9, paddingHorizontal: 15, borderRadius: radius.pill },
  chipOn: { backgroundColor: color.accent, borderColor: color.accentSoft, borderTopColor: '#C4B5FD' },
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.7)' },
  // Nearly solid: what is written on a popup has to read over whatever is behind it.
  sheet: { ...glass, backgroundColor: 'rgba(24,20,40,0.97)', borderRadius: radius.l, padding: 18, gap: 12, maxHeight: '90%' },
  sheetTitle: { color: color.text, fontSize: 18, fontWeight: '700' },
  input: { ...glass, color: color.text, borderRadius: radius.s, padding: 12, fontSize: 16 },
});
