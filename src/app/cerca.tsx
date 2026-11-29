import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { openAgenda } from '../components/openAgenda';
import { Button, EmptyState, Screen, TextField } from '../components/ui';
import { locale, t } from '../i18n';
import { deadlineOccurrences, fromYmd, useAgenda } from '../state/agenda';
import { useCourses } from '../state/courses';
import { NO_SUBJECT, sheetsOf, useSheets } from '../state/notebooks';
import { useSubjects } from '../state/subjects';
import { useTheme } from '../theme';

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase(locale).trim();
}

type Result = { id: string; title: string; detail?: string; open: () => void };

export default function Cerca() {
  const { colors, spacing, typography, radius } = useTheme();
  const [query, setQuery] = useState('');
  const subjects = useSubjects();
  const sheets = useSheets();
  const agenda = useAgenda();
  const courses = useCourses();
  const labels = t.studyFlow;
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  const matches = (...fields: (string | undefined)[]) => {
    const text = normalize(fields.filter(Boolean).join(' '));
    return tokens.length > 0 && tokens.every((token) => text.includes(token));
  };

  const books = subjects.map((subject) => ({ subject, title: subject }));
  if (sheetsOf(sheets, NO_SUBJECT).length) books.push({ subject: NO_SUBJECT, title: t.activitiesHub.otherSheets });
  const groups: { label: string; rows: Result[] }[] = [
    {
      label: labels.books,
      rows: books.filter((book) => matches(book.title)).map((book) => ({
        id: book.subject, title: book.title,
        open: () => router.push({ pathname: '/quaderno/[name]', params: { name: book.subject } }),
      })),
    },
    {
      label: labels.deadlines,
      rows: deadlineOccurrences(agenda).filter((item) => matches(item.title, item.subject)).map((item) => ({
        id: item.id, title: item.title,
        detail: [item.subject, fromYmd(item.date).toLocaleDateString(locale)].filter(Boolean).join(' · '),
        open: () => openAgenda(item, true),
      })),
    },
    {
      label: labels.courses,
      rows: courses.filter((course) => matches(course.name, course.code)).map((course) => ({
        id: course.code, title: course.name, detail: course.code,
        open: () => router.push({ pathname: '/classe/[id]/[corso]', params: { id: course.classId, corso: course.code } }),
      })),
    },
  ];

  return (
    <Screen header={<Button title={t.onb.back} iconBefore="chevron-back" appearance="subtle" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} />}>
      <Text accessibilityRole="header" style={[typography.title1, { color: colors.heading }]}>{labels.search}</Text>
      <TextField label={labels.searchHint} value={query} onChangeText={setQuery} returnKeyType="search" autoCorrect={false} />
      {tokens.length > 0 && groups.every((group) => group.rows.length === 0) && <EmptyState icon="search-outline" message={labels.noResults} />}
      {groups.map(({ label, rows }) => rows.length > 0 && (
        <View key={label} style={{ gap: spacing.xs }}>
          <Text accessibilityRole="header" style={[typography.title2, { color: colors.heading }]}>{label}</Text>
          {rows.map((row) => (
            <Pressable
              key={row.id}
              onPress={row.open}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 44, padding: spacing.md, justifyContent: 'center', borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceMuted : colors.surface })}
            >
              <Text style={[typography.headline, { color: colors.text }]}>{row.title}</Text>
              {row.detail && <Text style={[typography.caption, { color: colors.textSecondary }]}>{row.detail}</Text>}
            </Pressable>
          ))}
        </View>
      ))}
    </Screen>
  );
}
