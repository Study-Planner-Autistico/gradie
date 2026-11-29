// Centro notifiche (dec. 43, 231): messaggi, appuntamenti, richieste d'amicizia, pagamento dell'abbonamento e news.
// Messaggi e richieste vengono dai loro stati, così restano allineati (leggere la chat la segna letta anche qui);
// gli altri sono dimostrativi (demo.ts). Stato solo in memoria: nessun backend (dec. 53).
import { useSyncExternalStore } from 'react';
import { demoAgenda, demoNotifications } from '../data/demo';
import { locale } from '../i18n';
import { incomingOf, useFriends } from './friends';
import { lastOf, markRead as markThreadRead, useThreads } from './messages';

export type NotificationKind = 'message' | 'appointment' | 'friend' | 'payment' | 'news';
export const NOTIFICATION_KINDS: NotificationKind[] = ['message', 'appointment', 'friend', 'payment', 'news'];

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  /** Quando è arrivata (ms). */
  at: number;
  read: boolean;
  /** Persona (messaggi e richieste). */
  personId?: string;
  /** Chat da aprire (messaggi). */
  threadId?: string;
  /** Ultimo messaggio, se è testo. */
  text?: string;
  /** Impegno dell'Agenda (appuntamenti). */
  agenda?: { title: string; start?: string; dayOffset: number };
  /** Titolo e testo della news. */
  news?: { title: string; body: string };
};

type State = { read: string[] };
const loadedAt = Date.now();
let state: State = { read: ['n-pay', 'n-news2'] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const useLocal = () => useSyncExternalStore(subscribe, () => state);

/** Tutte le notifiche, dalla più recente. */
export function useNotifications(): AppNotification[] {
  const local = useLocal();
  const threads = useThreads();
  const friends = useFriends();
  const en = locale === 'en-US';

  const messages: AppNotification[] = threads
    .filter((th) => th.unread > 0 && !th.muted && !th.archived)
    .map((th) => {
      const last = lastOf(th);
      return { id: `msg-${th.id}`, kind: 'message', at: last?.at ?? loadedAt, read: false, personId: th.personId, threadId: th.id, text: last?.text };
    });
  const requests: AppNotification[] = incomingOf(friends).map((p, i) => ({
    id: `req-${p.id}`,
    kind: 'friend',
    at: loadedAt - (40 + i * 90) * 60_000,
    read: local.read.includes(`req-${p.id}`),
    personId: p.id,
  }));
  const others: AppNotification[] = demoNotifications.map((n) => {
    const base = { id: n.id, kind: n.kind, at: loadedAt - n.minutesAgo * 60_000, read: local.read.includes(n.id) };
    if (n.kind === 'appointment') {
      const a = demoAgenda.find((x) => x.id === n.agendaId);
      return { ...base, agenda: a && { title: a.title, start: a.start, dayOffset: a.dayOffset } };
    }
    if (n.kind === 'news') return { ...base, news: en ? n.en : n.it };
    return base;
  });

  return [...messages, ...requests, ...others].sort((a, b) => b.at - a.at);
}

export const useUnreadNotifications = () => useNotifications().filter((n) => !n.read).length;

export function markNotificationRead(n: AppNotification) {
  if (n.threadId) markThreadRead(n.threadId);
  if (n.read || state.read.includes(n.id)) return;
  state = { ...state, read: [...state.read, n.id] };
  emit();
}

export function markAllNotificationsRead(list: AppNotification[]) {
  list.filter((n) => n.threadId && !n.read).forEach((n) => markThreadRead(n.threadId!));
  state = { ...state, read: [...new Set([...state.read, ...list.map((n) => n.id)])] };
  emit();
}
