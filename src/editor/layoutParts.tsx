import React, { useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LAYOUTS, LayoutId } from '../core/layouts';
import { Button, Icon, IconName, Sheet, s as kit } from '../ui/kit';
import { color, glass, radius } from '../ui/theme';
import { steady } from '../ui/steady';

export interface StripItem {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}

const SWATCHES = ['#4E4E58', '#1C2D63', '#85202F'];

/** The bottom row of tools used by the Blurrr, CapCut and Node Video layouts. It scrolls sideways. */
export function ToolStrip({ layout, items }: { layout: Exclude<LayoutId, 'rinse'>; items: StripItem[] }) {
  // Redrawn only when a button looks different. A tap still does what the newest items say.
  const looks = JSON.stringify(items.map((i) => [i.icon, i.label, !!i.disabled, !!i.danger]));
  return <Strip layout={layout} looks={looks} press={(label) => items.find((i) => i.label === label)?.onPress()} />;
}

type Look = [IconName, string, boolean, boolean];

const Strip = steady(function Strip({ layout, looks, press }: { layout: Exclude<LayoutId, 'rinse'>; looks: string; press: (label: string) => void }) {
  const tint = layout === 'blurrr' ? '#17161C' : '#FFFFFF';
  const size = { blurrr: s.square, capcut: s.plain, node: s.swatch }[layout];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, height: STRIP_HEIGHT[layout] }} contentContainerStyle={s.strip}>
      {(JSON.parse(looks) as Look[]).map(([icon, label, disabled, danger], i) => (
        <Pressable
          key={label}
          style={({ pressed }) => [
            s.item,
            size,
            layout === 'node' && { backgroundColor: SWATCHES[i % SWATCHES.length] },
            pressed && { opacity: 0.6 },
            disabled && { opacity: 0.3 },
          ]}
          disabled={disabled}
          onPress={() => press(label)}
          accessibilityRole="button"
          accessibilityLabel={label}>
          <Icon name={icon} size={layout === 'node' ? 18 : 24} tint={danger && layout !== 'node' ? color.danger : tint} />
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: tint, fontSize: layout === 'node' ? 9 : 11 }}>
            {label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
});

export const STRIP_HEIGHT = { blurrr: 84, capcut: 68, node: 58 };

/** Node Video's blue bar: where the playhead is, and drag it to move. */
export function ScrubBar({ frame, total, time, tint, onSeek }: { frame: number; total: number; time: string; tint: string; onSeek: (frame: number) => void }) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ width, total, onSeek });
  latest.current = { width, total, onSeek };
  const from = useRef(0);
  const [responder] = useState(() => {
    const go = (x: number) => {
      const { width, total, onSeek } = latest.current;
      if (width > 0) onSeek(Math.round(Math.max(0, Math.min(1, x / width)) * total));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        from.current = e.nativeEvent.locationX;
        go(from.current);
      },
      onPanResponderMove: (_, g) => go(from.current + g.dx),
    });
  });
  return (
    <View style={s.scrubRow}>
      <View
        {...responder.panHandlers}
        style={s.scrub}
        accessible
        accessibilityLabel="Scrub bar"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View pointerEvents="none" style={s.track}>
          <View style={[s.filled, { width: total ? `${Math.min(100, (frame / total) * 100)}%` : 0 }]} />
        </View>
      </View>
      <Text style={{ color: tint, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{time}</Text>
    </View>
  );
}

/** A tiny drawing of a layout, for the list they are chosen from. */
function Sketch({ id }: { id: LayoutId }) {
  const bar = (top: number, left: number, width: number, height: number, fill: string, round = 1) => (
    <View key={`${top}-${left}`} style={{ position: 'absolute', top, left, width, height, backgroundColor: fill, borderRadius: round }} />
  );
  const parts = {
    rinse: [bar(5, 8, 30, 26, '#3A3552', 3), bar(35, 4, 38, 4, '#22C55E'), bar(41, 10, 28, 4, '#22C55E'), bar(52, 32, 10, 10, color.accent, 5)],
    blurrr: [bar(3, 32, 11, 4, '#C9E63C', 2), bar(10, 7, 32, 24, '#3A3552', 2), bar(38, 4, 38, 4, '#EC6F9B'), bar(44, 4, 30, 4, '#33313B'), ...[0, 1, 2, 3].map((i) => bar(53, 4 + i * 10, 8, 9, '#D5D5DC', 2))],
    capcut: [bar(3, 31, 12, 4, '#3FD0F5', 2), bar(10, 9, 28, 24, '#3A3552', 2), bar(38, 4, 38, 5, '#6B6B75'), bar(45, 12, 30, 4, '#C9A21E'), bar(35, 22, 1.5, 18, '#FFFFFF'), ...[0, 1, 2, 3, 4].map((i) => bar(57, 4 + i * 8, 6, 5, '#77777F', 2))],
    node: [bar(27, 4, 38, 3, '#2F6BFF'), bar(33, 6, 8, 6, '#4E4E58'), bar(33, 17, 8, 6, '#1C2D63'), bar(33, 28, 8, 6, '#85202F'), bar(43, 4, 38, 5, '#85202F'), bar(50, 4, 38, 5, '#1E6340'), bar(57, 4, 38, 5, '#55555F')],
  }[id];
  return <View style={[s.sketch, id === 'blurrr' && { backgroundColor: '#F5F5F7' }]}>{parts}</View>;
}

export function LayoutPicker({ value, onPick, onClose }: { value: LayoutId; onPick: (id: LayoutId) => void; onClose: () => void }) {
  return (
    <Sheet visible onClose={onClose}>
      <Text style={kit.sheetTitle}>Change layout</Text>
      {LAYOUTS.map((l) => (
        <Pressable
          key={l.id}
          style={[s.choice, l.id === value && s.chosen]}
          onPress={() => onPick(l.id)}
          accessibilityRole="button"
          accessibilityState={{ selected: l.id === value }}
          accessibilityLabel={l.name}>
          <Sketch id={l.id} />
          <Text style={s.name}>{l.name}</Text>
          {l.id === value && <Icon name="check" tint={color.accentSoft} />}
        </Pressable>
      ))}
      <Button title="Cancel" onPress={onClose} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  strip: { alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  item: { alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 3 },
  square: { width: 90, height: 70, borderRadius: 14, backgroundColor: '#E5E5EB' },
  plain: { width: 66, height: 60, borderRadius: radius.s },
  swatch: { width: 62, height: 46, borderRadius: 6, gap: 2 },
  scrubRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  scrub: { flex: 1, height: 26, justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#16213F', overflow: 'hidden' },
  filled: { height: 8, backgroundColor: '#2F6BFF' },
  choice: { ...glass, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 8, borderRadius: radius.m },
  chosen: { borderColor: color.accent, borderTopColor: color.accent, borderWidth: 2 },
  sketch: { width: 46, height: 66, borderRadius: 6, backgroundColor: '#05050A', overflow: 'hidden' },
  name: { flex: 1, color: color.text, fontSize: 16, fontWeight: '700' },
});
