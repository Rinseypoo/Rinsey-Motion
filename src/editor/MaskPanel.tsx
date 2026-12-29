import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { valueAt } from '../core/anim';
import { addEffect, setParam } from '../core/edit';
import { effectDef } from '../core/effects';
import { Project } from '../core/model';
import { color, radius } from '../ui/theme';
import { ParamTarget } from './EffectsPanel';
import { PanelProps } from './panel';
import { Ruler } from './Ruler';

const MODES = ['Off', 'Include', 'Exclude'] as const;
const SHAPE = 'shapemask';

interface Props extends PanelProps {
  /** The ruler last turned is the one the keyframe and graph buttons work on. */
  onFocus: (focus: ParamTarget | null) => void;
}

/**
 * Masking, two ways: this layer as a mask over the layers under it, or a shape cut into this
 * layer. Each can include (keep what is inside) or exclude (cut it out).
 */
export function MaskPanel(props: Props) {
  const { clip, at } = props;
  const shape = clip.effects.find((e) => e.type === SHAPE);
  const def = effectDef(SHAPE)!;
  const value = (key: string) => {
    const animated = shape?.params[key];
    return animated ? valueAt(animated, at) : def.params.find((q) => q.key === key)!.def;
  };

  const chips = <T extends string>(name: string, options: readonly T[], chosen: T, pick: (option: T) => void) => (
    <View style={s.chips}>
      {options.map((option) => (
        <Pressable
          key={option}
          style={[s.chip, option === chosen && s.chipOn]}
          onPress={() => pick(option)}
          accessibilityRole="button"
          accessibilityState={{ selected: option === chosen }}
          accessibilityLabel={`${name} ${option}`}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={s.chipText}>
            {option}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const layerMode = clip.mask === 'include' ? 'Include' : clip.mask === 'exclude' ? 'Exclude' : 'Off';
  const setLayer = (mode: (typeof MODES)[number]) =>
    props.onApply((p) => ({
      ...p,
      clips: p.clips.map((c) => (c.id === clip.id ? { ...c, mask: mode === 'Off' ? undefined : mode === 'Include' ? 'include' : 'exclude' } : c)),
    }));

  const shapeMode = !shape || !shape.enabled ? 'Off' : value('mode') > 0.5 ? 'Exclude' : 'Include';
  const setShape = (mode: (typeof MODES)[number]) => {
    if (mode === 'Off') props.onFocus(null);
    props.onApply((p) => {
      if (mode === 'Off') {
        return { ...p, clips: p.clips.map((c) => (c.id === clip.id ? { ...c, effects: c.effects.filter((e) => e.type !== SHAPE) } : c)) };
      }
      let next: Project = shape ? p : addEffect(p, clip.id, SHAPE);
      next = {
        ...next,
        clips: next.clips.map((c) => (c.id === clip.id ? { ...c, effects: c.effects.map((e) => (e.type === SHAPE ? { ...e, enabled: true } : e)) } : c)),
      };
      const id = next.clips.find((c) => c.id === clip.id)!.effects.find((e) => e.type === SHAPE)!.id;
      return setParam(next, clip.id, { effectId: id, key: 'mode' }, at, mode === 'Exclude' ? 1 : 0);
    });
  };

  const names = def.params.find((q) => q.key === 'shape')!.choices!;

  return (
    <ScrollView contentContainerStyle={s.root}>
      <Text style={s.title}>Cut a shape out of this layer</Text>
      {chips('Shape mask', MODES, shapeMode, setShape)}
      {shape && shapeMode !== 'Off' && (
        <>
          {chips('Shape', names, names[Math.round(value('shape'))]!, (name) =>
            props.onApply((p) => setParam(p, clip.id, { effectId: shape.id, key: 'shape' }, at, names.indexOf(name))),
          )}
          {def.params
            .filter((q) => !q.choices)
            .map((q) => (
              <Ruler
                key={q.key}
                name={q.label.replace(/ \(.*\)$/, '')}
                label={`Mask ${q.label}`}
                value={value(q.key)}
                min={q.min}
                max={q.max}
                onChange={(v) => {
                  props.onFocus({ effectId: shape.id, key: q.key });
                  props.onLive((p) => setParam(p, clip.id, { effectId: shape.id, key: q.key }, at, v));
                }}
                onDone={props.onDone}
              />
            ))}
        </>
      )}
      <Text style={s.title}>Use this layer to mask the layers under it</Text>
      {chips('Layer mask', MODES, layerMode, setLayer)}
      <Text style={s.dim}>
        {layerMode === 'Off'
          ? 'The shape of this layer (a cut-out picture, or a layer with a shape mask) becomes the mask.'
          : layerMode === 'Include'
            ? 'This layer is hidden. The layers under it show only inside its shape.'
            : 'This layer is hidden. Its shape is cut out of the layers under it.'}
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { padding: 8, gap: 8 },
  title: { color: color.text, fontSize: 12, fontWeight: '700' },
  dim: { color: color.dim, fontSize: 11 },
  chips: { flexDirection: 'row', gap: 4 },
  chip: { flex: 1, height: 34, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
  chipOn: { backgroundColor: color.accent },
  chipText: { color: color.text, fontSize: 12 },
});
