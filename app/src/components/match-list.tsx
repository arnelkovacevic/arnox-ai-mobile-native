// Lista utakmica (po uzoru na prikaz rezultata u ChatGPT-u): po red za svaku utakmicu,
// domaći tim lijevo, status u sredini, gosti desno. Značka tima je skraćenica (logotipi nisu u aplikaciji).
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Radius, Type, type Palette } from '@/constants/tokens';
import { teamInitials, type MatchListItem } from '@/chat/match-card';
import { useTheme } from '@/theme/theme';

export function MatchList({ items }: { items: MatchListItem[] }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View style={styles.card}>
      {items.map(({ match, status }, i) => {
        const middle = status ?? match.date;
        return (
          <View key={`${match.home}-${match.away}-${i}`} style={[styles.row, i > 0 && styles.rowBorder]}>
            <TeamSide name={match.home} score={match.homeScore} styles={styles} />
            <View style={styles.middle}>
              {middle ? <Text style={styles.status}>{middle}</Text> : null}
              {match.competition ? <Text style={styles.competition}>{match.competition}</Text> : null}
            </View>
            <TeamSide name={match.away} score={match.awayScore} styles={styles} />
          </View>
        );
      })}
    </View>
  );
}

function TeamSide({ name, score, styles }: { name: string; score: number; styles: Styles }) {
  return (
    <View style={styles.side}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{teamInitials(name)}</Text>
      </View>
      <Text style={styles.score}>{score}</Text>
      <Text style={styles.teamName} numberOfLines={2}>
        {name}
      </Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(c: Palette) {
  return StyleSheet.create({
    card: {
      marginVertical: 8,
      borderRadius: Radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.surfaceHigh,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: 10,
    },
    rowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: c.surfaceHigh,
    },
    side: {
      flex: 1,
      alignItems: 'center',
      gap: 4,
    },
    badge: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: c.surfaceHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: {
      color: c.text,
      fontSize: 13,
      fontWeight: '700',
    },
    score: {
      color: c.text,
      fontSize: 22,
      fontWeight: '600',
    },
    teamName: {
      color: c.text,
      fontSize: Type.small,
      lineHeight: 17,
      textAlign: 'center',
    },
    middle: {
      width: 84,
      alignItems: 'center',
      gap: 2,
    },
    status: {
      color: c.text,
      fontSize: Type.small,
      fontWeight: '700',
      textAlign: 'center',
    },
    competition: {
      color: c.textSecondary,
      fontSize: 11,
      textAlign: 'center',
    },
  });
}
