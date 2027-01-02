import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Autosaver } from '../core/autosave';
import { keyAt } from '../core/anim';
import { Target, addEffect, animatedOf, keyframeFrames, moveKeyframes, resetTransform, setShape, toggleKeyframe, toggleMute } from '../core/edit';
import { effectDef } from '../core/effects';
import { commit, redo, startHistory, undo } from '../core/history';
import { addNull, canLink, groupClips, linkTo, ungroup } from '../core/layers';
import { LayoutId, layoutOf } from '../core/layouts';
import { Asset, Project, cleanName } from '../core/model';
import * as T from '../core/timeline';
import { hasSound } from '../platform/exporter';
import { importMedia } from '../platform/importMedia';
import { library, mediaUri, projects, settings } from '../platform/services';
import { AssetRow } from '../screens/LibraryScreens';
import { Button, Header, Icon, IconButton, IconName, RenameSheet, Sheet, s as kit } from '../ui/kit';
import { Held } from '../ui/steady';
import { color, glass, glow, radius } from '../ui/theme';
import { ClipMenu, Tool } from './ClipMenu';
import { CurveEditor } from './CurveEditor';
import { EffectBrowser } from './EffectBrowser';
import { EffectsPanel, ParamTarget } from './EffectsPanel';
import { MaskPanel } from './MaskPanel';
import { ExportSheet } from './ExportSheet';
import { FillPanel } from './FillPanel';
import { LayoutPicker, ScrubBar, StripItem, ToolStrip } from './layoutParts';
import { SKINS } from './skins';
import { PanelProps } from './panel';
import { PresetsPanel } from './PresetsPanel';
import { Preview } from './Preview';
import { ShapePicker } from './ShapePicker';
import { Mode, TransformPanel, modeProps } from './TransformPanel';
import { Timeline, TIMELINE_HEIGHT, compactHeight } from './Timeline';

const MIN_ZOOM = 8;
const MAX_ZOOM = 240;

/** What is open in the tool box. */
type Panel = Exclude<Tool, 'opacity'>;

const ONLY: Partial<Record<Panel, string[]>> = { color: ['color'], frame: ['border', 'shadow'] };

export function EditorScreen({ initial, onClose }: { initial: Project; onClose: () => void }) {
  const [history, setHistory] = useState(() => startHistory(initial));
  // An edit still under the finger. It becomes one undo step when the finger lifts.
  const [draft, setDraft] = useState<Project | null>(null);
  const draftRef = useRef<Project | null>(null);
  const project = draft ?? history.present;
  const [panel, setPanel] = useState<Panel | null>(null);
  const [graph, setGraph] = useState(false);
  const [mode, setMode] = useState<Mode>('Move');
  // A finger is moving the selected layer on the trackpad.
  const [moving, setMoving] = useState(false);
  const [openEffect, setOpenEffect] = useState<string | null>(null);
  const [focus, setFocus] = useState<ParamTarget | null>(null);
  const [browsing, setBrowsing] = useState(false);
  // The shape picker: adding a new layer, changing the one with this id, or masking one.
  const [picking, setPicking] = useState<{ change?: string; mask?: string } | null>(null);
  const [layout, setLayout] = useState<LayoutId>(() => layoutOf(settings.load().layout));
  const [choosingLayout, setChoosingLayout] = useState(false);
  const skin = SKINS[layout];
  const [exporting, setExporting] = useState(false);
  const [rawFrame, setFrame] = useState(initial.view.playheadFrame);
  const frame = T.clampFrame(project, rawFrame);
  const [zoom, setZoom] = useState(initial.view.pxPerSecond);
  const [playing, setPlaying] = useState(false);
  // The timeline is being swiped, so the playhead is moving under a finger.
  const [scrubbing, setScrubbing] = useState(false);
  // The picture fills the screen, with only what is needed to play it.
  const [full, setFull] = useState(false);
  const [selectedId, setSelected] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<Asset[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [rawChecked, setChecked] = useState<string[]>([]);
  // The layers waiting for a null to be picked for them.
  const [linking, setLinking] = useState<string[] | null>(null);
  const [status, setStatus] = useState<{ error: string | null; saved: boolean }>({ error: null, saved: true });
  const [saver] = useState(
    // The same status again is not a change, which spares a redraw on every edit.
    () => new Autosaver(projects, initial, (error, saved) => setStatus((was) => (was.error === error && was.saved === saved ? was : { error, saved }))),
  );

  const latest = useRef(project);
  latest.current = { ...project, view: { playheadFrame: frame, pxPerSecond: zoom } };
  const dirty = useRef(false);

  const saveNow = () => {
    if (dirty.current) saver.schedule(latest.current);
    saver.flush();
  };

  // Every edit and view change is saved. Playback is not written until it stops.
  const opened = useRef({ project, frame, zoom });
  useEffect(() => {
    const o = opened.current;
    if (!dirty.current && o.project === project && o.frame === frame && o.zoom === zoom) return;
    dirty.current = true;
    // Nor while a finger is still moving something, the timeline included: it is saved when the
    // finger lifts.
    if (!playing && !draft && !scrubbing) saver.schedule(latest.current);
  }, [project, frame, zoom, playing, !!draft, scrubbing]);

  const close = () => {
    setPlaying(false);
    saveNow();
    onClose();
  };
  const backRef = useRef(close);
  backRef.current = () => {
    if (full) setFull(false);
    else if (graph) setGraph(false);
    else if (panel) closePanel();
    else if (selectedId) setSelected(null);
    else if (rawChecked.length) setChecked([]);
    else close();
  };

  useEffect(() => {
    const state = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        setPlaying(false);
        saveNow();
      }
    });
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      backRef.current();
      return true;
    });
    return () => {
      state.remove();
      back.remove();
      saveNow();
    };
  }, []);

  const historyRef = useRef(history);
  historyRef.current = history;
  // A finger reports faster than the screen is redrawn, so only its latest position is worked
  // out, once for each redraw.
  const pending = useRef<((p: Project) => Project) | null>(null);
  const waiting = useRef(0);
  const show = () => {
    if (waiting.current) cancelAnimationFrame(waiting.current);
    waiting.current = 0;
    const op = pending.current;
    pending.current = null;
    if (!op) return;
    // Always built on the committed state, so a drag never compounds.
    draftRef.current = op(historyRef.current.present);
    setDraft(draftRef.current);
  };
  useEffect(() => () => cancelAnimationFrame(waiting.current), []);
  const live = (op: (p: Project) => Project) => {
    setPlaying(false);
    pending.current = op;
    if (!waiting.current) waiting.current = requestAnimationFrame(show);
  };
  const done = () => {
    show();
    const next = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (next) setHistory((h) => commit(h, next));
  };

  const apply = (op: (p: Project) => Project) => {
    setPlaying(false);
    setHistory((h) => commit(h, op(h.present)));
  };

  const placed = T.placedClips(project);

  const seek = (next: number) => {
    setPlaying(false);
    setFrame(T.clampFrame(project, next));
  };

  const togglePlay = () => {
    if (!playing && frame >= T.totalFrames(project)) setFrame(0);
    setPlaying(!playing);
  };

  const selected = placed.find((c) => c.id === selectedId);
  // Undo and delete can take away a layer that was checked.
  const checked = rawChecked.filter((id) => placed.some((c) => c.id === id));
  const length = T.totalFrames(project);

  function closePanel() {
    done();
    setMoving(false);
    setPanel(null);
    setGraph(false);
  }

  // Tapping a clip brings the playhead onto it, so what you see is what you are editing.
  const select = (id: string | null) => {
    if (panel) closePanel();
    setAdding(false);
    setChecked([]);
    setSelected(id);
    setOpenEffect(null);
    setFocus(null);
    const clip = placed.find((c) => c.id === id);
    if (clip && (frame < clip.startFrame || frame >= clip.startFrame + clip.durationFrames)) seek(clip.startFrame);
  };

  // Holding a layer checks it. Checking is its own mode, so any tools are put away.
  const toggleCheck = (id: string) => {
    if (panel) closePanel();
    setAdding(false);
    setSelected(null);
    setChecked(checked.includes(id) ? checked.filter((o) => o !== id) : [...checked, id]);
  };

  const makeGroup = () => {
    const made = groupClips(historyRef.current.present, checked);
    if (!made.id) return;
    apply(() => made.project);
    setChecked([]);
    setSelected(made.id);
  };

  const newNull = () => {
    const made = addNull(historyRef.current.present);
    apply(() => made.project);
    setSelected(made.id);
  };

  const follow = (nullId: string | null) => {
    const ids = linking!;
    apply((p) => linkTo(p, ids, nullId));
    setLinking(null);
    setChecked([]);
  };
  const followNew = () => {
    const ids = linking!;
    const made = addNull(historyRef.current.present);
    apply(() => linkTo(made.project, ids, made.id));
    setLinking(null);
    setChecked([]);
  };

  const extract = async (id: string) => {
    const clip = historyRef.current.present.clips.find((c) => c.id === id)!;
    try {
      if (!(await hasSound(mediaUri(project.assets[clip.assetId]!.file)))) return Alert.alert('No sound', 'This video has no sound to extract.');
    } catch (e) {
      return Alert.alert('Could not read the sound', String(e));
    }
    const made = T.extractAudio(historyRef.current.present, id);
    if (!made.id) return;
    apply(() => made.project);
    setSelected(made.id);
  };

  const openTool = (tool: Tool) => {
    setPlaying(false);
    setGraph(false);
    if (tool === 'transform') setMode('Move');
    if (tool === 'opacity') setMode('Opacity');
    // The keyframe button must not act on a setting from another tool.
    if (tool === 'mask') setFocus(null);
    setPanel(tool === 'opacity' ? 'transform' : tool);
    if (tool === 'color' || tool === 'frame') {
      const existing = selected?.effects.find((e) => ONLY[tool]!.includes(e.type));
      setOpenEffect(existing?.id ?? null);
    }
  };

  // A new shape starts at the playhead, like an overlay.
  const pickShape = (shape: string) => {
    if (picking?.change) {
      const id = picking.change;
      apply((p) => setShape(p, id, { shape }));
    } else if (picking?.mask) {
      // The mask's own settings open next, where it can be switched to exclude or moved.
      const made = T.addMaskShape(historyRef.current.present, picking.mask, shape);
      if (made.id) {
        apply(() => made.project);
        setSelected(made.id);
        setOpenEffect(null);
        setFocus(null);
      }
    } else {
      if (panel) closePanel();
      const made = T.addShape(historyRef.current.present, shape, frame);
      apply(() => made.project);
      setSelected(made.id);
      setOpenEffect(null);
      setFocus(null);
    }
    setPicking(null);
  };

  // Adds an effect and opens it, ready to adjust.
  const addAndOpen = (type: string) => {
    if (!selected) return;
    const next = addEffect(historyRef.current.present, selected.id, type);
    const added = next.clips.find((c) => c.id === selected.id)!.effects.slice(-1)[0]!;
    apply(() => next);
    setOpenEffect(added.id);
    const first = effectDef(type)!.params.find((q) => !q.choices);
    setFocus(first ? { effectId: added.id, key: first.key } : null);
  };

  // Panels edit the selected clip at the playhead.
  const panelProps: PanelProps | null = selected
    ? {
        clip: selected,
        at: selected.inFrame + Math.max(0, Math.min(frame - selected.startFrame, selected.durationFrames - 1)),
        onApply: apply,
        onLive: live,
        onDone: done,
      }
    : null;

  // What the keyframe and graph buttons act on.
  // A shape's color tool picks what it is filled with, which is not an effect.
  const fillPanel = panel === 'color' && !!selected?.shape;
  const effectPanel = !fillPanel && (panel === 'effects' || panel === 'color' || panel === 'frame' || panel === 'mask');
  const focused = effectPanel && focus ? selected?.effects.find((e) => e.id === focus.effectId) : undefined;
  const targets: Target[] =
    panel === 'transform' && selected ? modeProps(mode, selected).map((prop) => ({ prop })) : focused ? [focus!] : [];
  // With a setting being edited, the timeline and the arrows show only its own keyframes.
  const keyTargets = targets.length ? targets : undefined;
  const targetName =
    panel === 'transform' ? mode : focused ? (effectDef(focused.type)?.params.find((q) => q.key === focus!.key)?.label ?? focus!.key) : '';
  const animated = !!panelProps && targets.some((t) => animatedOf(panelProps.clip, t).keys.length > 0);
  const onKey = !!panelProps && targets.some((t) => !!keyAt(animatedOf(panelProps.clip, t), panelProps.at));

  // The graph gets the room of all but one row of the timeline.
  const graphOpen = graph && targets.length > 0;

  // A keyframe goes where the playhead is, so it has to be on the clip.
  const onClip = !!selected && frame >= selected.startFrame && frame <= selected.startFrame + selected.durationFrames;
  const toggleKeys = () => {
    if (!panelProps) return;
    if (!onClip) return Alert.alert('Playhead is off this layer', 'Drag the timeline so the white line is over the clip.');
    const { clip, at } = panelProps;
    if (!targets.length) return Alert.alert('Choose a setting first', 'Open an effect and tap the setting you want to animate.');
    // All of the targets change together, even if only some have a keyframe here.
    const which = onKey ? targets.filter((t) => !!keyAt(animatedOf(clip, t), at)) : targets;
    apply((p) => toggleKeyframe(p, clip.id, which, at));
  };

  const keys = selected
    ? keyframeFrames(selected, keyTargets)
        .map((f) => selected.startFrame + f - selected.inFrame)
        .filter((f) => f >= selected.startFrame && f <= selected.startFrame + selected.durationFrames)
    : [];
  const previousKey = [...keys].reverse().find((f) => f < frame);
  const nextKey = keys.find((f) => f > frame);
  const insideSelected = !!selected && frame > selected.startFrame && frame < selected.startFrame + selected.durationFrames;
  const selectedIndex = selected ? placed.indexOf(selected) : -1;

  // Overlays start at the playhead, shrunk so what is underneath still shows.
  const addFromDevice = async (overlay = false) => {
    setPlaying(false);
    setBusy(true);
    try {
      const { assets, failures } = await importMedia();
      apply((p) => (overlay ? T.addAssets(p, assets, frame, 50) : T.addAssets(p, assets)));
      if (failures.length) Alert.alert('Some files were not imported', failures.join('\n'));
    } catch (e) {
      Alert.alert('Import failed', String(e));
    }
    setBusy(false);
  };

  // Shown over the timeline when no clip is selected.
  const addButton = () => {
    const item = (icon: IconName, label: string, onPress: () => void) => (
      <Pressable
        style={s.addItem}
        onPress={() => {
          setAdding(false);
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={label}>
        <Icon name={icon} size={20} />
        <Text style={{ color: color.text, fontSize: 13 }}>{label}</Text>
      </Pressable>
    );
    return (
      <View style={s.add} pointerEvents="box-none">
        {adding && !busy && (
          <>
            {item('media', 'Add clip', () => addFromDevice())}
            {item('layers', 'Overlay', () => addFromDevice(true))}
            {item('shapes', 'Shape', () => setPicking({}))}
            {item('null', 'Null', newNull)}
            {item('library', 'Library', openLibrary)}
          </>
        )}
        <Pressable style={s.fab} disabled={busy} onPress={() => setAdding(!adding)} accessibilityRole="button" accessibilityLabel="Add to timeline">
          {busy ? <ActivityIndicator color={color.text} /> : <Icon name={adding ? 'close' : 'plus'} size={28} />}
        </Pressable>
      </View>
    );
  };

  const openLibrary = () => {
    try {
      setLibraryAssets(library.list());
    } catch (e) {
      Alert.alert('Library problem', String(e));
    }
  };

  const side = (icon: IconName, label: string, onPress: () => void, disabled = false, tint = color.text) => (
    <Pressable
      style={[s.side, disabled && { opacity: 0.3 }]}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Icon name={icon} tint={tint} />
    </Pressable>
  );
  const arrange = (icon: IconName, label: string, onPress: () => void, disabled = false, tint = color.text) => (
    <Pressable
      style={[s.arrange, disabled && { opacity: 0.3 }]}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Icon name={icon} tint={tint} size={28} />
      <Text style={{ color: color.text, fontSize: 12 }}>{label}</Text>
    </Pressable>
  );

  const checkedBar = () => {
    const act = (icon: IconName, label: string, onPress: () => void, disabled = false, tint = color.text) => (
      <Pressable style={[s.act, disabled && { opacity: 0.3 }]} disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
        <Icon name={icon} tint={tint} />
        <Text style={{ color: color.text, fontSize: 11 }}>{label}</Text>
      </Pressable>
    );
    return (
      <View style={s.bar}>
        {act('close', 'Cancel', () => setChecked([]))}
        <Text style={s.count}>{checked.length} checked</Text>
        {act('group', 'Group', makeGroup, checked.length < 2)}
        {act('link', 'Link to null', () => setLinking(checked))}
        {act(
          'trash',
          'Delete',
          () => {
            apply((p) => checked.reduce(T.deleteClip, p));
            setChecked([]);
          },
          false,
          color.danger,
        )}
      </View>
    );
  };

  const chooseLayout = (next: LayoutId) => {
    setLayout(next);
    setChoosingLayout(false);
    setAdding(false);
    try {
      settings.save({ ...settings.load(), layout: next });
    } catch (e) {
      Alert.alert('Could not save the layout', String(e));
    }
  };

  const removeSelected = (id: string) => {
    if (panel) closePanel();
    apply((p) => T.deleteClip(p, id));
    setSelected(null);
  };

  // The bottom row of the other layouts: what the tool box of Rinse offers, as one line.
  const stripItems = (): StripItem[] => {
    const adds: StripItem[] = [
      { icon: 'media', label: 'Add clip', onPress: () => addFromDevice(), disabled: busy },
      { icon: 'layers', label: 'Overlay', onPress: () => addFromDevice(true), disabled: busy },
      { icon: 'shapes', label: 'Shape', onPress: () => setPicking({}) },
      { icon: 'null', label: 'Null', onPress: newNull },
      { icon: 'library', label: 'Library', onPress: openLibrary },
    ];
    if (!selected) return adds;
    const id = selected.id;
    const kind = selected.kind;
    const video = project.assets[selected.assetId]?.kind === 'video';
    const tool = (t: Tool, icon: IconName, label: string): StripItem => ({ icon, label, onPress: () => openTool(t) });
    return [
      { icon: 'close', label: 'Close clip tools', onPress: () => setSelected(null) },
      { icon: 'cutBoth', label: 'Split', onPress: () => apply((p) => T.splitClip(p, id, frame)), disabled: !insideSelected || kind === 'null' || kind === 'group' },
      ...(kind ? [] : [tool('effects', 'effects', 'Effects')]),
      ...(kind === 'audio' ? [] : [tool('transform', 'transform', 'Move & Transform')]),
      ...(kind ? [] : [tool('mask', 'mask', 'Mask'), tool('color', 'color', 'Color & Fill'), tool('frame', 'frame', 'Border & Shadow')]),
      ...(kind === 'audio' ? [] : [tool('opacity', 'opacity', 'Opacity')]),
      ...(kind ? [] : [tool('presets', 'star', 'Presets')]),
      { icon: 'cutStart', label: 'Trim start', onPress: () => apply((p) => T.trimStart(p, id, frame - selected.startFrame)), disabled: !insideSelected || kind === 'group' },
      { icon: 'cutEnd', label: 'Trim end', onPress: () => apply((p) => T.trimEnd(p, id, frame - (selected.startFrame + selected.durationFrames))), disabled: !insideSelected || kind === 'group' },
      ...(video ? [{ icon: selected.muted ? 'muted' : 'sound', label: selected.muted ? 'Unmute' : 'Mute', onPress: () => apply((p) => toggleMute(p, id)) } as StripItem] : []),
      ...(!kind && video ? [{ icon: 'sound', label: 'Extract audio', onPress: () => extract(id) } as StripItem] : []),
      ...(kind === 'audio' ? [] : [{ icon: 'link', label: 'Link to null', onPress: () => setLinking([id]) } as StripItem]),
      ...(kind === 'group'
        ? [
            {
              icon: 'ungroup',
              label: 'Ungroup',
              onPress: () => {
                apply((p) => ungroup(p, id));
                setSelected(null);
              },
            } as StripItem,
          ]
        : []),
      { icon: 'copy', label: 'Duplicate', onPress: () => apply((p) => T.duplicateClip(p, id)) },
      { icon: 'layers', label: 'Forward', onPress: () => apply((p) => T.moveClip(p, id, selectedIndex + 1)), disabled: selectedIndex >= placed.length - 1 },
      { icon: 'arrange', label: 'Backward', onPress: () => apply((p) => T.moveClip(p, id, selectedIndex - 1)), disabled: selectedIndex <= 0 },
      { icon: 'right', label: 'To playhead', onPress: () => apply((p) => T.setStart(p, id, frame)) },
      { icon: 'trash', label: 'Delete', onPress: () => removeSelected(id), danger: true },
      ...adds,
    ];
  };

  const toolBox = () => {
    if (!selected || !panelProps) {
      return (
        <View style={s.empty}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {busy ? <ActivityIndicator color={color.accent} style={{ width: 90 }} /> : arrange('media', 'Add clip', () => addFromDevice())}
            {arrange('shapes', 'Shape', () => setPicking({}))}
            {arrange('library', 'Library', openLibrary)}
          </View>
        </View>
      );
    }
    const id = selected.id;
    if (!panel) {
      return (
        <ClipMenu
          kind={selected.kind}
          onLink={() => setLinking([id])}
          onUngroup={() => {
            apply((p) => ungroup(p, id));
            setSelected(null);
          }}
          canCut={insideSelected}
          hasSound={project.assets[selected.assetId]?.kind === 'video'}
          canExtract={!selected.kind && project.assets[selected.assetId]?.kind === 'video'}
          onExtract={() => extract(id)}
          muted={!!selected.muted}
          onClose={() => setSelected(null)}
          onTrimStart={() => apply((p) => T.trimStart(p, id, frame - selected.startFrame))}
          onSplit={() => apply((p) => T.splitClip(p, id, frame))}
          onTrimEnd={() => apply((p) => T.trimEnd(p, id, frame - (selected.startFrame + selected.durationFrames)))}
          onMute={() => apply((p) => toggleMute(p, id))}
          onTool={openTool}
        />
      );
    }
    const keyframed = panel === 'transform' || effectPanel;
    // Redrawing every control thirty times a second is most of what made playing stutter. The
    // graph stays live, as its dot follows the playhead.
    const still = (playing || scrubbing) && !graphOpen;
    const tools = (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={s.column}>
          {side('back', 'Back to clip tools', closePanel)}
          {keyframed && side('keyAdd', onKey ? 'Remove keyframe' : 'Add keyframe', toggleKeys, false, onKey ? color.cyan : color.text)}
          {keyframed && side('graph', 'Graph', () => (targets.length ? setGraph(!graph) : toggleKeys()), false, graph ? color.accent : animated ? color.cyan : color.text)}
          {keyframed && side('left', 'Previous keyframe', () => seek(previousKey!), previousKey === undefined)}
          {keyframed && side('right', 'Next keyframe', () => seek(nextKey!), nextKey === undefined)}
          {panel === 'transform' && side('reset', 'Reset transform', () => apply((p) => resetTransform(p, id)))}
        </View>
        <View style={{ flex: 1 }}>
          {graph && targets.length ? (
            <CurveEditor key={`${id} ${targetName}`} {...panelProps} targets={targets} title={targetName} />
          ) : panel === 'transform' ? (
            <TransformPanel key={id} {...panelProps} mode={mode} onMode={setMode} onMoving={setMoving} />
          ) : fillPanel ? (
            <FillPanel key={id} {...panelProps} onChangeShape={() => setPicking({ change: id })} />
          ) : panel === 'mask' ? (
            <MaskPanel
              key={id}
              {...panelProps}
              project={project}
              onFocus={setFocus}
              onPickShape={() => setPicking({ mask: id })}
              onChangeShape={() => setPicking({ change: id })}
              onMove={() => openTool('transform')}
            />
          ) : effectPanel ? (
            <EffectsPanel
              key={`${id} ${panel}`}
              {...panelProps}
              only={ONLY[panel]}
              openId={openEffect}
              onOpen={setOpenEffect}
              focus={focus}
              onFocus={setFocus}
              onBrowse={() => setBrowsing(true)}
              onAdd={addAndOpen}
            />
          ) : panel === 'presets' ? (
            <PresetsPanel key={id} {...panelProps} />
          ) : (
            <ScrollView contentContainerStyle={s.arrangeAll}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {arrange('copy', 'Duplicate', () => apply((p) => T.duplicateClip(p, id)))}
                {arrange('layers', 'Forward', () => apply((p) => T.moveClip(p, id, selectedIndex + 1)), selectedIndex >= placed.length - 1)}
                {arrange('arrange', 'Backward', () => apply((p) => T.moveClip(p, id, selectedIndex - 1)), selectedIndex <= 0)}
                {arrange('right', 'To playhead', () => apply((p) => T.setStart(p, id, frame)))}
                {selected.kind !== 'audio' && arrange('link', 'Link to null', () => setLinking([id]))}
                {arrange('trash', 'Delete', () => removeSelected(id), false, color.danger)}
                {busy ? <ActivityIndicator color={color.accent} style={{ width: 90 }} /> : arrange('media', 'Add clip', () => addFromDevice())}
                {!busy && arrange('layers', 'Overlay', () => addFromDevice(true))}
                {arrange('shapes', 'Shape', () => setPicking({}))}
                {arrange('library', 'Library', openLibrary)}
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    );
    return (
      <>
        <Held held={still}>{tools}</Held>
        {/* What it shows is from before the playhead moved, so the first touch only stops it. */}
        {still && (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPressIn={() => {
              setPlaying(false);
              setScrubbing(false);
            }}
            accessibilityLabel="Stop playing"
          />
        )}
      </>
    );
  };

  const timeText = `${T.formatTime(frame, project.fps)} / ${T.formatTime(length, project.fps)}`;
  const step = (icon: IconName, label: string, onPress: () => void, disabled = false, tint = skin.text) => (
    <IconButton small icon={icon} label={label} disabled={disabled} onPress={onPress} tint={tint} />
  );
  const undoRedo = (
    <>
      {step('undo', 'Undo', () => { setPlaying(false); setHistory(undo); }, !history.past.length)}
      {step('redo', 'Redo', () => { setPlaying(false); setHistory(redo); }, !history.future.length)}
    </>
  );
  const frames = (
    <>
      {step('stepBack', 'Previous frame', () => seek(frame - 1))}
      {step(playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', togglePlay, !length, layout === 'rinse' ? color.cyan : skin.text)}
      {step('stepForward', 'Next frame', () => seek(frame + 1))}
    </>
  );
  const zooms = (
    <>
      {step('minus', 'Zoom out', () => setZoom(Math.max(MIN_ZOOM, zoom / 1.5)), zoom <= MIN_ZOOM)}
      {step('plus', 'Zoom in', () => setZoom(Math.min(MAX_ZOOM, zoom * 1.5)), zoom >= MAX_ZOOM)}
    </>
  );

  const controls = () => {
    // CapCut keeps the time on the left and undo on the right, with no bar behind them.
    if (layout === 'capcut') {
      return (
        <View style={s.capcutRow}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[s.capcutTime, { color: skin.dim }]}>
            {timeText}
          </Text>
          {frames}
          {undoRedo}
          {zooms}
        </View>
      );
    }
    if (layout === 'node') {
      return (
        <View style={{ gap: 2 }}>
          <ScrubBar frame={frame} total={length} time={timeText} tint={skin.dim} onSeek={seek} />
          <View style={s.nodeRow}>
            {undoRedo}
            {frames}
            {zooms}
          </View>
        </View>
      );
    }
    return (
      <View style={[s.transport, layout === 'blurrr' && s.lightBar]}>
        {undoRedo}
        {/* The time on two lines, inside the bar, so that it needs no row of its own. */}
        <Text style={[s.time, { color: skin.dim }]}>
          {T.formatTime(frame, project.fps)}
          {'\n'}
          {T.formatTime(length, project.fps)}
        </Text>
        {frames}
        {zooms}
      </View>
    );
  };

  const graphHeight = GRAPH_HEIGHT - compactHeight(zoom);
  const boxStyle = [s.box, !!skin.panel && { backgroundColor: skin.panel }, graphOpen && { height: graphHeight }];

  const timeline = (
    <Timeline
      skin={skin.timeline}
      gap={layout === 'rinse' ? undefined : 0}
      project={project}
      frame={frame}
      pxPerSecond={zoom}
      selectedId={selectedId}
      checked={checked}
      onCheck={toggleCheck}
      compact={graphOpen}
      keyTargets={keyTargets}
      onMoveKey={(id, from, to) => {
        apply((p) => moveKeyframes(p, id, keyTargets, from, to));
        const clip = placed.find((c) => c.id === id)!;
        seek(clip.startFrame + to - clip.inFrame);
      }}
      onSelect={select}
      onScrub={setFrame}
      onScrubStart={() => {
        setPlaying(false);
        setScrubbing(true);
      }}
      onScrubEnd={() => setScrubbing(false)}
      onTrim={(id, edge, delta) => apply((p) => (edge === 'start' ? T.trimStart : T.trimEnd)(p, id, delta))}
      onArrange={(id, start, layer) => {
        if (panel) closePanel();
        if (!checked.length) setSelected(id);
        apply((p) => T.moveClip(T.setStart(p, id, start), id, layer));
      }}
    />
  );

  const lower = () => {
    if (layout === 'rinse') {
      return (
        <>
          {timeline}
          {checked.length ? checkedBar() : selected || !placed.length ? <View style={boxStyle}>{toolBox()}</View> : addButton()}
        </>
      );
    }
    // The other layouts show a single row of tools until one of them is opened.
    const open = !!selected && !!panel;
    const tools = open ? <View style={boxStyle}>{toolBox()}</View> : <ToolStrip layout={layout} items={stripItems()} />;
    return (
      <>
        {layout === 'node' && tools}
        {layout === 'capcut' ? (
          <View style={{ flex: 1 }}>
            {timeline}
            {!open && !checked.length && (
              <Pressable style={s.capcutAdd} disabled={busy} onPress={() => addFromDevice()} accessibilityRole="button" accessibilityLabel="Add to timeline">
                {busy ? <ActivityIndicator color="#000" /> : <Icon name="plus" size={24} tint="#000000" />}
              </Pressable>
            )}
          </View>
        ) : (
          timeline
        )}
        {layout !== 'node' && tools}
        {checked.length > 0 && checkedBar()}
      </>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: skin.background }}>
      {/* Left as it is while the playhead moves: nothing in it follows the playhead. */}
      {!full && (
        <Held held={playing || scrubbing}>
          <Header
            slim
            title={project.name}
            onBack={close}
            tint={skin.text}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Pressable onPress={() => setRenaming(true)} style={{ padding: 4 }} accessibilityRole="button" accessibilityLabel="Rename project">
                  {/* Two short lines, which leaves the project's name room to be read. */}
                  <Text style={{ color: status.error ? color.danger : skin.dim, fontSize: 11, textAlign: 'right' }}>
                    {status.error ? 'Not saved!' : status.saved ? 'Saved' : 'Saving…'}
                    {'\n'}Rename
                  </Text>
                </Pressable>
                <IconButton icon="layout" label="Change layout" onPress={() => { setPlaying(false); setChoosingLayout(true); }} tint={skin.text} />
                <Pressable
                  style={[s.export, { backgroundColor: skin.exportFill }, layout === 'rinse' && glow, !length && { opacity: 0.3 }]}
                  disabled={!length}
                  onPress={() => {
                    setPlaying(false);
                    saveNow();
                    setExporting(true);
                  }}
                  accessibilityRole="button">
                  <Text style={{ color: skin.exportText, fontWeight: '700' }}>Export</Text>
                </Pressable>
              </View>
            }
          />
        </Held>
      )}
      {!full && !!status.error && <Text style={s.error}>{status.error}</Text>}

      <View style={{ flex: 1 }}>
        {/* Unmounted during export, which frees the phone's video decoder for it. */}
        {!exporting && <Preview project={project} frame={frame} playing={playing} selectedId={full ? null : selectedId} moving={moving} onFrame={setFrame} onEnd={() => setPlaying(false)} />}
        <Pressable style={s.expand} onPress={() => setFull(!full)} accessibilityRole="button" accessibilityLabel={full ? 'Leave full screen' : 'Full screen'}>
          <Icon name={full ? 'shrink' : 'expand'} size={18} tint="#FFFFFF" />
        </Pressable>
      </View>

      {full ? (
        <View style={s.fullBar}>
          <ScrubBar frame={frame} total={length} time={timeText} tint={skin.dim} onSeek={seek} />
          <View style={s.fullRow}>{frames}</View>
        </View>
      ) : (
        controls()
      )}

      {/* One height whether or not the tool box shows, so the picture above never changes size. */}
      {!full && <View style={[s.lower, graphOpen && { height: GRAPH_HEIGHT }]}>{lower()}</View>}

      {choosingLayout && <LayoutPicker value={layout} onPick={chooseLayout} onClose={() => setChoosingLayout(false)} />}

      {browsing && selected && (
        <EffectBrowser
          onClose={() => setBrowsing(false)}
          onPick={(type) => {
            addAndOpen(type);
            setBrowsing(false);
          }}
        />
      )}

      {picking && <ShapePicker title={picking.change ? 'Change shape' : 'Add a shape'} onClose={() => setPicking(null)} onPick={pickShape} />}

      {exporting && <ExportSheet project={project} onClose={() => setExporting(false)} />}

      {renaming && (
        <RenameSheet
          initial={project.name}
          onClose={() => setRenaming(false)}
          onSubmit={(name) => {
            apply((p) => ({ ...p, name: cleanName(name) }));
            setRenaming(false);
          }}
        />
      )}

      <Sheet visible={!!linking} onClose={() => setLinking(null)}>
        <Text style={kit.sheetTitle}>Follow which null?</Text>
        <Text style={{ color: color.dim }}>A layer moves, turns, scales and fades with the null it follows.</Text>
        <ScrollView contentContainerStyle={{ gap: 8 }}>
          <Button title="None" onPress={() => follow(null)} />
          {placed
            .filter((c) => c.kind === 'null')
            .map((c) => {
              const above = placed.find((o) => o.id === c.parentId)?.name;
              return (
                <Button
                  key={c.id}
                  title={above ? `${c.name} (follows ${above})` : c.name!}
                  disabled={!linking?.some((id) => canLink(project.clips, id, c.id))}
                  onPress={() => follow(c.id)}
                />
              );
            })}
          <Button primary title="+ New null" onPress={followNew} />
        </ScrollView>
      </Sheet>

      <Sheet visible={!!libraryAssets} onClose={() => setLibraryAssets(null)}>
        <Text style={kit.sheetTitle}>Add from library</Text>
        <ScrollView contentContainerStyle={{ gap: 8 }}>
          {libraryAssets?.length === 0 && <Text style={{ color: color.dim }}>The library is empty. Use Add clip first.</Text>}
          {libraryAssets?.map((a) => (
            <AssetRow
              key={a.id}
              asset={a}
              onPress={() => {
                apply((p) => T.addAssets(p, [a]));
                setLibraryAssets(null);
              }}
            />
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}

const BOX_HEIGHT = 198;
/** While the graph is open the tools take more of the screen, as a curve needs room. */
const GRAPH_HEIGHT = 376;

const s = StyleSheet.create({
  transport: { ...glass, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, marginHorizontal: 6, borderRadius: radius.pill },
  time: { color: color.dim, textAlign: 'center', fontSize: 10, lineHeight: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  error: { color: color.danger, paddingHorizontal: 16, fontSize: 12 },
  lower: { height: TIMELINE_HEIGHT + BOX_HEIGHT },
  expand: { position: 'absolute', right: 8, bottom: 8, width: 34, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  fullBar: { gap: 4, paddingBottom: 8 },
  fullRow: { flexDirection: 'row', justifyContent: 'center', gap: 28 },
  box: { ...glass, height: BOX_HEIGHT, marginHorizontal: 4, borderRadius: radius.m, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, overflow: 'hidden' },
  add: { position: 'absolute', right: 14, bottom: 12, alignItems: 'flex-end', gap: 6 },
  // These float over the timeline, so they are solid enough to read.
  addItem: { ...glass, backgroundColor: 'rgba(32,27,52,0.95)', flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 140, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill },
  fab: { width: 54, height: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: color.accent, ...glow },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 8 },
  column: { width: 48, borderRightWidth: 1, borderRightColor: color.line, alignItems: 'center', justifyContent: 'space-evenly' },
  side: { width: 44, height: 30, alignItems: 'center', justifyContent: 'center' },
  arrange: { ...glass, width: 96, height: 76, gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: radius.m },
  arrangeAll: { flexGrow: 1, justifyContent: 'center', padding: 8 },
  bar: { ...glass, backgroundColor: 'rgba(32,27,52,0.95)', position: 'absolute', left: 8, right: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6, borderRadius: radius.l },
  count: { flex: 1, color: color.text, fontWeight: '700', textAlign: 'center' },
  act: { minWidth: 58, height: 50, gap: 2, alignItems: 'center', justifyContent: 'center', borderRadius: radius.s, paddingHorizontal: 4 },
  export: { backgroundColor: color.accent, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  lightBar: { backgroundColor: '#FFFFFF', borderColor: '#E1E1E8', borderTopColor: '#E1E1E8' },
  capcutRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 2 },
  capcutTime: { flex: 1, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  nodeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8 },
  // CapCut's white add button, over the right end of the tracks.
  capcutAdd: { position: 'absolute', right: 10, top: 30, width: 38, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
});
