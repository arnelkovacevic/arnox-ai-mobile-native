// HTTP aplikacija. Redoslijed provjera je fiksan:
// 1) preflight (OPTIONS), 2) rate limit po IP-u, 3) ruta i metoda, 4) veličina tijela (po ruti),
// 5) token, 6) handler rute. Logovi sadrže samo metodu, putanju, status i trajanje.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAuthorized } from './auth.js';
import { corsHeaders } from './cors.js';
import { API_VERSION, type ServerConfig } from './config.js';
import { RateLimiter } from './rate-limit.js';
import { OllamaHttpError, type OllamaClient } from './ollama.js';
import { validateChatBody, writeComment, writeSse } from './chat.js';

export interface AppDeps {
  config: ServerConfig;
  ollama: OllamaClient;
  log?: (line: string) => void;
  // Interval srca (ms) za SSE i najduže čekanje na sljedeći token (za testove se može skratiti).
  heartbeatMs?: number;
  idleTimeoutMs?: number;
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
};

const ROUTES: Record<string, { methods: string[]; limit: 'get' | 'chat' }> = {
  '/health': { methods: ['GET', 'HEAD'], limit: 'get' },
  '/models': { methods: ['GET', 'HEAD'], limit: 'get' },
  '/chat': { methods: ['POST'], limit: 'chat' },
};

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function reply(
  res: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {}
): number {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...SECURITY_HEADERS,
    ...extra,
  });
  res.end(JSON.stringify(body));
  return status;
}

// Čita tijelo do zadanog limita. Veće tijelo: greška sa statusom 413.
function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let tooLarge = false;
    req.on('data', (chunk: Buffer) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        reject(Object.assign(new Error('too_large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

export function createApp(deps: AppDeps): (req: IncomingMessage, res: ServerResponse) => void {
  const { config, ollama } = deps;
  const log = deps.log ?? (() => {});
  const heartbeatMs = deps.heartbeatMs ?? 15_000;
  const idleTimeoutMs = deps.idleTimeoutMs ?? 120_000;
  const limiter = new RateLimiter(config.rateLimitPerMinute);

  async function handleChat(req: IncomingMessage, res: ServerResponse, cors: Record<string, string>): Promise<number> {
    const contentType = (header(req, 'content-type') ?? '').toLowerCase();
    if (!contentType.startsWith('application/json')) {
      req.resume();
      return reply(res, 415, { error: 'unsupported_media_type' }, cors);
    }

    let raw: string;
    try {
      raw = await readBody(req, config.chatMaxBodyBytes);
    } catch (err) {
      if ((err as { status?: number }).status === 413) {
        return reply(res, 413, { error: 'payload_too_large' }, cors);
      }
      return reply(res, 400, { error: 'invalid_request' }, cors);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return reply(res, 400, { error: 'invalid_json' }, cors);
    }
    const check = validateChatBody(parsed);
    if (!check.ok) {
      // Odgovor sadrži samo naziv polja i razlog, nikad vrijednosti.
      return reply(res, 400, { error: 'invalid_request', field: check.field, reason: check.reason }, cors);
    }
    const body = check.value;

    // SSE: od ovog trenutka odgovor je tok događaja.
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Cache-Control': 'no-cache, no-transform',
      'Content-Type': 'text/event-stream; charset=utf-8',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...cors,
    });

    const controller = new AbortController();
    let finished = false;
    let timedOut = false;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const armIdle = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, idleTimeoutMs);
    };
    // Klijent je prekinuo vezu (Stop ili izlaz iz aplikacije): prekini i zahtjev prema Ollami.
    res.on('close', () => {
      if (!finished) controller.abort();
    });
    const heartbeat = setInterval(() => writeComment(res, 'ping'), heartbeatMs);

    try {
      armIdle();
      const stream = await ollama.chatStream(
        { model: body.model, messages: body.messages, options: body.options, think: body.think ?? false },
        controller.signal
      );
      const started = Date.now();
      for await (const chunk of stream) {
        armIdle();
        if (chunk.error) {
          writeSse(res, 'error', { code: 'ollama_error' });
          break;
        }
        const text = chunk.message?.content;
        if (text) writeSse(res, 'token', { text });
        if (chunk.done) {
          // Samo metrike, bez sadržaja.
          writeSse(res, 'done', {
            model: body.model,
            total_ms: Math.round((chunk.total_duration ?? Date.now() - started) / 1e6),
            prompt_tokens: chunk.prompt_eval_count ?? null,
            completion_tokens: chunk.eval_count ?? null,
          });
          break;
        }
      }
    } catch (err) {
      if (timedOut) {
        writeSse(res, 'error', { code: 'timeout' });
      } else if (controller.signal.aborted) {
        // Klijent je otišao; nema šta da se pošalje.
      } else if (err instanceof OllamaHttpError && err.status === 404) {
        writeSse(res, 'error', { code: 'model_not_found', params: { model: body.model } });
      } else {
        writeSse(res, 'error', { code: 'ollama_unavailable' });
      }
    } finally {
      finished = true;
      if (idle) clearTimeout(idle);
      clearInterval(heartbeat);
      controller.abort(); // zatvara tok prema Ollami ako je još otvoren
      res.end();
    }
    return 200;
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<number> {
    const method = req.method ?? 'GET';
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const cors = corsHeaders(header(req, 'origin'), config.corsOrigins);

    // 1) Preflight: dozvoljen samo za origin s liste.
    if (method === 'OPTIONS') {
      if (Object.keys(cors).length === 0) return reply(res, 403, { error: 'forbidden' });
      res.writeHead(204, { ...SECURITY_HEADERS, ...cors });
      res.end();
      return 204;
    }

    // 2) Rate limit po IP-u (prije tokena, da se ograniči i pogađanje).
    const ip = req.socket.remoteAddress ?? 'unknown';
    if (!limiter.hit(ip)) {
      req.resume();
      return reply(res, 429, { error: 'rate_limited' }, { 'Retry-After': '60', ...cors });
    }

    // 3) Ruta i metoda.
    const route = ROUTES[path];
    if (route && !route.methods.includes(method)) {
      req.resume();
      return reply(res, 405, { error: 'method_not_allowed' }, { Allow: route.methods.join(', '), ...cors });
    }

    // 4) Veličina tijela (samo za poznate rute, po ruti).
    const limit = route?.limit === 'chat' ? config.chatMaxBodyBytes : config.maxBodyBytes;
    const contentLength = Number(header(req, 'content-length') ?? '0');
    if (Number.isFinite(contentLength) && contentLength > limit) {
      req.resume();
      return reply(res, 413, { error: 'payload_too_large' }, cors);
    }

    // 5) Token za sve rute, uključujući nepoznate.
    if (!isAuthorized(header(req, 'authorization'), config.token)) {
      req.resume();
      return reply(res, 401, { error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer', ...cors });
    }

    // 6) Handleri.
    if (path === '/chat') return handleChat(req, res, cors);

    if (path === '/health') {
      let reachable = false;
      let version: string | null = null;
      try {
        version = await ollama.version();
        reachable = true;
      } catch {
        // Ollama nije dostupna; odgovor ostaje 200 sa reachable=false.
      }
      return reply(
        res,
        200,
        { status: 'ok', api_version: API_VERSION, ollama: { reachable, version } },
        cors
      );
    }

    if (path === '/models') {
      let list;
      try {
        list = await ollama.listModels();
      } catch {
        return reply(res, 503, { error: 'ollama_unavailable' }, cors);
      }
      const models = [];
      for (const m of list) {
        let caps: string[] = [];
        let known = true;
        try {
          caps = await ollama.capabilities(m.name);
        } catch {
          known = false;
        }
        models.push({
          name: m.name,
          parameter_size: m.parameter_size ?? null,
          quantization_level: m.quantization_level ?? null,
          supports_tools: caps.includes('tools'),
          supports_vision: caps.includes('vision'),
          capabilities_known: known,
        });
      }
      return reply(res, 200, { models }, cors);
    }

    req.resume();
    return reply(res, 404, { error: 'not_found' }, cors);
  }

  return (req, res) => {
    const started = Date.now();
    const method = req.method ?? 'GET';
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    handle(req, res)
      .catch(() => {
        // Ne ispisujemo detalje greške (mogu sadržavati podatke); samo generički odgovor.
        if (!res.headersSent) return reply(res, 500, { error: 'internal_error' });
        if (!res.writableEnded) res.end();
        return 500;
      })
      .then((status) => {
        log(`${method} ${path} ${status} ${Date.now() - started}ms`);
      });
  };
}
