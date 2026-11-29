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
  | 'tools-confirm';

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
        return send(200, { capabilities: CAPABILITIES[model] });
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
