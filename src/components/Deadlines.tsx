import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { locale, t } from '../i18n';
import { addDaysYmd, deadlineOccurrences, fromYmd, isDeadlineComplete, setDeadlineComplete, useAgenda, ymd, type Occurrence } from '../state/agenda';
import { useTheme } from '../theme';
import { Icon } from './icons';
import { openAgenda } from './openAgenda';
import { EmptyState } from './ui';
import { showUndo } from './UndoToast';

export function Deadlines() {
  const agenda = useAgenda();
  const { colors, typography, spacing } = useTheme();
  const [subject, setSubject] = useState<string>();
  const [moving, setMoving] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const reduced = useReducedMotion();
  useEffect(() => {
    const activeTimers = timers.current;
    return () => activeTimers.forEach(clearTimeout);
  }, []);
  const toggle = (item: Occurrence, complete: boolean) => {
    if (complete && !reduced) {
      setMoving((current) => new Set([...current, item.id]));
      clearTimeout(timers.current.get(item.id));
      const timer = setTimeout(() => {
        timers.current.delete(item.id);
        setMoving((current) => new Set([...current].filter((id) => id !== item.id)));
      }, 260);
      timers.current.set(item.id, timer);
    }
    setDeadlineComplete(item, complete);
    showUndo(complete ? t.studyFlow.completedMessage : t.studyFlow.reopenedMessage, () => setDeadlineComplete(item, !complete));
  };
  const labels = t.studyFlow;
  const deadlines = deadlineOccurrences(agenda);
  const subjects = [...new Set(deadlines.flatMap((item) => item.subject ? [item.subject] : []))].sort((a, b) => a.localeCompare(b, locale));
  const activeSubject = subject && subjects.includes(subject) ? subject : undefined;
  const now = new Date();
  const today = ymd(now);
  const endOfWeek = addDaysYmd(today, 6 - ((now.getDay() + 6) % 7));
  const groups = { overdue: [], today: [], week: [], later: [], completed: [] } as Record<'overdue' | 'today' | 'week' | 'later' | 'completed', Occurrence[]>;

  for (const item of deadlines) {
    if (activeSubject && item.subject !== activeSubject) continue;
    const group = isDeadlineComplete(item) && !moving.has(item.id) ? 'completed'
      : item.date < today ? 'overdue'
      : item.date === today ? 'today'
      : item.date <= endOfWeek ? 'week' : 'later';
    groups[group].push(item);
  }

  return (
    <View style={{ gap: spacing.md }}>
      {subjects.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {[undefined, ...subjects].map((name) => {
            const selected = name === activeSubject;
            return (
              <Pressable
                key={name ?? ''}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setSubject(name)}
                style={{ minHeight: 44, maxWidth: '100%', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: 12, backgroundColor: selected ? colors.selected : colors.surfaceMuted }}
              >
                <Text style={[typography.callout, { color: selected ? colors.selectedText : colors.text }]}>{name ?? labels.allSubjects}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {!deadlines.length && <EmptyState icon="flag" message={labels.noDeadlines} />}
      {(Object.keys(groups) as (keyof typeof groups)[]).map((group) => groups[group].length > 0 && (
        <View key={group} style={{ gap: spacing.xs }}>
          <Text accessibilityRole="header" style={[typography.title2, { color: group === 'overdue' ? colors.danger : colors.heading }]}>{labels[group]}</Text>
          {groups[group].map((item) => <DeadlineRow key={item.id} item={item} reduced={reduced} pending={moving.has(item.id) && isDeadlineComplete(item)} onToggle={toggle} />)}
        </View>
      ))}
    </View>
  );
}

function DeadlineRow({ item, reduced, pending, onToggle }: { item: Occurrence; reduced: boolean; pending: boolean; onToggle: (item: Occurrence, complete: boolean) => void }) {
  const { colors, typography, spacing, radius } = useTheme();
  const checked = isDeadlineComplete(item);
  const toggleLabel = checked ? t.studyFlow.reopen : t.studyFlow.complete;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, backgroundColor: checked ? colors.selected : colors.surface }}>
      <Pressable onPress={() => openAgenda(item)} accessibilityRole="button" style={{ flex: 1, minHeight: 44, justifyContent: 'center', padding: spacing.sm }}>
        <Text style={[typography.headline, { color: colors.text }]}>{item.title}</Text>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>
          {[fromYmd(item.date).toLocaleDateString(locale, { day: 'numeric', month: 'short' }), item.start, item.subject].filter(Boolean).join(' · ')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="checkbox"
        aria-checked={checked}
        accessibilityState={{ checked, disabled: pending }}
        accessibilityLabel={`${toggleLabel} · ${item.title}`}
        disabled={pending}
        onPress={() => onToggle(item, !checked)}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Animated.View key={String(checked)} entering={reduced ? undefined : FadeIn.duration(160)}>
          {checked ? <Icon name="checkbox-outline" size={22} color={colors.selectedText} />
            : <View style={{ width: 20, height: 20, borderWidth: 2, borderRadius: radius.sm, borderColor: colors.textSecondary }} />}
        </Animated.View>
      </Pressable>
    </View>
  );
}
