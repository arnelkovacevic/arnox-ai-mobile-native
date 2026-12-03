// Lažna Ollama za testove: vraća fiksne odgovore na /api/version, /api/tags i /api/show.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type FakeMode =
  | 'ok'
  | 'down'
  | 'show-fails'
  | 'chat-ok'
  | 'chat-missing'
  | 'chat-hang'
  | 'chat-error'
  | 'tools-calc'
  | 'tools-unknown'
  | 'tools-loop'
  | 'tools-confirm'
  | 'tools-dup'
  | 'tools-web-cited'
  | 'tools-web-uncited'
  | 'tools-web-none'
  | 'tools-web-bad-cite'
  | 'claims-search'
  | 'tools-calendar-create'
  | 'claims-calendar-no-call'
  | 'tools-calendar-claim-after-now'
  | 'tools-text'
  | 'tools-text-unknown'
  | 'tools-text-now'
  | 'think-ok';

export interface FakeOllama {
  url: string;
  paths: string[];
  chatBodies: unknown[];
  chatAborted: number;
  setMode(mode: FakeMode): void;
  close(): Promise<void>;
}

const CAPABILITIES: Record<string, string[]> = {
  'alfa:1b': ['completion', 'tools', 'thinking'],
  'beta:2b': ['completion', 'vision'],
};

export async function startFakeOllama(): Promise<FakeOllama> {
  let mode: FakeMode = 'ok';
  const paths: string[] = [];
  const chatBodies: unknown[] = [];
  const state = { chatAborted: 0 };

  const server: Server = createServer((req, res) => {
    paths.push(req.url ?? '');
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (req.url === '/api/chat' && req.method === 'POST') {
      if (mode === 'down') {
        req.resume();
        res.socket?.destroy();
        return;
      }
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const parsedBody = JSON.parse(raw || '{}') as { messages?: { role: string }[] };
        chatBodies.push(parsedBody);
        const lastRole = parsedBody.messages?.[parsedBody.messages.length - 1]?.role;
        // Simulacija poziva alata: tools-* modovi.
        // Bez alata u zahtjevu, model ne može da pozove alat (kao prava Ollama).
        if (mode.startsWith('tools-') && !Array.isArray((parsedBody as { tools?: unknown }).tools)) {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.end(JSON.stringify({ message: { role: 'assistant', content: 'Nemam alate.' }, done: true, eval_count: 1 }) + '\n');
          return;
        }
        if (mode.startsWith('tools-')) {
          const toolCall = (name: string, args: unknown) => {
            res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
            res.end(
              JSON.stringify({
                message: { role: 'assistant', content: '', tool_calls: [{ function: { name, arguments: args } }] },
                done: true,
                eval_count: 1,
              }) + '\n'
            );
          };
          const text = (content: string) => {
            res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
            res.end(
              [
                JSON.stringify({ message: { role: 'assistant', content }, done: false }),
                JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, eval_count: 2 }),
              ].join('\n') + '\n'
            );
          };
          if (mode === 'tools-calc') return lastRole === 'tool' ? text('Rezultat je 391.') : toolCall('calc', { expression: '17 * 23' });
          if (mode === 'tools-unknown') return lastRole === 'tool' ? text('Nema alata.') : toolCall('nope', {});
          if (mode === 'tools-loop') return toolCall('now', {});
          if (mode === 'tools-confirm') return lastRole === 'tool' ? text('Gotovo.') : toolCall('danger', { note: 'x' });
          if (mode === 'tools-dup') return toolCall('calc', { expression: '17 * 23' });
          // Pretraga: prvo poziv web_search, pa odgovor (sa citatom, bez citata, ili priznanje).
          if (mode === 'tools-web-cited') return lastRole === 'tool' ? text('Inter je pobijedio 2:1 [1].') : toolCall('web_search', { query: 'Inter Serie A' });
          if (mode === 'tools-web-uncited') return lastRole === 'tool' ? text('Inter je pobijedio 2:1.') : toolCall('web_search', { query: 'Inter Serie A' });
          if (mode === 'tools-web-none') return lastRole === 'tool' ? text('Nisam pronašao potvrdu u izvorima.') : toolCall('web_search', { query: 'Inter Serie A' });
          // Izmišljen izvor: model navodi [3] kad pretraga ima samo jedan izvor.
          if (mode === 'tools-web-bad-cite') return lastRole === 'tool' ? text('Inter je pobijedio 2:1 [3].') : toolCall('web_search', { query: 'Inter Serie A' });
          if (mode === 'tools-text') return lastRole === 'tool' ? text('Rezultat je 391.') : text('```json\n{"name":"calc","arguments":{"expression":"17 * 23"}}\n```');
          if (mode === 'tools-text-unknown') return text('{"name":"rm","arguments":{"path":"/"}}');
          if (mode === 'tools-text-now') return text('{"name":"now","arguments":{}}');
          // Kalendar: model stvarno pozove create_event i potvrdi tekstom na kraju.
          if (mode === 'tools-calendar-create') return lastRole === 'tool' ? text('Ho creato l\'evento per oggi alle 15:00.') : toolCall('create_event', { title: 'Chiamare il dottore', start: '2026-12-03T15:00:00+01:00', end: '2026-12-03T15:30:00+01:00' });
          // Model prvo pozove 'now' (verifiedByTool=true preko holdText logike), pa poslije TVRDI upis bez poziva create_event.
          if (mode === 'tools-calendar-claim-after-now') return lastRole === 'tool' ? text("Ho creato l'evento per oggi alle 8:45.") : toolCall('now', {});
        }
        // Model tvrdi da je upisao događaj u kalendar, a nikad nije pozvao create_event.
        if (mode === 'claims-calendar-no-call') {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.end(JSON.stringify({ message: { role: 'assistant', content: "Ho creato l'evento per oggi alle 8:45." }, done: true, eval_count: 2 }) + '\n');
          return;
        }
        // Model tvrdi da je pretražio web, a nije pozvao alat.
        if (mode === 'claims-search') {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.end(JSON.stringify({ message: { role: 'assistant', content: 'Pretražio sam web i adresa je Piazzale Europa, 40.' }, done: true, eval_count: 2 }) + '\n');
          return;
        }
        if (mode === 'chat-missing') return send(404, { error: "model 'x' not found" });
        if (mode === 'chat-error') return send(500, { error: 'boom' });
        if (mode === 'chat-hang') {
          // Nikad ne završava; bilježimo prekid.
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.write(JSON.stringify({ message: { content: 'Zdra' }, done: false }) + '\n');
          req.on('close', () => {
            state.chatAborted += 1;
          });
          return;
        }
        // think-ok: razmišljanje u posebnim chunkovima, zatim odgovor.
        if (mode === 'think-ok') {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.end(
            [
              JSON.stringify({ message: { role: 'assistant', content: '', thinking: 'Razmi' }, done: false }),
              JSON.stringify({ message: { role: 'assistant', content: '', thinking: 'šljam' }, done: false }),
              JSON.stringify({ message: { role: 'assistant', content: 'Zdravo' }, done: false }),
              JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, eval_count: 2 }),
            ].join('\n') + '\n'
          );
          return;
        }
        // chat-ok (podrazumijevano za streaming): NDJSON s tokenima razdvojenim u chunkove.
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        const lines = [
          JSON.stringify({ message: { content: 'Zdra' }, done: false }),
          JSON.stringify({ message: { content: 'vo' }, done: false }),
          JSON.stringify({ message: { content: '' }, done: true, total_duration: 5000000, prompt_eval_count: 7, eval_count: 2 }),
        ].join('\n') + '\n';
        // Dijelimo na dva dijela da test provjeri spajanje redova preko chunkova.
        const mid = Math.floor(lines.length / 2);
        res.write(lines.slice(0, mid));
        setTimeout(() => res.end(lines.slice(mid)), 5);
      });
      return;
    }
    if (mode === 'down') {
      req.resume();
      res.socket?.destroy();
      return;
    }

    if (req.url === '/api/version' && req.method === 'GET') {
      return send(200, { version: '0.0.0-test' });
    }
    if (req.url === '/api/tags' && req.method === 'GET') {
      return send(200, {
        models: [
          { name: 'alfa:1b', details: { parameter_size: '1B', quantization_level: 'Q4_K_M' } },
          { name: 'beta:2b', details: { parameter_size: '2B', quantization_level: 'Q8_0' } },
        ],
      });
    }
    if (req.url === '/api/show' && req.method === 'POST') {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        if (mode === 'show-fails') return send(500, { error: 'boom' });
        const model = (JSON.parse(raw || '{}') as { model?: string }).model ?? '';
        if (!(model in CAPABILITIES)) return send(404, { error: 'model not found' });
        // Kao prava Ollama: uz sposobnosti stižu i template, modelfile i parametri (ne smiju ići klijentu).
        return send(200, {
          capabilities: CAPABILITIES[model],
          details: { family: 'alfa', parameter_size: '1B', quantization_level: 'Q4_K_M' },
          model_info: { 'alfa.context_length': 8192, 'general.architecture': 'alfa' },
          template: 'TAJNI_TEMPLATE',
          modelfile: 'TAJNI_MODELFILE',
          parameters: 'TAJNI_PARAMS',
        });
      });
      return;
    }
    send(404, { error: 'not found' });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    paths,
    chatBodies,
    get chatAborted() {
      return state.chatAborted;
    },
    setMode(next) {
      mode = next;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
