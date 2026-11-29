import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { nameOf, PersonAvatar, shortWhen } from '../components/chat';
import { success, tap } from '../components/haptics';
import { Icon, type IconName } from '../components/icons';
import { EmptyState } from '../components/ui';
import { t } from '../i18n';
import { acceptRequest, declineRequest } from '../state/friends';
import { markAllNotificationsRead, markNotificationRead, NOTIFICATION_KINDS, useNotifications, type AppNotification, type NotificationKind } from '../state/notifications';
import { useTheme } from '../theme';
import type { TintName } from '../theme/tokens';

/** Icona e tinta per tipo (DESIGN.md §2.3: il colore indica il tipo, mai da solo). */
const LOOK: Record<NotificationKind, { icon: IconName; tint: TintName }> = {
  message: { icon: 'chatbubbles-outline', tint: 'lesson' },
  appointment: { icon: 'calendar-outline', tint: 'appointment' },
  friend: { icon: 'person-add-outline', tint: 'study' },
  payment: { icon: 'card-outline', tint: 'official' },
  news: { icon: 'newspaper-outline', tint: 'activity' },
};

/** "ora", "12 min", "3 h", poi "Ieri" o la data. */
function ago(at: number) {
  const min = Math.floor((Date.now() - at) / 60_000);
  if (min < 1) return t.notif.now;
  if (min < 60) return t.notif.minutes(min);
  if (min < 24 * 60) return t.notif.hours(Math.floor(min / 60));
  return shortWhen(at);
}

/**
 * Centro notifiche (dec. 43, 231): si apre dalla campanella in Home. Cinque tipi: messaggi, appuntamenti, richieste
 * d'amicizia, pagamento dell'abbonamento e news, filtrabili in alto. Prima le nuove, poi quelle già lette. Un tocco
 * apre la chat, l'Agenda o le richieste; le richieste si accettano o rifiutano anche da qui.
 */
export default function Notifiche() {
  const { colors, typography, spacing, radius } = useTheme();
  const T = t.notif;
  const all = useNotifications();
  const [kind, setKind] = useState<NotificationKind | 'all'>('all');
  const list = kind === 'all' ? all : all.filter((n) => n.kind === kind);
  const fresh = list.filter((n) => !n.read);
  const earlier = list.filter((n) => n.read);
  const unreadOf = (k: NotificationKind | 'all') => all.filter((n) => !n.read && (k === 'all' || n.kind === k)).length;

  return (
    <ScrollView
      style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : colors.bg }}
      contentContainerStyle={{ paddingVertical: spacing.xxxl, gap: spacing.xl, paddingBottom: spacing.giant }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl }}>
        <Text accessibilityRole="header" style={[typography.title1, { flex: 1, color: colors.heading }]}>
          {T.title}
        </Text>
        {unreadOf('all') > 0 && (
          <Pressable
            onPress={() => {
              tap();
              markAllNotificationsRead(all);
            }}
            accessibilityRole="button"
            accessibilityLabel={T.markAll}
            hitSlop={8}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: colors.selected,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Icon name="checkmark-done" size={22} color={colors.selectedText} />
          </Pressable>
        )}
      </View>

      {/* Filtri per tipo, con le non lette. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xl }}>
        {(['all', ...NOTIFICATION_KINDS] as const).map((k) => {
          const on = k === kind;
          const n = unreadOf(k);
          const label = k === 'all' ? T.all : T.kinds[k];
          return (
            <Pressable
              key={k}
              onPress={() => {
                tap();
                setKind(k);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={n ? `${label}, ${n}` : label}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                height: 40,
                paddingHorizontal: spacing.md,
                borderRadius: radius.lg,
                borderWidth: 2,
                borderBottomWidth: pressed ? 2 : 4,
                borderColor: on ? colors.accent : colors.border,
                backgroundColor: on ? colors.selected : colors.surface,
              })}
            >
              {k !== 'all' && <Icon name={LOOK[k].icon} size={16} color={on ? colors.selectedText : colors.textSecondary} />}
              <Text style={[typography.callout, { fontWeight: '700', color: on ? colors.selectedText : colors.textSecondary }]}>{label}</Text>
              {n > 0 && (
                <View style={{ minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{n}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ gap: spacing.xl, paddingHorizontal: spacing.xl }}>
        {list.length === 0 ? (
          <EmptyState icon="notifications-outline" message={kind === 'all' ? T.empty : T.emptyKind} />
        ) : (
          <>
            {fresh.length > 0 && <Group title={T.fresh} items={fresh} />}
            {earlier.length > 0 && <Group title={T.earlier} items={earlier} />}
          </>
        )}
      </View>
    </ScrollView>
  );
}

function Group({ title, items }: { title: string; items: AppNotification[] }) {
  const { colors, typography, spacing, radius } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text accessibilityRole="header" style={[typography.overline, { color: colors.textSecondary, marginLeft: spacing.xs }]}>
        {title}
      </Text>
      <View style={{ borderRadius: radius.xl, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' }}>
        {items.map((n, i) => (
          <Row key={n.id} n={n} first={i === 0} />
        ))}
      </View>
    </View>
  );
}

/** Titolo e testo della notifica, secondo il tipo. */
function textsOf(n: AppNotification): [string, string] {
  const T = t.notif;
  const name = n.personId ? nameOf(n.personId) : '';
  switch (n.kind) {
    case 'message':
      return [T.message(name), n.text ?? T.messageMedia];
    case 'appointment':
      return n.agenda ? [T.appointment(n.agenda.title), T.appointmentWhen(n.agenda.dayOffset, n.agenda.start)] : [T.kinds.appointment, ''];
    case 'friend':
      return [T.friend(name), T.friendBody];
    case 'payment':
      return [T.payment, T.paymentBody];
    case 'news':
      return [n.news?.title ?? T.kinds.news, n.news?.body ?? ''];
  }
}

function open(n: AppNotification) {
  markNotificationRead(n);
  if (n.kind === 'message' && n.threadId) router.push({ pathname: '/chat/[id]', params: { id: n.threadId } });
  else if (n.kind === 'appointment') router.navigate('/agenda');
  else if (n.kind === 'friend') router.push({ pathname: '/amici', params: { tab: 'requests' } });
}

function Row({ n, first }: { n: AppNotification; first: boolean }) {
  const { colors, typography, spacing, radius } = useTheme();
  const [title, body] = textsOf(n);
  const look = LOOK[n.kind];
  const tint = colors.tints[look.tint];
  return (
    <View style={{ borderTopWidth: first ? 0 : 2, borderTopColor: colors.border, backgroundColor: n.read ? 'transparent' : colors.selected + '66' }}>
      <Pressable
        onPress={() => {
          tap();
          open(n);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${body}. ${ago(n.at)}${n.read ? '' : `, ${t.notif.unreadA11y}`}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
          backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
        })}
      >
        {/* Persona con il segno del tipo, oppure l'icona del tipo nel suo colore. */}
        {n.personId ? (
          <View>
            <PersonAvatar personId={n.personId} size={44} />
            <View
              style={{
                position: 'absolute',
                right: -4,
                bottom: -4,
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: tint.bg,
                borderWidth: 2,
                borderColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={look.icon} size={12} color={tint.fg} />
            </View>
          </View>
        ) : (
          <View style={{ width: 44, height: 44, borderRadius: radius.lg, backgroundColor: tint.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={look.icon} size={22} color={tint.fg} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
            <Text style={[typography.headline, { flex: 1, color: colors.text }]} numberOfLines={2}>
              {title}
            </Text>
            <Text style={[typography.caption, { color: colors.textTertiary }]}>{ago(n.at)}</Text>
          </View>
          {!!body && (
            <Text style={[typography.callout, { color: colors.textSecondary }]} numberOfLines={n.kind === 'news' ? undefined : 2}>
              {body}
            </Text>
          )}
        </View>
        {!n.read && <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: colors.accent }} />}
      </Pressable>
      {/* Fuori dalla riga: sul web un pulsante non può stare dentro un altro. */}
      {n.kind === 'friend' && n.personId && <Answer personId={n.personId} />}
    </View>
  );
}

/** Accetta / Rifiuta direttamente dalla notifica. */
function Answer({ personId }: { personId: string }) {
  const { colors, typography, spacing, radius } = useTheme();
  const btn = (label: string, primary: boolean, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: 36,
        paddingHorizontal: spacing.md,
        borderRadius: radius.lg,
        justifyContent: 'center',
        borderWidth: 2,
        borderBottomWidth: pressed ? 2 : 4,
        borderColor: primary ? colors.accentPressed : colors.border,
        backgroundColor: primary ? colors.accent : colors.surface,
      })}
    >
      <Text style={[typography.callout, { fontWeight: '700', color: primary ? colors.onAccent : colors.textSecondary }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: -spacing.xs, paddingBottom: spacing.md, paddingLeft: spacing.lg + 44 + spacing.md }}>
      {btn(t.notif.accept, true, () => {
        success();
        acceptRequest(personId);
      })}
      {btn(t.notif.decline, false, () => {
        tap();
        declineRequest(personId);
      })}
    </View>
  );
}
