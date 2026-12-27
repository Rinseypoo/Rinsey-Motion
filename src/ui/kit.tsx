import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, radius } from './theme';

const ICONS = {
  play: 'M7 4.5v15l12-7.5z',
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
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, tint = color.text }: { name: IconName; size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={ICONS[name]} stroke={tint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  caption?: boolean;
  tint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [s.iconButton, pressed && s.pressed, props.disabled && s.disabled]}>
      <Icon name={props.icon} tint={props.tint} />
      {props.caption && <Text style={s.caption}>{props.label}</Text>}
    </Pressable>
  );
}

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

export function Header({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  return (
    <View style={s.header}>
      <IconButton icon="back" label="Back" onPress={onBack} />
      <Text numberOfLines={1} style={s.headerTitle}>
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
export function RenameSheet(props: { initial: string; onClose: () => void; onSubmit: (name: string) => void }) {
  const [value, setValue] = useState(props.initial);
  return (
    <Sheet visible onClose={props.onClose}>
      <Text style={s.sheetTitle}>Rename project</Text>
      <TextInput autoFocus selectTextOnFocus value={value} onChangeText={setValue} style={s.input} maxLength={80} />
      <Button primary title="Save name" onPress={() => props.onSubmit(value)} />
    </Sheet>
  );
}

export const s = StyleSheet.create({
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRadius: radius.s },
  caption: { color: color.dim, fontSize: 11, marginTop: 3 },
  pressed: { backgroundColor: color.raised },
  disabled: { opacity: 0.3 },
  button: { backgroundColor: color.raised, borderRadius: radius.m, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center' },
  primary: { backgroundColor: color.accent },
  buttonText: { color: color.text, fontSize: 15, fontWeight: '600' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 6 },
  headerTitle: { flex: 1, color: color.text, fontSize: 18, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 9, paddingHorizontal: 15, borderRadius: radius.s, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.7)' },
  sheet: { backgroundColor: color.surface, borderRadius: radius.m, padding: 18, gap: 12, maxHeight: '90%', borderWidth: 1, borderColor: color.line },
  sheetTitle: { color: color.text, fontSize: 18, fontWeight: '700' },
  input: { backgroundColor: color.raised, color: color.text, borderRadius: radius.s, padding: 12, fontSize: 16 },
});
