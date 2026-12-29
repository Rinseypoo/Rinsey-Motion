import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { EXPORT_SIZES, QUALITIES, exportFrameCount, exportSize, videoBitrate } from '../core/exportPlan';
import { FPS_OPTIONS } from '../core/canvas';
import { Project } from '../core/model';
import { canExport, exportVideo } from '../platform/exporter';
import { Button, Chips } from '../ui/kit';
import { Backdrop } from '../ui/glass';
import { color, radius } from '../ui/theme';

type State =
  | { name: 'choose' }
  | { name: 'working'; done: number; total: number; stopping: boolean }
  | { name: 'saved'; where: string }
  | { name: 'failed'; why: string };

export function ExportSheet({ project, onClose }: { project: Project; onClose: () => void }) {
  const [short, setShort] = useState<number>(1080);
  const [fps, setFps] = useState<number>(project.fps);
  const [quality, setQuality] = useState<number>(QUALITIES[1].bitsPerPixel);
  const [state, setState] = useState<State>({ name: 'choose' });
  const stop = useRef(false);

  const size = exportSize(project, short);
  const seconds = exportFrameCount(project, fps) / fps;
  const megabytes = (videoBitrate(size.width, size.height, fps, quality) * seconds) / 8 / 1_000_000;

  const run = async () => {
    stop.current = false;
    setState({ name: 'working', done: 0, total: exportFrameCount(project, fps), stopping: false });
    try {
      const where = await exportVideo(
        project,
        { short, fps, bitsPerPixel: quality },
        (done, total) => setState({ name: 'working', done, total, stopping: stop.current }),
        () => stop.current,
      );
      setState(where ? { name: 'saved', where } : { name: 'choose' });
    } catch (e) {
      setState({ name: 'failed', why: e instanceof Error ? e.message : String(e) });
    }
  };

  const cancel = () => {
    stop.current = true;
    setState((s) => (s.name === 'working' ? { ...s, stopping: true } : s));
  };
  // Back cancels a running export rather than hiding it.
  const back = () => (state.name === 'working' ? cancel() : onClose());

  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <View style={s.root}>
        <Backdrop />
        <Text style={s.title}>Export video</Text>
        {state.name === 'choose' && (
          <>
            <Text style={s.label}>Resolution</Text>
            <Chips<number> options={EXPORT_SIZES.map((o) => ({ value: o.short, label: o.label }))} value={short} onChange={setShort} />
            <Text style={s.label}>Frames per second</Text>
            <Chips<number> options={FPS_OPTIONS.map((f) => ({ value: f, label: `${f}` }))} value={fps} onChange={setFps} />
            <Text style={s.label}>Quality</Text>
            <Chips<number> options={QUALITIES.map((q) => ({ value: q.bitsPerPixel, label: q.label }))} value={quality} onChange={setQuality} />
            <Text style={s.label}>
              {size.width}×{size.height} · {seconds.toFixed(1)} s · about {Math.max(1, Math.round(megabytes))} MB
            </Text>
            {!canExport && <Text style={s.error}>Export is only built for Android so far.</Text>}
            <Button primary title="Export" disabled={!canExport || seconds === 0} onPress={run} />
            <Button title="Close" onPress={onClose} />
          </>
        )}
        {state.name === 'working' && (
          <>
            <Text style={s.big}>{Math.floor((state.done / Math.max(1, state.total)) * 100)}%</Text>
            <View style={s.rail}>
              <View style={[s.fill, { width: `${(state.done / Math.max(1, state.total)) * 100}%` }]} />
            </View>
            <Text style={s.label}>
              {state.stopping ? 'Stopping…' : state.done === 0 ? 'Preparing sound…' : `Frame ${state.done} of ${state.total}`}
            </Text>
            <Text style={s.label}>Keep the app open until this finishes.</Text>
            <Button title="Cancel export" disabled={state.stopping} onPress={cancel} />
          </>
        )}
        {state.name === 'saved' && (
          <>
            <Text style={s.big}>Saved</Text>
            <Text style={s.label}>Saved to {state.where}</Text>
            <Button primary title="Done" onPress={onClose} />
          </>
        )}
        {state.name === 'failed' && (
          <>
            <Text style={s.error}>Export failed: {state.why}</Text>
            <Button primary title="Back" onPress={() => setState({ name: 'choose' })} />
          </>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg, padding: 20, gap: 12, justifyContent: 'center' },
  title: { color: color.text, fontSize: 24, fontWeight: '800' },
  label: { color: color.dim },
  big: { color: color.text, fontSize: 48, fontWeight: '800', textAlign: 'center' },
  rail: { height: 8, borderRadius: radius.s, backgroundColor: color.raised, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: color.accent },
  error: { color: color.danger },
});
