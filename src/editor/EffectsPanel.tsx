import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { keyAt, valueAt } from '../core/anim';
import { Target, animatedOf, moveEffect, removeEffect, setParam, toggleEffect, toggleKeyframe } from '../core/edit';
import { ParamDef, effectDef } from '../core/effects';
import { Effect } from '../core/model';
import { Chips } from '../ui/kit';
import { color, radius } from '../ui/theme';
import { TILE } from './ClipMenu';
import { KeyButton } from './KeyButton';
import { PanelProps } from './panel';
import { Slider } from './Slider';

export type ParamTarget = Extract<Target, { effectId: string }>;

interface Props extends PanelProps {
  /** Limits the panel to these effects, offering to add the ones the clip lacks. */
  only?: string[];
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** The setting the keyframe and graph buttons act on. */
  focus: ParamTarget | null;
  onFocus: (target: ParamTarget) => void;
  onBrowse: () => void;
  onAdd: (type: string) => void;
}

export function EffectsPanel(props: Props) {
  const { clip, at, only, focus } = props;
  const shown = only ? clip.effects.filter((e) => only.includes(e.type)) : clip.effects;
  const missing = only?.filter((type) => !clip.effects.some((e) => e.type === type)) ?? [];

  const button = (label: string, name: string, onPress: () => void, disabled = false, tint = color.text) => (
    <Pressable style={[s.small, disabled && { opacity: 0.3 }]} disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={name}>
      <Text style={{ color: tint, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  const param = (effect: Effect, def: ParamDef) => {
    const target = { effectId: effect.id, key: def.key };
    const animated = animatedOf(clip, target);
    const value = valueAt(animated, at);
    const focused = focus?.effectId === effect.id && focus.key === def.key;
    const set = (v: number) => (p: Parameters<typeof setParam>[0]) => setParam(p, clip.id, target, at, v);
    return (
      <View key={def.key} style={[s.param, focused && s.focused]}>
        <Pressable style={s.row} onPress={() => !def.choices && props.onFocus(target)}>
          <Text style={[s.dim, { flex: 1 }]}>{def.label}</Text>
          {!def.choices && <Text style={s.value}>{Number(value.toFixed(2))}</Text>}
          {!def.choices && (
            <KeyButton
              animated={animated.keys.length > 0}
              onKey={!!keyAt(animated, at)}
              label={def.label}
              onPress={() => {
                props.onFocus(target);
                props.onApply((p) => toggleKeyframe(p, clip.id, [target], at));
              }}
            />
          )}
        </Pressable>
        {def.choices ? (
          <Chips<number> options={def.choices.map((label, i) => ({ value: i, label }))} value={Math.round(value)} onChange={(v) => props.onApply(set(v))} />
        ) : (
          <Slider
            label={def.label}
            value={value}
            min={def.min}
            max={def.max}
            onChange={(v) => {
              if (!focused) props.onFocus(target);
              props.onLive(set(v));
            }}
            onDone={props.onDone}
          />
        )}
      </View>
    );
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={s.root}>
      {!only && (
        <Pressable style={s.add} onPress={props.onBrowse} accessibilityRole="button">
          <Text style={s.addText}>+ Add Effect</Text>
        </Pressable>
      )}
      {missing.map((type) => (
        <Pressable key={type} style={s.add} onPress={() => props.onAdd(type)} accessibilityRole="button">
          <Text style={s.addText}>+ Add {effectDef(type)!.name}</Text>
        </Pressable>
      ))}
      {only?.includes('shadow') && <Text style={s.dim}>A shadow shows once the clip is smaller than the screen.</Text>}
      {shown.map((effect) => {
        const def = effectDef(effect.type);
        const open = props.openId === effect.id;
        const i = clip.effects.indexOf(effect);
        return (
          <View key={effect.id} style={s.effect}>
            <Pressable style={s.row} onPress={() => props.onOpen(open ? null : effect.id)} accessibilityRole="button">
              <Text numberOfLines={1} style={[s.name, !effect.enabled && { color: color.dim }]}>
                {open ? '▾' : '▸'} {def?.name ?? `Unknown effect (${effect.type})`}
              </Text>
              {button(effect.enabled ? 'On' : 'Off', 'Turn effect on or off', () => props.onApply((p) => toggleEffect(p, clip.id, effect.id)))}
              {!only && button('↑', 'Move effect up', () => props.onApply((p) => moveEffect(p, clip.id, effect.id, -1)), i === 0)}
              {!only && button('↓', 'Move effect down', () => props.onApply((p) => moveEffect(p, clip.id, effect.id, 1)), i === clip.effects.length - 1)}
              {button('✕', 'Remove effect', () => props.onApply((p) => removeEffect(p, clip.id, effect.id)), false, color.danger)}
            </Pressable>
            {open && def?.params.map((q) => param(effect, q))}
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { padding: 10, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  add: { paddingVertical: 13, alignItems: 'center', borderRadius: radius.s, backgroundColor: TILE },
  addText: { color: color.text, fontSize: 17 },
  effect: { backgroundColor: TILE, borderRadius: radius.s, padding: 8, gap: 4 },
  name: { flex: 1, color: color.text, fontSize: 13, fontWeight: '600' },
  param: { borderRadius: radius.s, paddingHorizontal: 4, borderWidth: 1, borderColor: 'transparent' },
  focused: { borderColor: color.cyan },
  small: { minWidth: 32, height: 30, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, backgroundColor: color.raised },
  dim: { color: color.dim, fontSize: 12 },
  value: { color: color.text, fontSize: 12, fontVariant: ['tabular-nums'] },
});
