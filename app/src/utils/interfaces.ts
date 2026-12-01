// Tipovi poruka i chatova (prenijeto iz utils/Interfaces.ts, prilagođeno tekstualnom chatu).

export type MessageRole = 'user' | 'bot';

export interface Message {
  id?: number;
  role: MessageRole;
  content: string;
  // Vrijeme nastanka (ms), iz baze; prikazuje se u izborniku poruke.
  createdAt?: number;
  // Metrike odgovora (samo za poruke modela).
  meta?: import('@/db/conversations').MessageMeta | null;
  // Pozivi alata vezani za poruku modela.
  tools?: ToolView[];
  // Tekst razmišljanja modela (u memoriji za ovu sesiju).
  reasoning?: string;
  // Prilozi poslani uz ovu poruku (korisnička poruka).
  attachments?: import('@/db/conversations').AttachmentRow[];
  // Izvori pretrage na webu za poruku modela.
  sources?: import('@/db/conversations').SourceRow[];
}

export interface ToolView {
  callId: string;
  name: string;
  args: string;
  result: string | null;
  error: string | null;
  durationMs: number | null;
  status: 'running' | 'ok' | 'error';
}

export interface Chat {
  id: number;
  title: string;
  updatedAt: number;
}
