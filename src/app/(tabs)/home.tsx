import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { setStatusBarStyle } from 'expo-status-bar';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Image, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { openAgenda } from '../../components/openAgenda';
import { addDaysYmd, isDeadlineComplete, occurrencesOn, useAgenda, ymd, type Occurrence } from '../../state/agenda';
import { tap } from '../../components/haptics';
import { Mascot } from '../../components/Mascot';
import { PushDrawer } from '../../components/SideMenu';
import { Button, Screen } from '../../components/ui';
import { CoverCard, NotebookCover } from '../../components/notebooks';
import { COVER_RATIO } from '../../components/coverArt';
import { demoClasses, demoNotes, type DemoAgendaItem, type DemoClass } from '../../data/demo';
import { locale, t } from '../../i18n';
import { useEnvironment } from '../../state/environment';
import { setMenuOpen, useMenuOpen } from '../../state/menu';
import { useNotes } from '../../state/whiteboard';
import { sheetsOf, sortBooks, useSheets } from '../../state/notebooks';
import { subjectLook, useSubjectLooks, useSubjects } from '../../state/subjects';
import { covers, darkColors, fonts, lightColors, useTheme } from '../../theme';
import { registerTabScreen, TabSwipe } from '../../components/TabSwipe';
import { Icon } from '../../components/icons';
import { unreadTotal, useThreads } from '../../state/messages';
import { useUnreadNotifications } from '../../state/notifications';
import { useProfile } from '../../state/profile';

/** Ordine di importanza per scegliere l'impegno di domani. */
const RANK: Partial<Record<DemoAgendaItem['kind'], number>> = { activity: 0, holiday: 1, official: 2, appointment: 3 };
const MAX_ROWS = 5;
/** Colonna dell'ora: larga abbastanza per "08:00" in grassetto anche con il font di iOS e il testo più grande. */
const TIME_W = 56;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const label = (i: DemoAgendaItem) => (i.start ? `${i.title} · ${i.start}` : i.title);
const toMin = (hhmm?: string) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : undefined);

/** Sfondo della Home secondo l'ora (dec. 241): alba 6–8, giorno 8–19, alba come tramonto 19–20, notte 20–6. */
const SKIES = {
  alba: require('../../../assets/illustrations/home-alba.webp'),
  giorno: require('../../../assets/illustrations/home-giorno.webp'),
  notte: require('../../../assets/illustrations/home-notte.webp'),
};
const SKY_RATIO = 506 / 788;
const skyOf = (min: number): keyof typeof SKIES => {
  const h = Math.floor(min / 60);
  return h >= 8 && h < 19 ? 'giorno' : (h >= 6 && h < 8) || h === 19 ? 'alba' : 'notte';
};

/** Minuti dalla mezzanotte, aggiornati ogni 30 secondi. */
function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * Home (dec. 120–124). Dall'alto: menu, notifiche e messaggi (fissi); giorno e data; saluto con il nome e "Riprendi" (dec. 199, 200);
 * riquadro "Oggi" come un orario; prossime scadenze; appunti delle materie di oggi; la tua classe.
 */
function HomeScreen() {
  const { colors, spacing, radius, layout, isDark } = useTheme();
  const { active } = useEnvironment();
  const menuOpen = useMenuOpen();
  const now = useClock();
  const agenda = useAgenda();
  const date = ymd(now);
  const todayItems = occurrencesOn(agenda, date);
  const sky = skyOf(now.getHours() * 60 + now.getMinutes());
  const { width } = useWindowDimensions();
  // L'header è trasparente: quando ci passa sotto il foglio, icone e barra di stato tornano ai colori del tema.
  const insetTop = useSafeAreaInsets().top;
  const headerBottom = insetTop + spacing.sm + layout.iconButton + spacing.xs;
  const [sheetY, setSheetY] = useState(Infinity);
  const [onSheet, setOnSheet] = useState(false);
  // Il testo sopra il cielo segue l'illustrazione, non il tema: scuro di giorno, chiaro di notte.
  const skyFg = sky === 'notte' ? darkColors.text : lightColors.text;
  // Icone sul cielo: quasi nere su alba e giorno e un po' più spesse, per staccarsi da nuvole e foglie.
  const fg = onSheet ? colors.text : sky === 'notte' ? darkColors.text : darkColors.bg;
  // Anche l'ora e la batteria in alto seguono il cielo; uscendo dalla Home torna quella del tema.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(onSheet ? (isDark ? 'light' : 'dark') : sky === 'notte' ? 'light' : 'dark');
      return () => setStatusBarStyle('auto');
    }, [sky, onSheet, isDark]),
  );
  // Solo gli eventi dell'Agenda con il loro orario (dec. 132): niente compiti, verifiche o altre attività,
  // che stanno in Prossime scadenze. Prima quelli con l'ora, in ordine; poi quelli di tutto il giorno (chiusure).
  const schedule = todayItems.filter((i) => i.kind !== 'activity').sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'));
  const tomorrow = occurrencesOn(agenda, addDaysYmd(date, 1))
    .filter((i) => RANK[i.kind] !== undefined && !isDeadlineComplete(i))
    .sort((a, b) => (RANK[a.kind] ?? 9) - (RANK[b.kind] ?? 9))[0];
  const deadlines = Array.from({ length: 7 }, (_, index) => occurrencesOn(agenda, addDaysYmd(date, index + 1)))
    .flat().filter((i) => i.kind === 'activity' && !isDeadlineComplete(i));
  const klass = demoClasses[active.id];

  return (
    <PushDrawer>
      <Screen
        header={<TopBar menuOpen={menuOpen} onMenu={() => setMenuOpen(!menuOpen)} fg={fg} glass={onSheet} stroke={onSheet ? 2 : 2.5} />}
        onScrollY={(y) => setOnSheet(sheetY - y <= headerBottom - layout.iconButton / 2)}
        backdrop={<Image source={SKIES[sky]} accessibilityIgnoresInvertColors style={{ position: 'absolute', top: 0, left: 0, width, height: width / SKY_RATIO }} />}
      >
        <View style={{ alignItems: 'center', gap: spacing.xs, marginTop: spacing.xl, marginBottom: spacing.lg }}>
          <DayTitle date={now} fg={skyFg} />
        </View>
        <Greeting hour={now.getHours()} fg={skyFg} />

        {/* Foglio sul fondo della pagina sopra l'illustrazione; lascia vedere montagna e colline. */}
        <View
          onLayout={(e) => setSheetY(e.nativeEvent.layout.y)}
          style={{ marginTop: 120, marginHorizontal: -spacing.lg, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.md, backgroundColor: colors.bg, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl }}
        >
          <ResumeRow />
          <TodayCard items={schedule} tomorrow={tomorrow} now={now} />
          <Deadlines items={deadlines} />
          <RecentBooks />
          {klass && <ClassTile klass={klass} />}
          {/* Solo per i test: l'onboarding è disattivato all'avvio (dec. 130), da qui si riapre. Da togliere. */}
          <Button title={t.home.testOnboarding} iconBefore="play" onPress={() => router.push('/onboarding')} />
        </View>
      </Screen>
    </PushDrawer>
  );
}

/**
 * In alto: menu e campanella a sinistra, messaggi a destra. Icone Hugeicons (dec. 124, 159).
 * Sul cielo sono icone semplici; quando tornano a metà pagina diventano pulsanti in Liquid Glass (menu e campanella
 * nella stessa pillola) e, risalendo fino al cielo, il vetro si scioglie di nuovo nelle icone (dec. 242).
 */
function TopBar({ menuOpen, onMenu, fg, glass, stroke }: { menuOpen: boolean; onMenu: () => void; fg: string; glass: boolean; stroke: number }) {
  const { colors, layout, radius, isDark } = useTheme();
  const native = isLiquidGlassAvailable();
  const pill = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    borderRadius: radius.pill,
    // Senza Liquid Glass (Android, iOS vecchi): pillola piatta col bordo 2 px dello stile storybook (dec. 223).
    ...(!native && glass && { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.border }),
  };
  const glassProps = {
    glassEffectStyle: { style: glass ? ('regular' as const) : ('none' as const), animate: true, animationDuration: 0.35 },
    isInteractive: true,
    colorScheme: isDark ? ('dark' as const) : ('light' as const),
  };
  const unread = unreadTotal(useThreads());
  const notifs = useUnreadNotifications();
  const btn = ({ pressed }: { pressed: boolean }) => ({
    width: layout.iconButton,
    height: layout.iconButton,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    opacity: pressed ? 0.6 : 1,
  });
  return (
    <GlassContainer spacing={8} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <GlassView {...glassProps} style={[pill, { marginLeft: -10 }]}>
        <Pressable
          onPress={() => {
            tap();
            onMenu();
          }}
          accessibilityRole="button"
          accessibilityLabel={t.a11y.openMenu}
          accessibilityState={{ expanded: menuOpen }}
          style={btn}
        >
          <Icon name={menuOpen ? 'close' : 'menu'} size={26} color={fg} strokeWidth={stroke} />
        </Pressable>
        <Pressable
          onPress={() => {
            tap();
            router.push('/notifiche');
          }}
          accessibilityRole="button"
          accessibilityLabel={notifs ? `${t.a11y.notifications}, ${notifs}` : t.a11y.notifications}
          style={btn}
        >
          <View>
            <Icon name="bell" size={26} color={fg} strokeWidth={stroke} />
            {/* Notifiche non lette (dec. 231). */}
            {notifs > 0 && (
              <View style={{ position: 'absolute', top: -6, right: -8, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{notifs}</Text>
              </View>
            )}
          </View>
        </Pressable>
      </GlassView>
      <GlassView {...glassProps} style={[pill, { marginRight: -10 }]}>
        <Pressable onPress={() => router.push('/cerca')} accessibilityRole="button" accessibilityLabel={t.studyFlow.search} style={btn}>
          <Icon name="search-outline" size={24} color={fg} strokeWidth={stroke} />
        </Pressable>
        <Pressable
          onPress={() => {
            tap();
            router.push('/messaggi');
          }}
          accessibilityRole="button"
          accessibilityLabel={unread ? `${t.a11y.messages}, ${t.messages.unreadA11y(unread)}` : t.a11y.messages}
          style={btn}
        >
          <View>
            <Icon name="paper-plane-outline" size={26} color={fg} strokeWidth={stroke} />
            {/* Messaggi non letti (dec. 189). */}
            {unread > 0 && (
              <View style={{ position: 'absolute', top: -6, right: -8, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{unread}</Text>
              </View>
            )}
          </View>
        </Pressable>
      </GlassView>
    </GlassContainer>
  );
}

function DayTitle({ date, fg }: { date: Date; fg: string }) {
  const { typography, spacing } = useTheme();
  const weekday = capitalize(date.toLocaleDateString(locale, { weekday: 'long' }));
  const full = date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      {/* Su iOS la spaziatura negativa taglia l'ultima lettera ("Martedì"): un po' di margine interno; i nomi
          lunghi ("Mercoledì") si rimpiccioliscono invece di andare a capo o essere tagliati. */}
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ fontFamily: fonts.heading, fontSize: 52, lineHeight: 60, letterSpacing: -0.5, paddingHorizontal: spacing.xs, color: fg }}
      >
        {weekday}
      </Text>
      <Text style={[typography.body, { fontSize: 18, color: fg }]}>{full}</Text>
    </>
  );
}

/** Una sola riga sopra il riquadro: l'ultima cosa aperta, per riprenderla con un tocco. */
function ResumeRow() {
  const { colors, typography, spacing } = useTheme();
  const created = useNotes();
  const last = created[0] ? { id: created[0].id, title: created[0].title } : { id: demoNotes[0].id, title: demoNotes[0].title };
  return (
    <Pressable
      onPress={() => {
        tap();
        router.push(`/lavagna/${last.id}`);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${t.home.resume}: ${last.title}`}
      hitSlop={6}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name="time-outline" size={18} color={colors.textSecondary} />
      <Text style={[typography.callout, { color: colors.textSecondary }]}>{t.home.resume}</Text>
      <Text style={[typography.callout, { color: colors.text, fontWeight: '700', flex: 1 }]} numberOfLines={1}>
        {last.title}
      </Text>
      <Icon name="chevron-forward" size={16} color={colors.textTertiary} />
    </Pressable>
  );
}

/** Riquadro in evidenza: impegni di oggi come un orario, con quello in corso evidenziato; sotto l'impegno di domani. */
/**
 * Saluto sopra "Oggi" (dec. 199), al centro, con il solo nome dell'account: buongiorno fino a mezzogiorno,
 * buon pomeriggio dalle 12, buonasera dalle 19 (e di notte, fino alle 5). Cambia da solo con l'ora.
 */
function Greeting({ hour: h, fg }: { hour: number; fg: string }) {
  const { spacing } = useTheme();
  const { firstName } = useProfile();
  const g = h >= 19 || h < 5 ? t.greeting.evening : h >= 12 ? t.greeting.afternoon : t.greeting.morning;
  const name = firstName.trim();
  return (
    <Text accessibilityRole="header" style={{ fontFamily: fonts.heading, fontSize: 24, lineHeight: 30, textAlign: 'center', color: fg, marginBottom: spacing.sm }}>
      {name ? `${g}, ${name}` : g}
    </Text>
  );
}

function TodayCard({ items, tomorrow, now }: { items: Occurrence[]; tomorrow?: Occurrence; now: Date }) {
  const { colors, typography, spacing, radius } = useTheme();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const fg = colors.onFeature;

  const current = items.find((i) => {
    const s = toMin(i.start);
    const e = toMin(i.end);
    return s !== undefined && e !== undefined && s <= nowMin && nowMin < e;
  });
  const next = items.find((i) => (toMin(i.start) ?? -1) > nowMin);
  const nextIn = next ? (toMin(next.start) ?? 0) - nowMin : undefined;
  const nextInLabel = nextIn !== undefined && (nextIn >= 60 ? t.home.startsInHours(Math.floor(nextIn / 60), nextIn % 60) : t.home.startsIn(nextIn));

  const rows = items.filter((item) => item !== next);
  const extra = rows.length - MAX_ROWS;

  return (
    <Pressable
      onPress={() => next ? openAgenda(next) : router.navigate('/agenda')}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: 210,
        borderRadius: radius.xxl,
        backgroundColor: colors.feature,
        padding: spacing.xl,
        overflow: 'hidden',
        opacity: pressed ? 0.92 : 1,
      })}
    >
      <View style={{ position: 'absolute', right: -16, bottom: -16 }}>
        <Mascot size={116} mood="wonder" />
      </View>

      <View style={{ marginRight: 80, gap: spacing.md, flex: 1 }}>
        <Text style={[typography.title1, { color: fg }]}>{t.home.today}</Text>
        {next && nextIn !== undefined && (
          <View style={{ gap: spacing.xxs, borderRadius: radius.md, padding: spacing.sm, backgroundColor: 'rgba(255,255,255,0.18)' }}>
            <Text style={[typography.headline, { color: fg }]}>{next.title}</Text>
            <Text style={[typography.callout, { color: fg }]}>{[next.start, nextInLabel, next.meta].filter(Boolean).join(' · ')}</Text>
          </View>
        )}
        {items.length === 0 ? (
          <Text style={[typography.callout, { color: fg, opacity: 0.9 }]}>{t.home.emptyToday}</Text>
        ) : (
          <View style={{ gap: spacing.xxs, marginHorizontal: -spacing.sm }}>
            {rows.slice(0, MAX_ROWS).map((i) => {
              const end = toMin(i.end);
              const past = end !== undefined && end <= nowMin;
              const isNow = i === current;
              const sub = isNow && end !== undefined ? `${t.home.now} · ${t.home.endsIn(end - nowMin)}` : undefined;
              return (
                <View
                  key={i.id}
                  style={{
                    paddingHorizontal: spacing.sm,
                    paddingVertical: isNow ? spacing.xs : 2,
                    borderRadius: radius.md,
                    backgroundColor: isNow ? 'rgba(255,255,255,0.18)' : 'transparent',
                    opacity: past ? 0.5 : 1,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.md }}>
                    <Text numberOfLines={1} style={[typography.callout, { minWidth: TIME_W, flexShrink: 0, color: fg, fontWeight: '700', fontVariant: ['tabular-nums'] }]}>
                      {i.start ?? ''}
                    </Text>
                    <Text style={[typography.callout, { color: fg, flexShrink: 1, fontWeight: isNow ? '700' : '500' }]}>
                      {i.title}
                    </Text>
                  </View>
                  {sub && (
                    <Text style={[typography.caption, { color: fg, opacity: 0.85, marginLeft: TIME_W + spacing.md }]} numberOfLines={1}>
                      {sub}
                    </Text>
                  )}
                </View>
              );
            })}
            {extra > 0 && <Text style={[typography.caption, { color: fg, opacity: 0.8, marginLeft: TIME_W + spacing.md + spacing.sm }]}>{t.home.more(extra)}</Text>}
          </View>
        )}
      </View>

      <View style={{ marginTop: spacing.lg, marginRight: 80 }}>
        <Text style={[typography.callout, { color: fg, opacity: 0.9, flexShrink: 1 }]} numberOfLines={2}>
          {tomorrow ? `${t.home.tomorrow} · ${label(tomorrow)}` : t.home.nothingTomorrow}
        </Text>
      </View>
    </Pressable>
  );
}

/** Prossime scadenze (7 giorni), senza card né divisori: righe semplici (dec. 131). */
function Deadlines({ items }: { items: Occurrence[] }) {
  const { colors, typography, spacing, radius } = useTheme();
  const tint = colors.tints.activity;
  return (
    <View style={{ gap: spacing.sm, marginTop: spacing.xl }}>
      <Text accessibilityRole="header" style={[typography.title1, { color: colors.heading }]}>
        {t.home.deadlines}
      </Text>
      {items.length === 0 ? (
        <Text style={[typography.body, { color: colors.textSecondary }]}>{t.home.emptyDeadlines}</Text>
      ) : (
        // Riquadro con bordo 2 px e divisori 2 px (dec. 223, cambia dec. 131).
        <View style={{ borderRadius: radius.xl, borderWidth: 2, borderColor: colors.border, overflow: 'hidden' }}>
          {items.map((d, i) => (
            <Fragment key={d.id}>
              {i > 0 && <View style={{ height: 2, backgroundColor: colors.border }} />}
              <Pressable
                onPress={() => {
                  tap();
                  openAgenda(d);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${d.title}, ${d.meta ?? ''}, ${t.home.inDays(d.dayOffset)}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, backgroundColor: pressed ? colors.surfaceMuted : 'transparent' })}
              >
                <View style={{ width: 36, height: 36, borderRadius: radius.md, backgroundColor: tint.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={d.meta === 'Verifica' ? 'document-text-outline' : 'checkbox-outline'} size={18} color={tint.fg} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.headline, { color: colors.text }]} numberOfLines={1}>
                    {d.title}
                  </Text>
                  {!!d.meta && <Text style={[typography.caption, { color: colors.textSecondary }]}>{d.meta}</Text>}
                </View>
                <Text style={[typography.callout, { color: d.dayOffset <= 1 ? colors.danger : colors.textSecondary }]}>{t.home.inDays(d.dayOffset)}</Text>
              </Pressable>
            </Fragment>
          ))}
        </View>
      )}
    </View>
  );
}

/** I tuoi appunti (dec. 183): gli ultimi 4 quaderni usati, con le stesse copertine e scritte della pagina Appunti. */
function RecentBooks() {
  const { colors, typography, spacing } = useTheme();
  const sheets = useSheets();
  const subjects = useSubjects();
  const looks = useSubjectLooks();
  const [w, setW] = useState(0);
  const books = sortBooks(
    subjects.map((s, i) => {
      const list = sheetsOf(sheets, s);
      return { subject: s, label: s, look: subjectLook(looks, s, i), count: list.length, lastEdit: Math.max(0, ...list.map((x) => x.at)) };
    }),
    'recent',
  ).slice(0, 4);
  // Due per riga come in Appunti; su iPad e in orizzontale quattro.
  const gap = spacing.md;
  const cols = w >= 700 ? 4 : 2;
  const bw = w > 0 ? (w - gap * (cols - 1)) / cols : 0;
  const bh = Math.round(bw / COVER_RATIO);
  const open = (name: string) => router.push({ pathname: '/quaderno/[name]', params: { name } });
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text accessibilityRole="header" style={[typography.title1, { color: colors.heading, flex: 1 }]}>
          {t.home.notes}
        </Text>
        <Pressable onPress={() => router.navigate('/attivita')} accessibilityRole="link" hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <Text style={[typography.callout, { color: colors.accent, fontWeight: '600' }]}>{t.home.seeAll}</Text>
        </Pressable>
      </View>
      {books.length === 0 ? (
        <Text style={[typography.body, { color: colors.textSecondary }]}>{t.home.emptyNotes}</Text>
      ) : (
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: spacing.lg }}>
          {bw > 0 &&
            books.map((bk) => (
              <CoverCard
                key={bk.subject}
                width={bw}
                height={bh}
                label={bk.label}
                caption={bk.count ? t.activitiesHub.sheetCount(bk.count) : t.activitiesHub.emptyBook}
                onOpen={() => open(bk.subject)}
                onMenu={() => open(bk.subject)}
              >
                <NotebookCover look={bk.look} name={bk.label} width={bw} height={bh} />
              </CoverCard>
            ))}
        </View>
      )}
    </View>
  );
}

/** La tua classe: grande miniatura con i compagni e poche informazioni; porta alla pagina della classe. */
function ClassTile({ klass }: { klass: DemoClass }) {
  const { colors, typography, spacing, radius } = useTheme();
  // Due file di avatar sfalsate, come una foto di classe.
  const rows = [klass.members.slice(0, 4), klass.members.slice(4, 8)];
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.xl }}>
      <Text accessibilityRole="header" style={[typography.title1, { color: colors.heading }]}>
        {t.home.yourClass}
      </Text>
      <Pressable
        onPress={() => {
          tap();
          router.push(`/classe/${klass.id}`);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${t.home.yourClass}, ${t.home.classPeople(klass.students, klass.teachers)}`}
        style={({ pressed }) => ({
          borderRadius: radius.xxl,
          backgroundColor: colors.surface,
          boxShadow: colors.shadowRaised,
          overflow: 'hidden',
          transform: [{ scale: pressed ? 0.98 : 1 }],
        })}
      >
        <LinearGradient colors={colors.brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 170, justifyContent: 'center', alignItems: 'center', gap: -10 }}>
          {rows.map((row, r) => (
            <View key={r} style={{ flexDirection: 'row', marginLeft: r === 1 ? 44 : 0 }}>
              {row.map((initials, i) => (
                <View
                  key={initials}
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 32,
                    marginLeft: i === 0 ? 0 : -12,
                    backgroundColor: covers[(r * 4 + i) % covers.length].color,
                    borderWidth: 3,
                    borderColor: 'rgba(255,255,255,0.95)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={[typography.headline, { color: '#FFFFFF' }]}>{initials}</Text>
                </View>
              ))}
            </View>
          ))}
          {klass.news > 0 && (
            <View style={{ position: 'absolute', top: spacing.md, right: spacing.md, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: 999, backgroundColor: '#FFFFFF' }}>
              <Text style={[typography.caption, { color: colors.feature, fontWeight: '700' }]}>{t.home.classNews(klass.news)}</Text>
            </View>
          )}
        </LinearGradient>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg }}>
          {/* Senza il nome della classe (dec. 230): solo scuola e persone. */}
          <Text style={[typography.callout, { flex: 1, color: colors.textSecondary }]} numberOfLines={2}>
            {klass.detail} · {t.home.classPeople(klass.students, klass.teachers)}
          </Text>
          <Icon name="chevron-forward" size={20} color={colors.textTertiary} />
        </View>
      </Pressable>
    </View>
  );
}

// Scorrendo a destra/sinistra si cambia scheda (dec. 140); verso destra resta il menu laterale.
registerTabScreen('home', HomeScreen);
export default function Home() {
  return (
    <TabSwipe name="home" noPrev>
      <HomeScreen />
    </TabSwipe>
  );
}
