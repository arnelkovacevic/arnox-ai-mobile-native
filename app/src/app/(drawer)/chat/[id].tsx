// Postojeći chat po ID-u. Neispravan ID se tretira kao novi chat.
import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '@/components/chat-screen';

export default function ChatRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const numeric = Number(id);
  const chatId = Number.isInteger(numeric) && numeric > 0 ? numeric : null;
  return <ChatScreen chatId={chatId} />;
}
