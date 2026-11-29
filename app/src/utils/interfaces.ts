// Tipovi poruka i chatova (prenijeto iz utils/Interfaces.ts, prilagođeno tekstualnom chatu).

export type MessageRole = 'user' | 'bot';

export interface Message {
  id?: number;
  role: MessageRole;
  content: string;
}

export interface Chat {
  id: number;
  title: string;
  updatedAt: number;
}
