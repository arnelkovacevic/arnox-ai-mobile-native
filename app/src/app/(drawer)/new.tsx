// Novi (prazan) chat. Chat se u bazi kreira tek kad se pošalje prva poruka.
// Ako dolazi iz projekta (/new?project=ID), razgovor se pri kreiranju veže za taj projekat.
import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '@/components/chat-screen';

export default function NewChatScreen() {
  const { project } = useLocalSearchParams<{ project?: string }>();
  const parsed = project ? Number(project) : NaN;
  const projectId = Number.isFinite(parsed) ? parsed : null;
  // Ključ po projektu: promjena projekta (ili povratak na običan novi chat) pravi čist ekran.
  return <ChatScreen key={`new-${projectId ?? 'none'}`} chatId={null} projectId={projectId} />;
}
