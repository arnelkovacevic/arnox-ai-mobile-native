/** @jest-environment node */
import { conversationToMarkdown } from '@/chat/export';

describe('conversationToMarkdown', () => {
  it('pravi naslov i odjeljke po ulozi, preskače prazne poruke', () => {
    const md = conversationToMarkdown(
      'Test',
      [
        { role: 'user', content: 'zdravo' },
        { role: 'bot', content: '   ' },
        { role: 'bot', content: 'bok' },
      ],
      { user: 'Ti', assistant: 'AI' }
    );
    expect(md).toBe('# Test\n\n## Ti\n\nzdravo\n\n## AI\n\nbok\n');
  });

  it('prazan naslov dobija zamjenu', () => {
    expect(conversationToMarkdown('  ', [], { user: 'U', assistant: 'A' })).toBe('# Razgovor\n');
  });
});
