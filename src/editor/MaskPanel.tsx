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
  project: Project;
  /** The ruler last turned is the one the keyframe and graph buttons work on. */
  onFocus: (focus: ParamTarget | null) => void;
  /** Pick a shape to cut this layer with. */
  onPickShape: () => void;
  /** For a shape mask: pick another shape, or move it. */
  onChangeShape: () => void;
  onMove: () => void;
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
      clips: p.clips.map((c) =>
        c.id === clip.id
          ? { ...c, mask: mode === 'Off' ? undefined : mode === 'Include' ? 'include' : 'exclude', maskFor: mode === 'Off' ? undefined : c.maskFor }
          : c,
      ),
    }));

  // What a mask cuts: the one layer it was made for, or everything under it.
  const at_ = props.project.clips.findIndex((c) => c.id === clip.id);
  const beneath = props.project.clips.slice(0, Math.max(0, at_)).reverse().find((c) => !c.kind && !c.mask);
  const targetId = clip.maskFor ?? beneath?.id;
  const setCuts = (only: boolean) =>
    props.onApply((p) => ({ ...p, clips: p.clips.map((c) => (c.id === clip.id ? { ...c, maskFor: only ? targetId : undefined } : c)) }));
  const button = (label: string, onPress: () => void, primary = false) => (
    <Pressable style={[s.button, primary && s.chipOn]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={s.chipText}>{label}</Text>
    </Pressable>
  );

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

  const layerChips = (
    <>
      <Text style={s.title}>Use this layer to mask {clip.maskFor ? 'one layer' : 'the layers under it'}</Text>
      {chips('Layer mask', MODES, layerMode, setLayer)}
      <Text style={s.dim}>
        {layerMode === 'Off'
          ? 'The shape of this layer (a shape, a cut-out picture, or a layer with a shape mask) becomes the mask.'
          : layerMode === 'Include'
            ? 'This layer is hidden. What it masks shows only inside its shape.'
            : 'This layer is hidden. Its shape is cut out of what it masks.'}
      </Text>
    </>
  );

  // A layer that is already a mask needs its own settings first.
  if (clip.mask) {
    return (
      <ScrollView contentContainerStyle={s.root}>
        {layerChips}
        <View style={s.chips}>
          {button('Move the mask', props.onMove, true)}
          {!!clip.shape && button('Change mask shape', props.onChangeShape)}
        </View>
        {!!targetId && (
          <>
            <Text style={s.title}>Cuts</Text>
            <View style={s.chips}>
              {([true, false] as const).map((only) => (
                <Pressable
                  key={String(only)}
                  style={[s.chip, !!clip.maskFor === only && s.chipOn]}
                  onPress={() => setCuts(only)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !!clip.maskFor === only }}
                  accessibilityLabel={only ? 'Cuts one layer' : 'Cuts everything under'}>
                  <Text numberOfLines={1} style={s.chipText}>
                    {only ? `Only ${props.project.clips.find((c) => c.id === targetId)?.name ?? props.project.assets[props.project.clips.find((c) => c.id === targetId)?.assetId ?? '']?.name ?? 'one layer'}` : 'All under it'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={s.root}>
      <Text style={s.title}>Mask with a shape</Text>
      <View style={s.chips}>{button('Pick a mask shape', props.onPickShape, true)}</View>
      <Text style={s.title}>Cut a soft shape out of this layer</Text>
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
      {layerChips}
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
  button: { flex: 1, height: 40, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line },
});
