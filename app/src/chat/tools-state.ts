// Čista logika stanja alata i razmišljanja (testira se u Jestu).
// Alati "now" i "calc" su prekidači po alatu. "web" je pretraga na webu sa tri načina (isključeno,
// auto, uvijek); šalje se serveru kao "web_search". Novi alat: dodaj stavku u TOOL_ITEMS.
import type { WebMode } from '@/db/conversations';

export type ToolKey = 'now' | 'calc' | 'web' | 'attach';

export interface ToolItem {
  key: ToolKey;
  // Ključ prijevoda za naziv prekidača.
  labelKey: 'toolNow' | 'toolCalc' | 'toolWeb' | 'toolAttach';
  // Ako je true: prikazan, ali onemogućen (dok funkcija nije gotova).
  comingSoon: boolean;
}

export const TOOL_ITEMS: ToolItem[] = [
  { key: 'now', labelKey: 'toolNow', comingSoon: false },
  { key: 'calc', labelKey: 'toolCalc', comingSoon: false },
  { key: 'web', labelKey: 'toolWeb', comingSoon: false },
  { key: 'attach', labelKey: 'toolAttach', comingSoon: false },
];

// Ime alata kako ga zna server (enabledTools).
export const SERVER_TOOL_NAME: Record<ToolKey, string> = {
  now: 'now',
  calc: 'calc',
  web: 'web_search',
  attach: 'search_attachment',
};

// Alati priloga: pretraga, opis tabele, čitanje redova i čitanje stranica. Uključuju se zajedno sa prilogom.
export const ATTACH_TOOL_NAMES = ['search_attachment', 'describe_attachment', 'read_rows', 'read_pages'];

// Uputa modelu kad je pretraga na "uvijek": prvo pretraži. Datum i pravila o izvorima dodaje server.
export const WEB_ALWAYS_NOTE =
  'Za pitanja o aktuelnim događajima, cijenama, vremenu i stvarima koje ne znaš pouzdano, prvo pozovi alat web_search.';

// Zadano stanje glavnog prekidača za novi razgovor: uključen samo ako model podržava alate.
export function defaultMasterOn(supportsTools: boolean): boolean {
  return supportsTools;
}

// Glavni prekidač je efektivno uključen samo ako ga korisnik uključi I model podržava alate.
export function masterEffective(masterOn: boolean, supportsTools: boolean): boolean {
  return masterOn && supportsTools;
}

export interface ToolRow {
  key: ToolKey;
  labelKey: ToolItem['labelKey'];
  // Prekidač je uključen (vrijednost). Za web: način nije "isključeno".
  on: boolean;
  // Prekidač je onemogućen (siv): glavni je isključen, model ne podržava, ili je "uskoro".
  disabled: boolean;
  comingSoon: boolean;
}

// Redovi za modal Alati. Isključen glavni prekidač čini sve ostale sive.
export function toolRows(masterOn: boolean, supportsTools: boolean, toolsOff: string[], webMode: WebMode = 'off'): ToolRow[] {
  const master = masterEffective(masterOn, supportsTools);
  return TOOL_ITEMS.map((item) => ({
    key: item.key,
    labelKey: item.labelKey,
    on: item.key === 'web' ? webMode !== 'off' : item.comingSoon ? false : !toolsOff.includes(item.key),
    disabled: item.comingSoon || !master,
    comingSoon: item.comingSoon,
  }));
}

// Imena alata koja se stvarno šalju modelu (nijedan ako je glavni prekidač isključen).
// Pretraga priloga se šalje samo kad razgovor ima priloge (hasAttachments).
export function activeToolNames(
  masterOn: boolean,
  supportsTools: boolean,
  toolsOff: string[],
  webMode: WebMode = 'off',
  hasAttachments = false
): string[] {
  if (!masterEffective(masterOn, supportsTools)) return [];
  return TOOL_ITEMS.filter((i) => {
    if (i.comingSoon) return false;
    if (i.key === 'web') return webMode !== 'off';
    if (i.key === 'attach') return hasAttachments && !toolsOff.includes('attach');
    return !toolsOff.includes(i.key);
  }).flatMap((i) => (i.key === 'attach' ? ATTACH_TOOL_NAMES : [SERVER_TOOL_NAME[i.key]]));
}

// Tekst na dugmetu Alati: "Alati" ili "Alati (2)" (broj uključenih).
export function toolsButtonLabel(baseLabel: string, masterOn: boolean, supportsTools: boolean, toolsOff: string[], webMode: WebMode = 'off'): string {
  const count = activeToolNames(masterOn, supportsTools, toolsOff, webMode).length;
  return count === 0 ? baseLabel : `${baseLabel} (${count})`;
}

// Dodatna uputa modelu: samo za način "uvijek" i kad je pretraga stvarno aktivna.
export function webNote(masterOn: boolean, supportsTools: boolean, webMode: WebMode): string | null {
  if (!masterEffective(masterOn, supportsTools)) return null;
  return webMode === 'always' ? WEB_ALWAYS_NOTE : null;
}

// Razmišljanje se prikazuje (u modalu Model) samo za modele koji ga podržavaju.
export function showThinkingSection(supportsThinking: boolean): boolean {
  return supportsThinking;
}

// Razmišljanje je stvarno uključeno samo ako korisnik to hoće I model podržava.
export function thinkingEffective(thinkingOn: boolean, supportsThinking: boolean): boolean {
  return thinkingOn && supportsThinking;
}

// Polja zahtjeva ka serveru za alate. Glavni prekidač isključen ili nijedan uključen: tools je false
// (server tada ne šalje alate uopšte).
export function buildToolRequest(
  masterOn: boolean,
  supportsTools: boolean,
  toolsOff: string[],
  webMode: WebMode = 'off',
  hasAttachments = false
): { tools: boolean; enabledTools: string[] } {
  const enabledTools = activeToolNames(masterOn, supportsTools, toolsOff, webMode, hasAttachments);
  return { tools: enabledTools.length > 0, enabledTools };
}

// Prilozi se šalju serveru samo kad je pretraga priloga aktivna (inače model ne vidi prilog).
export function attachmentsSentToModel(masterOn: boolean, supportsTools: boolean, toolsOff: string[], attachmentCount: number): boolean {
  return attachmentCount > 0 && activeToolNames(masterOn, supportsTools, toolsOff, 'off', true).includes('search_attachment');
}
