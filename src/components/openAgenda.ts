import { router } from 'expo-router';
import type { Occurrence } from '../state/agenda';

let request = 0;

export function openAgenda(item: Occurrence, fromSearch = false) {
  const href = {
    pathname: '/agenda' as const,
    params: { date: item.date, event: item.id, request: String(++request) },
  };
  if (fromSearch && router.canGoBack()) router.dismissTo(href);
  else router.navigate(href);
}
