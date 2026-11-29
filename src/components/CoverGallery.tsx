import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../i18n';
import type { CoverCollection, NotebookLook } from '../state/subjects';
import { useTheme } from '../theme';
import { COVER_COLORS, COVER_RATIO, COVER_SWATCH, COVER_THEMES, type CoverColor, type CoverTheme } from './coverArt';
import { CoverPicture } from './CoverArtwork';
import { tap } from './haptics';
import { Icon } from './icons';

/** Le raccolte in ordine: prima quelle disegnate nello stile dell'app, che sono le predefinite. */
const COLLECTIONS: CoverCollection[] = ['gradie', 'classic'];
const collectionOf = (l: NotebookLook): CoverCollection => l.collection ?? 'gradie';

/**
 * Tutte le copertine dei quaderni (dec. 233): si apre da "Tutte le copertine" quando si crea o si modifica un quaderno.
 * Divise per raccolta e, dentro, per fantasia; si filtrano per raccolta, fantasia e colore. Un tocco sceglie la
 * copertina e torna all'editor.
 */
export function CoverGallery({ value, onPick, onClose }: { value: NotebookLook; onPick: (look: NotebookLook) => void; onClose: () => void }) {
  const { colors, typography, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const T = t.activitiesHub;
  const [collection, setCollection] = useState<CoverCollection | 'all'>('all');
  const [theme, setTheme] = useState<CoverTheme | 'all'>('all');
  const [color, setColor] = useState<CoverColor | 'all'>('all');

  // Quattro per riga sul telefono, di più su schermi larghi (contenuto al massimo 720 px).
  const contentW = Math.min(winW, 720) - spacing.xl * 2;
  const perRow = contentW > 520 ? 6 : 4;
  const gap = spacing.sm;
  const coverW = Math.floor((contentW - gap * (perRow - 1)) / perRow) - 6;
  const coverH = Math.round(coverW / COVER_RATIO);

  const collections = collection === 'all' ? COLLECTIONS : [collection];
  const themes = theme === 'all' ? COVER_THEMES : [theme];
  const shades = color === 'all' ? COVER_COLORS : [color];
  const current = collectionOf(value);

  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={() => {
        tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => ({
        height: 36,
        justifyContent: 'center',
        paddingHorizontal: spacing.md,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderBottomWidth: pressed ? 2 : 4,
        borderColor: on ? colors.accent : colors.border,
        backgroundColor: on ? colors.selected : colors.surface,
      })}
    >
      <Text style={[typography.callout, { fontWeight: '700', color: on ? colors.selectedText : colors.textSecondary }]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
        <View
          style={{
            width: '100%',
            maxWidth: 720,
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            paddingHorizontal: spacing.xl,
            paddingVertical: spacing.md,
          }}
        >
          <Text accessibilityRole="header" style={[typography.title1, { flex: 1, color: colors.heading }]}>
            {T.coverGallery}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t.a11y.close}
            hitSlop={8}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: colors.surfaceMuted,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Icon name="close" size={22} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingBottom: insets.bottom + spacing.giant, gap: spacing.lg }}>
          {/* Filtri: raccolta, fantasia, colore. */}
          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.overline, { color: colors.textSecondary, paddingHorizontal: spacing.xl }]}>{T.coverCollection}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xl }}>
              {chip('all', T.coverAll, collection === 'all', () => setCollection('all'))}
              {COLLECTIONS.map((c) => chip(c, T.collections[c], collection === c, () => setCollection(c)))}
            </ScrollView>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.overline, { color: colors.textSecondary, paddingHorizontal: spacing.xl }]}>{T.bookTheme}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xl }}>
              {chip('all', T.coverAll, theme === 'all', () => setTheme('all'))}
              {COVER_THEMES.map((th) => chip(th, T.themes[th], theme === th, () => setTheme(th)))}
            </ScrollView>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.overline, { color: colors.textSecondary, paddingHorizontal: spacing.xl }]}>{T.bookColor}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xl, alignItems: 'center' }}>
              {chip('all', T.coverAll, color === 'all', () => setColor('all'))}
              {COVER_COLORS.map((c) => {
                const on = color === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => {
                      tap();
                      setColor(c);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={T.coverColors[c]}
                    accessibilityState={{ selected: on }}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 2,
                      borderColor: on ? colors.accent : 'transparent',
                    }}
                  >
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: COVER_SWATCH[c], alignItems: 'center', justifyContent: 'center' }}>
                      {on && <Icon name="checkmark" size={18} color="#FFFFFF" />}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Le copertine: per raccolta, poi per fantasia. */}
          {collections.map((col) => (
            <View key={col} style={{ gap: spacing.md, paddingHorizontal: spacing.xl }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm }}>
                <Text accessibilityRole="header" style={[typography.title2, { color: colors.heading }]}>
                  {T.collections[col]}
                </Text>
                {col === 'gradie' && (
                  <View style={{ paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.selected }}>
                    <Text style={[typography.caption, { fontWeight: '700', color: colors.selectedText }]}>{T.coverDefault}</Text>
                  </View>
                )}
              </View>
              {themes.map((th) => (
                <View key={th} style={{ gap: spacing.sm }}>
                  <Text style={[typography.overline, { color: colors.textSecondary }]}>{T.themes[th]}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
                    {shades.map((c) => {
                      const on = current === col && value.theme === th && value.color === c;
                      return (
                        <Pressable
                          key={c}
                          onPress={() => {
                            tap();
                            onPick({ theme: th, color: c, ...(col === 'classic' ? { collection: col } : {}) });
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${T.collections[col]}, ${T.themes[th]}, ${T.coverColors[c]}`}
                          accessibilityState={{ selected: on }}
                          style={({ pressed }) => ({
                            padding: 1,
                            borderRadius: radius.sm + 2,
                            borderWidth: 2,
                            borderColor: on ? colors.accent : 'transparent',
                            opacity: pressed ? 0.7 : 1,
                          })}
                        >
                          <View style={{ borderRadius: radius.sm, overflow: 'hidden' }}>
                            <CoverPicture theme={th} color={c} collection={col} width={coverW} height={coverH} />
                          </View>
                          {on && (
                            <View
                              style={{
                                position: 'absolute',
                                right: 4,
                                top: 4,
                                width: 22,
                                height: 22,
                                borderRadius: 11,
                                backgroundColor: colors.accent,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Icon name="checkmark" size={14} color={colors.onAccent} />
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}
