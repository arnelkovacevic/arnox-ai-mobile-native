// Ikona izvora: favicon sa servera, a dok nema ikone (ili ako ne uspije), prvo slovo domene.
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { fetchSourceIcon } from '@/api/favicon';
import { useTheme } from '@/theme/theme';

// Prvo slovo domene bez "www.", velikim slovom.
export function initialOf(domain: string): string {
  return domain.replace(/^www\./, '').charAt(0).toUpperCase() || '?';
}

interface Props {
  domain: string;
  size: number;
  // Tanak prsten u boji pozadine (za preklopljene krugove).
  ring?: boolean;
}

export function SourceIcon({ domain, size, ring = false }: Props) {
  const { colors } = useTheme();
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchSourceIcon(domain).then((data) => {
      if (alive) setUri(data);
    });
    return () => {
      alive = false;
    };
  }, [domain]);

  const shape = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: colors.surfaceHigh,
    borderWidth: ring ? 1.5 : 0,
    borderColor: colors.bg,
  };

  if (uri) {
    return <Image source={{ uri }} style={[styles.base, shape]} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[styles.base, styles.center, shape]}>
      <Text style={[styles.letter, { color: colors.text, fontSize: Math.round(size * 0.5) }]}>{initialOf(domain)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    fontWeight: '700',
  },
});
