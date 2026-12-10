// Kartica rezultata utakmice (po uzoru na prikaz u ChatGPT-u): naslov, oznaka pobjede, veliki rezultat,
// strijelci i podaci o utakmici.
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { winnerOf, type MatchData } from '@/chat/match-card';
import { useTheme } from '@/theme/theme';

const WIN = '#34C759';

export function MatchCard({ match }: { match: MatchData }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const winner = winnerOf(match);
  const meta = [match.date, match.competition, match.round].filter(Boolean).join(' · ');

  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {match.home} {match.homeScore} – {match.awayScore} {match.away}
      </Text>
      {winner ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{t('matchWin', { team: winner })}</Text>
        </View>
      ) : (
        <View style={styles.badgeNeutral}>
          <Text style={styles.badgeNeutralText}>{t('matchDraw')}</Text>
        </View>
      )}
      <Text style={styles.score}>
        {match.homeScore}–{match.awayScore}
      </Text>
      {match.scorers.map((s) => (
        <Text key={s} style={styles.scorer}>
          {s}
        </Text>
      ))}
      {meta !== '' ? <Text style={styles.meta}>{meta}</Text> : null}
    </View>
  );
}

function makeStyles(c: Palette) {
  return StyleSheet.create({
    card: {
      alignItems: 'center',
      gap: 6,
      marginVertical: 8,
      paddingVertical: 16,
      paddingHorizontal: 14,
      borderRadius: Radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.surfaceHigh,
    },
    title: { color: c.text, fontSize: Type.body, fontWeight: '700', textAlign: 'center' },
    badge: { backgroundColor: 'rgba(52,199,89,0.14)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
    badgeText: { color: WIN, fontSize: 13, fontWeight: '600' },
    badgeNeutral: { backgroundColor: c.surfaceHigh, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
    badgeNeutralText: { color: c.textSecondary, fontSize: 13, fontWeight: '600' },
    score: { color: WIN, fontSize: 34, fontWeight: '700', marginVertical: 2 },
    scorer: { color: c.text, fontSize: 15 },
    meta: { color: c.textSecondary, fontSize: 13, marginTop: 4, textAlign: 'center' },
  });
}
