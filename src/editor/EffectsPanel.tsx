import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { keyAt, valueAt } from '../core/anim';
import { addEffect, animatedOf, moveEffect, removeEffect, setParam, toggleEffect, toggleKeyframe } from '../core/edit';
import { Category, EFFECTS, ParamDef, effectDef } from '../core/effects';
import { Effect } from '../core/model';
import { Chips } from '../ui/kit';
import { color, radius } from '../ui/theme';
import { KeyButton } from './KeyButton';
import { PanelProps } from './panel';
import { Slider } from './Slider';

const CATEGORIES: Category[] = ['Motion', 'Blur', 'Distort', 'Stylize', 'Color'];

export function EffectsPanel(props: PanelProps & { onCurve: (effectId: string, key: string) => void }) {
  const { clip, at } = props;
  const [browsing, setBrowsing] = useState<Category | null>(clip.effects.length ? null : 'Motion');
  const [openId, setOpen] = useState<string | null>(clip.effects[clip.effects.length - 1]?.id ?? null);

  const button = (label: string, onPress: () => void, disabled = false, tint = color.text) => (
    <Pressable style={[s.small, disabled && { opacity: 0.3 }]} disabled={disabled} onPress={onPress} accessibilityRole="button">
      <Text style={{ color: tint, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  const param = (effect: Effect, def: ParamDef) => {
    const target = { effectId: effect.id, key: def.key };
    const animated = animatedOf(clip, target);
    const value = valueAt(animated, at);
    const set = (v: number) => (p: Parameters<typeof setParam>[0]) => setParam(p, clip.id, target, at, v);
    return (
      <View key={def.key}>
        <View style={s.row}>
          <Text style={[s.dim, { flex: 1 }]}>{def.label}</Text>
          {!def.choices && <Text style={s.value}>{Number(value.toFixed(2))}</Text>}
          {!def.choices && animated.keys.length > 0 && button('Curve', () => props.onCurve(effect.id, def.key))}
          {!def.choices && (
            <KeyButton
              animated={animated.keys.length > 0}
              onKey={!!keyAt(animated, at)}
              label={def.label}
              onPress={() => props.onApply((p) => toggleKeyframe(p, clip.id, [target], at))}
            />
          )}
        </View>
        {def.choices ? (
          <Chips<number> options={def.choices.map((label, i) => ({ value: i, label }))} value={Math.round(value)} onChange={(v) => props.onApply(set(v))} />
        ) : (
          <Slider label={def.label} value={value} min={def.min} max={def.max} onChange={(v) => props.onLive(set(v))} onDone={props.onDone} />
        )}
      </View>
    );
  };

  if (browsing) {
    return (
      <View style={s.root}>
        <View style={s.row}>
          {CATEGORIES.map((c) => (
            <Pressable key={c} style={[s.tab, c === browsing && s.tabOn]} onPress={() => setBrowsing(c)} accessibilityRole="button">
              <Text style={s.tabText}>{c}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView contentContainerStyle={s.grid}>
          {EFFECTS.filter((e) => e.category === browsing).map((e) => (
            <Pressable
              key={e.type}
              style={s.card}
              accessibilityRole="button"
              onPress={() => {
                props.onApply((p) => {
                  const next = addEffect(p, clip.id, e.type);
                  const added = next.clips.find((c) => c.id === clip.id)!.effects;
                  setOpen(added[added.length - 1]!.id);
                  return next;
                });
                setBrowsing(null);
              }}>
              <Text style={s.cardText}>{e.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {clip.effects.length > 0 && button(`Back to ${clip.effects.length} applied`, () => setBrowsing(null))}
      </View>
    );
  }

  return (
    <View style={s.root}>
      {button('+ Add effect', () => setBrowsing('Motion'), false, color.cyan)}
      <ScrollView contentContainerStyle={{ gap: 6, paddingBottom: 16 }}>
        {clip.effects.map((effect, i) => {
          const def = effectDef(effect.type);
          const open = openId === effect.id;
          return (
            <View key={effect.id} style={s.effect}>
              <Pressable style={s.row} onPress={() => setOpen(open ? null : effect.id)} accessibilityRole="button">
                <Text style={[s.cardText, { flex: 1 }, !effect.enabled && { color: color.dim }]}>
                  {open ? '▾' : '▸'} {def?.name ?? `Unknown effect (${effect.type})`}
                </Text>
                {button(effect.enabled ? 'On' : 'Off', () => props.onApply((p) => toggleEffect(p, clip.id, effect.id)))}
                {button('↑', () => props.onApply((p) => moveEffect(p, clip.id, effect.id, -1)), i === 0)}
                {button('↓', () => props.onApply((p) => moveEffect(p, clip.id, effect.id, 1)), i === clip.effects.length - 1)}
                {button('✕', () => props.onApply((p) => removeEffect(p, clip.id, effect.id)), false, color.danger)}
              </Pressable>
              {open && def?.params.map((q) => param(effect, q))}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 10, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tab: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: radius.s, backgroundColor: color.raised },
  tabOn: { backgroundColor: color.accent },
  tabText: { color: color.text, fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  card: { flexGrow: 1, flexBasis: '30%', minHeight: 48, borderRadius: radius.s, backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center', padding: 6 },
  cardText: { color: color.text, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  effect: { backgroundColor: color.surface, borderRadius: radius.s, padding: 8, gap: 4 },
  small: { minWidth: 32, height: 30, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, backgroundColor: color.raised },
  dim: { color: color.dim, fontSize: 12 },
  value: { color: color.text, fontSize: 12, fontVariant: ['tabular-nums'] },
});
