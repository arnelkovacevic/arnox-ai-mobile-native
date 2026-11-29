// Novi (prazan) chat. Chat se u bazi kreira tek kad se pošalje prva poruka.
import { ChatScreen } from '@/components/chat-screen';

export default function NewChatScreen() {
  return <ChatScreen chatId={null} />;
}
