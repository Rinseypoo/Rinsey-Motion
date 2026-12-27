import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Autosaver } from '../core/autosave';
import { commit, redo, startHistory, undo } from '../core/history';
import { Asset, Project, cleanName } from '../core/model';
import * as T from '../core/timeline';
import { importMedia } from '../platform/importMedia';
import { library, projects } from '../platform/services';
import { AssetRow } from '../screens/LibraryScreens';
import { Header, IconButton, RenameSheet, Sheet, s as kit } from '../ui/kit';
import { color } from '../ui/theme';
import { Preview } from './Preview';
import { Timeline } from './Timeline';

const MIN_ZOOM = 8;
const MAX_ZOOM = 240;

export function EditorScreen({ initial, onClose }: { initial: Project; onClose: () => void }) {
  const [history, setHistory] = useState(() => startHistory(initial));
  const project = history.present;
  const [rawFrame, setFrame] = useState(initial.view.playheadFrame);
  const frame = T.clampFrame(project, rawFrame);
  const [zoom, setZoom] = useState(initial.view.pxPerSecond);
  const [playing, setPlaying] = useState(false);
  const [selectedId, setSelected] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<Asset[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: string | null; saved: boolean }>({ error: null, saved: true });
  const [saver] = useState(() => new Autosaver(projects, initial, (error, saved) => setStatus({ error, saved })));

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
    if (!playing) saver.schedule(latest.current);
  }, [project, frame, zoom, playing]);

  const close = () => {
    setPlaying(false);
    saveNow();
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const state = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        setPlaying(false);
        saveNow();
      }
    });
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      closeRef.current();
      return true;
    });
    return () => {
      state.remove();
      back.remove();
      saveNow();
    };
  }, []);

  const apply = (op: (p: Project) => Project) => {
    setPlaying(false);
    setHistory((h) => commit(h, op(h.present)));
  };

  const placed = T.placedClips(project);
  const under = T.clipAt(project, frame);
  const target = placed.find((c) => c.id === selectedId) ?? under;
  const index = target ? placed.indexOf(placed.find((c) => c.id === target.id)!) : -1;
  const inside = !!target && frame > target.startFrame && frame < target.startFrame + target.durationFrames;

  const seek = (next: number) => {
    setPlaying(false);
    setFrame(T.clampFrame(project, next));
  };

  const togglePlay = () => {
    if (!playing && frame >= T.totalFrames(project)) setFrame(0);
    setPlaying(!playing);
  };

  const addFromDevice = async () => {
    setPlaying(false);
    setBusy(true);
    try {
      const { assets, failures } = await importMedia();
      apply((p) => T.addAssets(p, assets));
      if (failures.length) Alert.alert('Some files were not imported', failures.join('\n'));
    } catch (e) {
      Alert.alert('Import failed', String(e));
    }
    setBusy(false);
  };

  const openLibrary = () => {
    try {
      setLibraryAssets(library.list());
    } catch (e) {
      Alert.alert('Library problem', String(e));
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header
        title={project.name}
        onBack={close}
        right={
          <Pressable onPress={() => setRenaming(true)} style={{ padding: 8 }} accessibilityRole="button">
            <Text style={{ color: status.error ? color.danger : color.dim, fontSize: 12 }}>
              {status.error ? 'Not saved!' : status.saved ? 'Saved' : 'Saving…'} · Rename
            </Text>
          </Pressable>
        }
      />
      {!!status.error && <Text style={s.error}>{status.error}</Text>}

      <Preview project={project} frame={frame} playing={playing} onFrame={setFrame} onEnd={() => setPlaying(false)} />

      <View style={s.transport}>
        <IconButton icon="undo" label="Undo" disabled={!history.past.length} onPress={() => { setPlaying(false); setHistory(undo); }} />
        <IconButton icon="redo" label="Redo" disabled={!history.future.length} onPress={() => { setPlaying(false); setHistory(redo); }} />
        <IconButton icon="stepBack" label="Previous frame" onPress={() => seek(frame - 1)} />
        <IconButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} disabled={!placed.length} onPress={togglePlay} tint={color.cyan} />
        <IconButton icon="stepForward" label="Next frame" onPress={() => seek(frame + 1)} />
        <IconButton icon="minus" label="Zoom out" disabled={zoom <= MIN_ZOOM} onPress={() => setZoom(Math.max(MIN_ZOOM, zoom / 1.5))} />
        <IconButton icon="plus" label="Zoom in" disabled={zoom >= MAX_ZOOM} onPress={() => setZoom(Math.min(MAX_ZOOM, zoom * 1.5))} />
      </View>
      <Text style={s.time}>
        {T.formatTime(frame, project.fps)} / {T.formatTime(T.totalFrames(project), project.fps)}
      </Text>

      <Timeline
        project={project}
        frame={frame}
        pxPerSecond={zoom}
        selectedId={selectedId}
        onSelect={setSelected}
        onScrub={setFrame}
        onScrubStart={() => setPlaying(false)}
        onTrim={(id, edge, delta) => apply((p) => (edge === 'start' ? T.trimStart : T.trimEnd)(p, id, delta))}
      />

      <ScrollView horizontal style={s.tools} contentContainerStyle={{ gap: 6, paddingHorizontal: 8, alignItems: 'center' }}>
        {busy ? <ActivityIndicator color={color.accent} style={{ width: 56 }} /> : <IconButton caption icon="media" label="Import" onPress={addFromDevice} />}
        <IconButton caption icon="library" label="Library" onPress={openLibrary} />
        <IconButton caption icon="split" label="Split" disabled={!inside} onPress={() => apply((p) => T.splitClip(p, target!.id, frame))} />
        <IconButton
          caption
          icon="trimIn"
          label="Trim start"
          disabled={!inside}
          onPress={() => {
            apply((p) => T.trimStart(p, target!.id, frame - target!.startFrame));
            setFrame(target!.startFrame);
          }}
        />
        <IconButton caption icon="trimOut" label="Trim end" disabled={!inside} onPress={() => apply((p) => T.trimEnd(p, target!.id, frame - (target!.startFrame + target!.durationFrames)))} />
        <IconButton caption icon="copy" label="Duplicate" disabled={!target} onPress={() => apply((p) => T.duplicateClip(p, target!.id))} />
        <IconButton caption icon="left" label="Move left" disabled={index <= 0} onPress={() => apply((p) => T.moveClip(p, target!.id, index - 1))} />
        <IconButton caption icon="right" label="Move right" disabled={index < 0 || index >= placed.length - 1} onPress={() => apply((p) => T.moveClip(p, target!.id, index + 1))} />
        <IconButton
          caption
          icon="trash"
          label="Delete"
          tint={color.danger}
          disabled={!target}
          onPress={() => {
            apply((p) => T.deleteClip(p, target!.id));
            setSelected(null);
          }}
        />
      </ScrollView>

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

      <Sheet visible={!!libraryAssets} onClose={() => setLibraryAssets(null)}>
        <Text style={kit.sheetTitle}>Add from library</Text>
        <ScrollView contentContainerStyle={{ gap: 8 }}>
          {libraryAssets?.length === 0 && <Text style={{ color: color.dim }}>The library is empty. Use Import first.</Text>}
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

const s = StyleSheet.create({
  transport: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 },
  time: { color: color.text, textAlign: 'center', fontVariant: ['tabular-nums'], paddingBottom: 6 },
  tools: { flexGrow: 0, height: 68 },
  error: { color: color.danger, paddingHorizontal: 16, fontSize: 12 },
});
