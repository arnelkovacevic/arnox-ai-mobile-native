// Vlastiti SSE parser (bez biblioteka). Podržava: chunkove koji dijele red, CRLF / LF / CR kraj reda,
// više `data:` redova u jednom događaju (spajaju se sa \n), komentare (`: ...`, npr. ping), `event:`.
// Događaj se šalje tek kad stigne prazan red. Nepotpun događaj na kraju toka se odbacuje.

export interface SseEvent {
  event: string;
  data: string;
}

export class SseParser {
  private buffer = '';
  private eventName = '';
  private dataLines: string[] = [];

  // Dodaje tekst i vraća događaje koji su kompletni.
  push(chunk: string): SseEvent[] {
    this.buffer += chunk;
    const out: SseEvent[] = [];
    for (;;) {
      const match = /\r\n|\n|\r/.exec(this.buffer);
      if (!match) break;
      // CR na samom kraju bafera može biti početak CRLF: čekamo sljedeći dio.
      if (match[0] === '\r' && match.index === this.buffer.length - 1) break;
      const line = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      const event = this.processLine(line);
      if (event) out.push(event);
    }
    return out;
  }

  // Kraj toka: obrađuje preostali red, ali nepotpun događaj se ne šalje.
  flush(): SseEvent[] {
    const out: SseEvent[] = [];
    if (this.buffer.length > 0) {
      const rest = this.buffer;
      this.buffer = '';
      const event = this.processLine(rest);
      if (event) out.push(event);
    }
    this.eventName = '';
    this.dataLines = [];
    return out;
  }

  private processLine(line: string): SseEvent | null {
    if (line === '') {
      if (this.dataLines.length === 0) {
        this.eventName = '';
        return null;
      }
      const event: SseEvent = { event: this.eventName || 'message', data: this.dataLines.join('\n') };
      this.eventName = '';
      this.dataLines = [];
      return event;
    }
    if (line.startsWith(':')) return null; // komentar / ping
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') this.eventName = value;
    else if (field === 'data') this.dataLines.push(value);
    // `id` i `retry` se ne koriste.
    return null;
  }
}
