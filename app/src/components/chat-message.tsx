// Jedna poruka. Korisnik: zaobljeni mjehur desno. Bot: markdown tekst lijevo (kao u ChatGPT aplikaciji).
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Radius, Type, type Palette } from '@/constants/tokens';
import type { Message } from '@/utils/interfaces';
import { useTheme } from '@/theme/theme';
import { Markdown } from '@/components/markdown';

interface Props {
  message: Message;
}

function ChatMessageBase({ message }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (message.role === 'user') {
    return (
      <View style={styles.userRow}>
        <View style={styles.userBubble}>
          <Text selectable style={styles.userText}>
            {message.content}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.botRow}>
      <Markdown text={message.content} />
    </View>
  );
}

export const ChatMessage = memo(ChatMessageBase);

function makeStyles(c: Palette) {
  return StyleSheet.create({
    userRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      paddingHorizontal: 16,
      marginVertical: 6,
    },
    userBubble: {
      maxWidth: '82%',
      backgroundColor: c.bubble,
      borderRadius: Radius.card,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    userText: {
      color: c.bubbleText,
      fontSize: Type.body,
      lineHeight: 22,
    },
    botRow: {
      paddingHorizontal: 20,
      marginVertical: 8,
    },
  });
}
