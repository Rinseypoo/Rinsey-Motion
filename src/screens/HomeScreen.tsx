import React, { useCallback, useEffect, useState } from 'react';
import { Alert, BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { TEMPLATES } from '../core/canvas';
import { Canvas, Project, createProject } from '../core/model';
import { ProjectEntry } from '../core/storage';
import { projects, settings } from '../platform/services';
import { Sheen } from '../ui/glass';
import { Button, Icon, IconName, RenameSheet, Sheet, s as kit } from '../ui/kit';
import { color, glass, glow, radius } from '../ui/theme';
import { CanvasPicker } from './CanvasPicker';
import { ProjectCard, ProjectPicture, projectFacts } from './ProjectCard';

type Tab = 'projects' | 'templates';

interface Props {
  onOpen: (p: Project) => void;
  onAssets: () => void;
  onSettings: () => void;
}

const day = (time: number) => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

export function HomeScreen({ onOpen, onAssets, onSettings }: Props) {
  const [tab, setTab] = useState<Tab>('projects');
  const [byName, setByName] = useState(false);
  const [entries, setEntries] = useState<ProjectEntry[]>(() => projects.list());
  const [menu, setMenu] = useState<ProjectEntry | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [draft, setDraft] = useState<{ name: string; canvas: Canvas } | null>(null);

  const attempt = useCallback((action: () => void) => {
    try {
      action();
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : String(e));
    }
    setEntries(projects.list());
  }, []);

  const startNew = (canvas = settings.load().defaultCanvas) => setDraft({ name: `Edit ${entries.length + 1}`, canvas });

  const create = () =>
    attempt(() => {
      if (!draft) return;
      const stored = projects.save(createProject(draft.name, draft.canvas));
      setDraft(null);
      onOpen(stored);
    });

  const confirmDelete = (entry: ProjectEntry) => {
    setMenu(null);
    Alert.alert('Delete project?', `"${entry.project?.name ?? 'Damaged project'}" cannot be recovered. Imported media stays in the library.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => attempt(() => projects.delete(entry.id)) },
    ]);
  };

  // Back from the templates returns to the projects instead of leaving the app.
  useEffect(() => {
    if (tab === 'projects') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('projects');
      return true;
    });
    return () => sub.remove();
  }, [tab]);

  // The list comes newest first.
  const latest = entries.find((e) => e.project)?.project;
  const name = (e: ProjectEntry) => e.project?.name ?? '';
  // Under a date for each day, or all together in order of name.
  const groups = new Map<string, ProjectEntry[]>();
  for (const e of byName ? [...entries].sort((a, b) => name(a).localeCompare(name(b))) : entries) {
    const heading = byName ? 'A to Z' : e.project ? day(e.project.updatedAt) : 'Cannot be read';
    groups.set(heading, [...(groups.get(heading) ?? []), e]);
  }

  const round = (icon: IconName, label: string, onPress: () => void) => (
    <Pressable style={s.round} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} />
    </Pressable>
  );
  const segment = (value: Tab, label: string) => (
    <Pressable
      style={[s.segment, tab === value && s.segmentOn]}
      onPress={() => setTab(value)}
      accessibilityRole="button"
      accessibilityState={{ selected: tab === value }}>
      <Text style={[s.segmentText, tab === value && { color: color.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={s.top}>
        {round('gear', 'Settings', onSettings)}
        <View style={s.brand} accessible accessibilityLabel="Rinse Motion">
          <Image source={require('../../assets/icon.png')} style={s.logo} />
          <Text style={s.wordmark}>
            RINSE <Text style={{ color: color.accentSoft }}>MOTION</Text>
          </Text>
        </View>
        {/* As wide as the button opposite, which keeps the name in the middle. */}
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={s.page}>
        <View style={s.hero}>
          {/* The whole card opens the project, as well as its play button. */}
          <Pressable accessible={false} style={s.heroPane} disabled={!latest} onPress={() => latest && onOpen(latest)}>
            {latest && (
              <View style={s.heroPicture}>
                <ProjectPicture project={latest} fit="contain" />
              </View>
            )}
            <Sheen />
            <Text style={s.kicker}>{latest ? 'Continue' : 'Start creating'}</Text>
            <Text numberOfLines={1} style={s.heroName}>
              {latest?.name ?? 'Your first edit'}
            </Text>
            <Text style={s.heroFacts}>{latest ? projectFacts(latest) : 'Videos, pictures, nulls and effects'}</Text>
            <View style={s.heroButtons}>
              {latest && (
                <Pressable style={s.play} onPress={() => onOpen(latest)} accessibilityRole="button" accessibilityLabel="Continue editing">
                  <Icon name="play" tint={color.bg} />
                </Pressable>
              )}
              <Pressable style={s.pill} onPress={() => startNew()} accessibilityRole="button">
                <Icon name="plus" size={20} />
                <Text style={s.pillText}>New project</Text>
              </Pressable>
            </View>
          </Pressable>
        </View>

        <View style={s.controls}>
          <View style={s.segments}>
            {segment('projects', 'Projects')}
            {segment('templates', 'Templates')}
          </View>
          {tab === 'projects' && (
            <Pressable style={s.sort} onPress={() => setByName(!byName)} accessibilityRole="button" accessibilityLabel="Change sort order">
              <Text style={s.segmentText}>{byName ? 'Name' : 'Date'} ▾</Text>
            </Pressable>
          )}
        </View>

        {tab === 'projects' && entries.length === 0 && <Text style={s.empty}>No projects yet. Tap New project to start.</Text>}
        {tab === 'projects' &&
          [...groups].map(([heading, items]) => (
            <View key={heading} style={{ gap: 10 }}>
              <Text style={s.section}>{heading}</Text>
              <View style={s.grid}>
                {items.map((e) => (
                  <ProjectCard key={e.id} entry={e} onOpen={onOpen} onMenu={() => setMenu(e)} />
                ))}
              </View>
            </View>
          ))}
        {tab === 'templates' &&
          TEMPLATES.map((t) => (
            <Pressable key={t.name} style={s.template} onPress={() => startNew(t.canvas)} accessibilityRole="button">
              <Text style={s.templateName}>{t.name}</Text>
              <Text style={s.empty}>
                {t.hint} · {t.canvas.width}×{t.canvas.height} · {t.canvas.fps} fps
              </Text>
            </Pressable>
          ))}
      </ScrollView>

      <View style={s.nav}>
        <View style={s.navBar}>
          <Pressable style={s.navItem} onPress={() => setTab('projects')} accessibilityRole="button" accessibilityLabel="Home">
            <View style={[s.navIcon, s.segmentOn]}>
              <Icon name="folder" />
            </View>
            <Text style={s.navText}>Home</Text>
          </Pressable>
          <View style={s.navItem} />
          <Pressable style={s.navItem} onPress={onAssets} accessibilityRole="button" accessibilityLabel="Media">
            <View style={s.navIcon}>
              <Icon name="media" tint={color.dim} />
            </View>
            <Text style={[s.navText, { color: color.dim }]}>Media</Text>
          </Pressable>
        </View>
        <Pressable style={s.fab} onPress={() => startNew()} accessibilityRole="button" accessibilityLabel="Create">
          <Icon name="plus" size={32} />
        </Pressable>
      </View>

      <Sheet visible={!!draft} onClose={() => setDraft(null)}>
        {draft && (
          <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
            <Text style={kit.sheetTitle}>New project</Text>
            <TextInput value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} style={kit.input} selectTextOnFocus maxLength={80} />
            <CanvasPicker value={draft.canvas} onChange={(canvas) => setDraft({ ...draft, canvas })} />
            <Button primary title="Create project" onPress={create} />
          </ScrollView>
        )}
      </Sheet>

      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        <Text style={kit.sheetTitle}>{menu?.project?.name ?? 'Damaged project'}</Text>
        <Button
          title="Rename"
          disabled={!menu?.project}
          onPress={() => {
            setRenaming(menu!.project);
            setMenu(null);
          }}
        />
        <Button
          title="Duplicate"
          disabled={!menu?.project}
          onPress={() => {
            attempt(() => projects.duplicate(menu!.id));
            setMenu(null);
          }}
        />
        <Button danger title="Delete" onPress={() => menu && confirmDelete(menu)} />
      </Sheet>

      {renaming && (
        <RenameSheet
          initial={renaming.name}
          onClose={() => setRenaming(null)}
          onSubmit={(name) => {
            attempt(() => projects.rename(renaming.id, name));
            setRenaming(null);
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  round: { ...glass, width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  logo: { width: 34, height: 34, borderRadius: 9 },
  wordmark: { color: color.text, fontSize: 19, fontWeight: '900', letterSpacing: 0.5 },
  page: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 14 },
  // The glow is on an outer view, as the pane itself clips what is inside it.
  hero: { borderRadius: radius.l, ...glow },
  heroPane: { ...glass, borderColor: 'rgba(167,139,250,0.55)', borderTopColor: 'rgba(196,181,253,0.85)', borderRadius: radius.l, overflow: 'hidden', padding: 22 },
  heroPicture: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '55%', opacity: 0.4 },
  kicker: { color: color.accentSoft, fontSize: 15, fontWeight: '700' },
  heroName: { color: color.text, fontSize: 28, fontWeight: '900', marginTop: 2 },
  heroFacts: { color: color.dim, fontSize: 13, marginTop: 4 },
  heroButtons: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24 },
  play: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: color.text },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 22, borderRadius: radius.pill, backgroundColor: color.accent, ...glow },
  pillText: { color: color.text, fontSize: 16, fontWeight: '800' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  segments: { ...glass, flexDirection: 'row', borderRadius: radius.pill, padding: 4, gap: 4 },
  segment: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: radius.pill },
  segmentOn: { backgroundColor: color.accent },
  segmentText: { color: color.dim, fontSize: 14, fontWeight: '700' },
  sort: { ...glass, borderRadius: radius.pill, paddingHorizontal: 18, height: 46, justifyContent: 'center' },
  section: { color: color.dim, fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  empty: { color: color.dim, fontSize: 13 },
  template: { ...glass, borderRadius: radius.m, padding: 16, gap: 4 },
  templateName: { color: color.text, fontSize: 15, fontWeight: '700' },
  // The big button stands half above the bar, inside this view so that it covers nothing else.
  nav: { paddingTop: 22, paddingHorizontal: 16, paddingBottom: 8 },
  navBar: { ...glass, flexDirection: 'row', borderRadius: radius.pill, paddingVertical: 7 },
  navItem: { flex: 1, alignItems: 'center', gap: 2 },
  navIcon: { paddingHorizontal: 18, paddingVertical: 4, borderRadius: radius.pill },
  navText: { color: color.text, fontSize: 11, fontWeight: '700' },
  fab: { position: 'absolute', alignSelf: 'center', top: 0, width: 62, height: 62, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: color.accent, ...glow },
});
