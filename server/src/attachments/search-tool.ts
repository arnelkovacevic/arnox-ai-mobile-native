// Alat search_attachment: traži u prilozima razgovora. Rezultat je PODATAK (dijelovi sa stranicom ili redom).
import type { Tool, ToolResult } from '../tools/registry.js';
import type { AttachmentStore } from './store.js';

export const ATTACHMENT_RESULT_MAX_CHARS = 4000;
const TOP_K_MAX = 5;

export function createSearchAttachmentTool(
  store: AttachmentStore,
  ownerId: number,
  attachmentIds: number[],
  log: (line: string) => void
): Tool {
  return {
    name: 'search_attachment',
    description:
      'Pretraži priloge (PDF, CSV, XLSX) ovog razgovora po riječima. Vraća dijelove sa oznakom stranice (str. N), reda (red N) ili lista. ' +
      'Odgovaraj iz dijelova i navedi stranicu ili red. Ako nema poklapanja, reci da nisi našao odgovor u prilogu.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Ključne riječi za pretragu' },
        attachment_id: { type: 'integer', description: 'Opciono: jedan prilog' },
        top_k: { type: 'integer', description: 'Broj dijelova (najviše 5)' },
      },
      required: ['query'],
    },
    readOnly: true,
    requiresConfirmation: false,
    run(args): ToolResult {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (query.length === 0 || query.length > 200) return { ok: false, error: 'Argument "query" mora biti tekst (1 do 200 znakova).' };
      const topK = Math.min(TOP_K_MAX, Math.max(1, Number.isInteger(args.top_k) ? (args.top_k as number) : TOP_K_MAX));
      // Model ponekad izmisli id (npr. "None"). Tada se ne prekida pretraga: traži se kroz sve priloge razgovora.
      let ids = attachmentIds;
      let idNote: string | undefined;
      if (args.attachment_id !== undefined) {
        const one = Number(args.attachment_id);
        if (attachmentIds.includes(one)) ids = [one];
        else idNote = 'attachment_id nije prilog ovog razgovora; pretraga je kroz sve priloge.';
      }
      if (ids.length === 0) return { ok: true, result: { results: [], note: 'Razgovor nema priloga.' } };
      const hits = store.search(ownerId, ids, query, topK);
      log(`ATTACH search hits=${hits.length}`);
      if (hits.length === 0) {
        return { ok: true, result: { results: [], note: 'Nema poklapanja u prilozima.', ...(idNote ? { napomena: idNote } : {}) } };
      }
      let used = 0;
      const results: { n: number; prilog: string; mjesto: string; tekst: string }[] = [];
      hits.forEach((h, i) => {
        const room = ATTACHMENT_RESULT_MAX_CHARS - used;
        if (room <= 0) return;
        const text = h.text.slice(0, room);
        used += text.length;
        results.push({ n: i + 1, prilog: h.attachmentName, mjesto: h.locator, tekst: text });
      });
      return { ok: true, result: { results, ...(idNote ? { napomena: idNote } : {}) } };
    },
  };
}
