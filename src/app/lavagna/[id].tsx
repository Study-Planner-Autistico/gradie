import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet } from '../../components/ActionSheet';
import { SheetThumb } from '../../components/SheetThumb';
import { NO_SUBJECT, sheetsOf, sortSheets, useOrder, useSheets } from '../../state/notebooks';
import { Glass } from '../../components/Glass';
import { IconButton } from '../../components/ui';
import { Canvas, type Brush, type EraserMode, type SelectMode, type ShapeStyle, type Tool } from '../../components/whiteboard/Canvas';
import { CM, type Ruler } from '../../components/whiteboard/geometry';
import { AddPanel, AudioPanel, RecordPanel, type Picked } from '../../components/whiteboard/Sheets';
import { isStrokeTool, Toolbar, type Panel } from '../../components/whiteboard/Toolbar';
import { demoNotes } from '../../data/demo';
import { t } from '../../i18n';
import {
  getNoteMeta,
  getViewport,
  markOpened,
  newId,
  redoBoard,
  revertGroup,
  saveViewport,
  undoBoard,
  useBoard,
  useHistory,
  useNoteExtras,
  type BoardItem,
  type Pt,
  type StrokeTool,
} from '../../state/whiteboard';
import { pageSize } from '../../components/whiteboard/Paper';
import { ink, useTheme } from '../../theme';
import { Icon } from '../../components/icons';

type Sheet = { kind: 'none' } | { kind: 'add' } | { kind: 'record' } | { kind: 'audio'; id: string; fresh?: boolean };

const initialBrush = (tool: StrokeTool, dark: boolean): Brush => ({
  color: (dark ? ink[tool].dark : ink[tool].light)[0],
  width: ink.widths[tool][1],
  style: 'solid',
  // Stabilizzazione bassa di partenza in ogni nuova pagina (dec. 181).
  stabilization: 0,
});

/** Lavagna di una nota (dec. 110): scrittura libera e strumenti in basso. */
export default function Lavagna() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BoardPage key={id ?? 'new'} id={id} />;
}

function BoardPage({ id }: { id?: string }) {
  const { colors, typography, spacing, isDark: themeDark } = useTheme();
  const meta = getNoteMeta(id ?? '');
  // Su carta scura l'inchiostro principale è chiaro, e viceversa (dec. 112).
  const isDark = meta ? meta.paper.dark : themeDark;
  const boardId = id ?? 'new';
  const [items, update] = useBoard(boardId);
  const { canUndo, canRedo } = useHistory(boardId);
  const undo = () => {
    setEditingId(null);
    undoBoard(boardId);
  };
  const redo = () => {
    setEditingId(null);
    redoBoard(boardId);
  };
  const [pagesOpen, setPagesOpen] = useState(false);
  const sheets = useSheets();
  const order = useOrder();
  const { favorites } = useNoteExtras();
  const currentPage = sheets.find((page) => page.id === id);
  const notebook = currentPage?.subject || NO_SUBJECT;
  const pages = sortSheets(sheetsOf(sheets, notebook).filter((page) => !page.source), notebook, favorites, order);
  const [tool, setTool] = useState<Tool>('pen');
  const [brushes, setBrushes] = useState<Record<StrokeTool, Brush>>(() => ({
    pen: initialBrush('pen', isDark),
    pencil: initialBrush('pencil', isDark),
    highlighter: initialBrush('highlighter', isDark),
  }));
  const [panel, setPanel] = useState<Panel>('none');
  const [sheet, setSheet] = useState<Sheet>({ kind: 'none' });
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Si riparte dalla visuale con cui si era lasciata la pagina.
  const [freeOffset, setFreeOffset] = useState<Pt>(() => {
    const vp = getViewport(id ?? 'new');
    return vp ? { x: -vp.x, y: -vp.y } : { x: 0, y: 0 };
  });
  // Nota con carta (dec. 117): il foglio occupa tutta la larghezza ed è fermo ai lati; si scorre solo in verticale.
  // `top` è il punto del foglio in cima allo schermo, in unità del foglio; null = inizio del foglio sotto l'intestazione.
  const page = meta ? pageSize(meta.paper) : null;
  const scale = page && size.w > 0 ? size.w / page.w : 1;
  const headerH = insets.top + 56;
  const [top, setTop] = useState<number | null>(() => (meta ? (getViewport(id ?? 'new')?.y ?? null) : null));
  const minTop = -headerH / scale;
  const topNow = Math.max(minTop, top ?? minTop);
  const offset: Pt = page ? { x: 0, y: -topNow * scale } : freeOffset;
  const setOffset = (p: Pt) => (page ? setTop(Math.max(minTop, -p.y / scale)) : setFreeOffset(p));
  const [ruler, setRuler] = useState<Ruler | null>(null);
  const [selectMode, setSelectMode] = useState<SelectMode>('rect');
  const [eraserMode, setEraserMode] = useState<EraserMode>('partial');
  const [shapeStyle, setShapeStyle] = useState<ShapeStyle>(() => ({
    shape: 'square',
    fill: null,
    stroke: (isDark ? ink.pen.dark : ink.pen.light)[0],
    strokeWidth: 2,
  }));

  // All'uscita salva la visuale: l'anteprima in Note mostra proprio questa parte di pagina.
  const view = useRef({ offset, size, scale });
  useLayoutEffect(() => { view.current = { offset, size, scale }; }, [offset, size, scale]);
  useEffect(() => {
    const key = id ?? 'new';
    markOpened(key);
    return () => {
      const v = view.current;
      saveViewport(key, { x: -v.offset.x / v.scale, y: -v.offset.y / v.scale, w: v.size.w / v.scale, h: v.size.h / v.scale });
    };
  }, [id]);

  const toggleRuler = () => setRuler((r) => (r ? null : { cx: size.w / 2, cy: size.h / 2.4, angle: 0, length: 12 * CM, thickness: 64 }));
  const [selected, setSelected] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);

  const title = meta?.title ?? demoNotes.find((n) => n.id === id)?.title ?? t.whiteboard.untitled;

  const brush = isStrokeTool(tool) ? brushes[tool] : null;
  const ink0 = (isDark ? ink.pen.dark : ink.pen.light)[0];

  const chooseTool = (next: Tool) => {
    setTool(next);
    if (next !== 'select') setSelected([]);
    setSheet({ kind: 'none' });
  };

  /** Punto visibile al centro della lavagna, dove compaiono gli elementi aggiunti. */
  const center = (w = 0, h = 0): Pt => ({ x: (size.w / 2 - offset.x) / scale - w / 2, y: (size.h / 2.6 - offset.y) / scale - h / 2 });

  const add = (item: BoardItem) => {
    update((prev) => [...prev, item]);
    setSheet({ kind: 'none' });
  };

  const addImage = (p: Picked) => {
    const w = Math.min(220, (size.w * 0.6) / scale);
    const h = p.width > 0 ? (w * p.height) / p.width : w;
    add({ kind: 'image', id: newId('img'), ...center(w, h), w, h, uri: p.uri });
  };

  const audio = sheet.kind === 'audio' ? items.find((i) => i.id === sheet.id) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Canvas
        items={items}
        update={update}
        tool={tool}
        brush={brush ?? brushes.pen}
        textColor={ink0}
        paper={meta?.paper}
        selectMode={selectMode}
        eraserMode={eraserMode}
        shapeStyle={shapeStyle}
        ruler={ruler}
        setRuler={setRuler}
        offset={offset}
        setOffset={setOffset}
        scale={scale}
        selected={selected}
        setSelected={setSelected}
        editingId={editingId}
        setEditingId={(v) => {
          setEditingId(v);
          if (v) setPanel('none');
        }}
        onOpenAudio={(aid) => setSheet({ kind: 'audio', id: aid })}
        activeAudio={sheet.kind === 'audio' ? sheet.id : null}
        onDeleteAudio={(aid) => {
          update((prev) => prev.filter((i) => i.id !== aid));
          setSheet({ kind: 'none' });
        }}
        onSize={setSize}
        onUndo={undo}
        onRedo={redo}
        onRevert={(g) => revertGroup(boardId, g)}
        // Forme: il pannello si chiude e lo stesso tocco disegna già la forma (dec. 234).
        onTouchBoard={() => tool === 'shapes' && panel !== 'none' && setPanel('none')}
      />

      {/* Con un pannello dello strumento aperto, il primo tocco sulla lavagna lo chiude soltanto, senza scrivere (dec. 177); non con le forme (dec. 234). */}
      {panel !== 'none' && tool !== 'shapes' && <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} onResponderGrant={() => setPanel('none')} />}

      {/* Annulla e ripeti, a destra a metà altezza (dec. 116). */}
      <SafeAreaView edges={['right']} pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, right: 0, justifyContent: 'center' }}>
        <Glass style={{ borderRadius: 22, padding: 4, gap: 2, marginRight: spacing.sm }}>
          <HistoryButton icon="undo" label={t.whiteboard.undo} disabled={!canUndo} onPress={undo} />
          <HistoryButton icon="redo" label={t.whiteboard.redo} disabled={!canRedo} onPress={redo} />
        </Glass>
      </SafeAreaView>

      <SafeAreaView edges={['top', 'left', 'right']} pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
          <IconButton icon="chevron-back" label={t.whiteboard.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/attivita'))} appearance="plain" />
          <Text accessibilityRole="header" style={[typography.headline, { color: colors.text, flex: 1 }]} numberOfLines={2}>
            {title}
          </Text>
          {currentPage && <IconButton icon="book" label={t.studyFlow.pagePreview} onPress={() => setPagesOpen(true)} appearance="plain" />}
        </View>
      </SafeAreaView>

      <ActionSheet visible={pagesOpen} title={t.studyFlow.pagePreview} onClose={() => setPagesOpen(false)}>
        {pagesOpen && (
          <ScrollView horizontal contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
            {pages.map((page) => (
              <Pressable
                key={page.id}
                accessibilityRole="button"
                accessibilityLabel={page.title}
                accessibilityState={{ selected: page.id === id }}
                onPress={() => {
                  setPagesOpen(false);
                  if (page.id !== id) router.replace({ pathname: '/lavagna/[id]', params: { id: page.id } });
                }}
                style={{ width: 120, padding: spacing.xs, borderRadius: 12, borderWidth: 2, borderColor: page.id === id ? colors.accent : colors.border }}
              >
                <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ overflow: 'hidden' }}>
                  <SheetThumb sheet={page} width={104} height={125} />
                </View>
                <Text style={[typography.caption, { color: colors.text, padding: spacing.xs }]}>{page.title}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </ActionSheet>

      <SafeAreaView edges={['bottom', 'left', 'right']} pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <View pointerEvents="box-none" style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.sm, alignItems: 'center' }}>
          {sheet.kind === 'add' && (
            <AddPanel
              onClose={() => setSheet({ kind: 'none' })}
              onImage={addImage}
              onSticker={(emoji) => add({ kind: 'sticker', id: newId('st'), ...center(58, 58), emoji, size: 48 })}
              onNote={() => {
                const nid = newId('n');
                add({ kind: 'note', id: nid, ...center(170, 136), w: 170, text: '' });
                setEditingId(nid);
              }}
            />
          )}
          {sheet.kind === 'record' && (
            <RecordPanel
              onClose={() => setSheet({ kind: 'none' })}
              onDone={(uri, seconds) => {
                // Appena registrata resta aperta: si riascolta, si sposta trascinandola o si elimina con la x (dec. 178).
                const aid = newId('au');
                add({ kind: 'audio', id: aid, ...center(44, 44), uri, seconds, comment: '' });
                setSheet({ kind: 'audio', id: aid, fresh: true });
              }}
            />
          )}
          {audio?.kind === 'audio' && (
            <AudioPanel
              key={audio.id}
              uri={audio.uri}
              seconds={audio.seconds}
              comment={audio.comment}
              autoPlay={!(sheet.kind === 'audio' && sheet.fresh)}
              onComment={(c) => update((prev) => prev.map((i) => (i.id === audio.id && i.kind === 'audio' ? { ...i, comment: c } : i)))}
              onClose={() => setSheet({ kind: 'none' })}
            />
          )}
          <Toolbar
            tool={tool}
            onTool={chooseTool}
            sheet={sheet.kind === 'add' ? 'add' : sheet.kind === 'record' ? 'audio' : null}
            onAdd={() => {
              setPanel('none');
              setSelected([]);
              setSheet(sheet.kind === 'add' ? { kind: 'none' } : { kind: 'add' });
            }}
            onAudio={() => {
              setPanel('none');
              setSelected([]);
              setSheet(sheet.kind === 'record' ? { kind: 'none' } : { kind: 'record' });
            }}
            brush={brush}
            setBrush={(b) => isStrokeTool(tool) && setBrushes((prev) => ({ ...prev, [tool]: { ...prev[tool], ...b } }))}
            panel={panel}
            setPanel={setPanel}
            rulerOn={ruler !== null}
            onRuler={toggleRuler}
            selectMode={selectMode}
            setSelectMode={(m) => {
              setSelectMode(m);
              setPanel('none');
            }}
            eraserMode={eraserMode}
            setEraserMode={(m) => {
              setEraserMode(m);
              setPanel('none');
            }}
            shapeStyle={shapeStyle}
            setShapeStyle={(st) => setShapeStyle((prev) => ({ ...prev, ...st }))}
            inkDark={isDark}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

function HistoryButton({ icon, label, disabled, onPress }: { icon: 'undo' | 'redo'; label: string; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} size={22} color={disabled ? colors.textTertiary : colors.text} />
    </Pressable>
  );
}
