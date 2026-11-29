// Izvoz razgovora u Markdown (čista logika, testira se).
import type { Message } from '@/utils/interfaces';

export function conversationToMarkdown(title: string, messages: Message[], labels: { user: string; assistant: string }): string {
  const lines: string[] = [`# ${title.trim() || 'Razgovor'}`, ''];
  for (const m of messages) {
    if (!m.content.trim()) continue;
    lines.push(`## ${m.role === 'user' ? labels.user : labels.assistant}`, '', m.content.trim(), '');
  }
  return lines.join('\n');
}
