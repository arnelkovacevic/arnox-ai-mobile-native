// Podaci za prozor dozvole alata: naziv, opis i argumenti pretvoreni u čitljive redove (bez sirovog JSON-a).
// Čista logika (testira se u Jestu). Pravilo: nijedan argument se ne skriva, jer korisnik odobrava tačno to
// što će se izvršiti. Nepoznat argument se prikazuje pod svojim imenom.

export type ConfirmKind = 'calendar' | 'reminders' | 'contacts' | 'location' | 'mail' | 'web' | 'generic';

export interface ConfirmRow {
  // Ime ikone iz Ionicons.
  icon: string;
  // Ključ prijevoda, ili gotov tekst (ime nepoznatog argumenta).
  labelKey?: string;
  label?: string;
  // Gotov tekst, ili ključ prijevoda za vrijednost.
  value?: string;
  valueKey?: string;
}

export interface ConfirmView {
  kind: ConfirmKind;
  titleKey: string;
  bodyKey: string;
  // Istaknuti podatak na vrhu kartice (naslov događaja, upit, primalac...).
  headline: ConfirmRow | null;
  rows: ConfirmRow[];
  // Brisanje, koš ili spam: dugme za odobrenje je crveno.
  destructive: boolean;
}

const LOCALES: Record<string, string> = { bs: 'bs-BA', it: 'it-IT', en: 'en-GB', de: 'de-DE' };
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const localeOf = (lang: string) => LOCALES[lang] ?? 'en-GB';

const day = (d: Date, lang: string) =>
  capitalize(d.toLocaleDateString(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
const clock = (d: Date, lang: string) =>
  d.toLocaleTimeString(localeOf(lang), { hour: '2-digit', minute: '2-digit', hour12: false });

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Datum i vrijeme događaja. Kraj tačno u ponoć pripada prethodnom danu.
export function eventWhen(args: Record<string, unknown>, lang: string): { date: string; time: string | null } | null {
  const start = parseDate(args.start);
  const end = parseDate(args.end);
  if (!start || !end || end <= start) return null;
  const first = day(start, lang);
  const last = day(new Date(end.getTime() - 1), lang);
  return {
    date: first === last ? first : `${first} – ${last}`,
    time: args.allDay === true ? null : `${clock(start, lang)} – ${clock(end, lang)}`,
  };
}

const moment = (value: unknown, lang: string) => {
  const d = parseDate(value);
  return d ? `${day(d, lang)}, ${clock(d, lang)}` : null;
};

const text = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(text).join(', ');
  if (typeof value === 'object' && value !== null) return JSON.stringify(value);
  return String(value);
};

// Oznaka, ikona i (po potrebi) način prikaza za poznate argumente.
const ARGS: Record<string, { labelKey: string; icon: string }> = {
  title: { labelKey: 'toolArgTitle', icon: 'text-outline' },
  query: { labelKey: 'toolArgQuery', icon: 'search-outline' },
  url: { labelKey: 'toolArgUrl', icon: 'link-outline' },
  calendar: { labelKey: 'toolArgCalendar', icon: 'calendar-outline' },
  minutes: { labelKey: 'toolArgDuration', icon: 'hourglass-outline' },
  max_results: { labelKey: 'toolArgMax', icon: 'list-outline' },
  to: { labelKey: 'toolArgRecipient', icon: 'person-outline' },
  subject: { labelKey: 'toolArgSubject', icon: 'text-outline' },
  body: { labelKey: 'toolArgBody', icon: 'document-text-outline' },
  note: { labelKey: 'toolArgNote', icon: 'chatbox-outline' },
  name: { labelKey: 'toolArgName', icon: 'pricetag-outline' },
  label: { labelKey: 'toolArgLabel', icon: 'pricetag-outline' },
  label_id: { labelKey: 'toolArgLabel', icon: 'pricetag-outline' },
  label_ids: { labelKey: 'toolArgRemoveLabels', icon: 'pricetags-outline' },
  add_label_ids: { labelKey: 'toolArgAddLabels', icon: 'pricetags-outline' },
  remove_label_ids: { labelKey: 'toolArgRemoveLabels', icon: 'pricetags-outline' },
  message_id: { labelKey: 'toolArgMessageId', icon: 'mail-outline' },
  thread_id: { labelKey: 'toolArgThreadId', icon: 'chatbubbles-outline' },
  draft_id: { labelKey: 'toolArgDraftId', icon: 'create-outline' },
  event_id: { labelKey: 'toolArgEventId', icon: 'calendar-outline' },
  start: { labelKey: 'toolArgDate', icon: 'time-outline' },
};

const argRow = (key: string, value: unknown): ConfirmRow => {
  const known = ARGS[key];
  const row: ConfirmRow = known ? { icon: known.icon, labelKey: known.labelKey } : { icon: 'ellipse-outline', label: key };
  if (key === 'label' && (value === 'TRASH' || value === 'SPAM')) {
    row.valueKey = value === 'TRASH' ? 'toolValueTrash' : 'toolValueSpam';
  } else {
    row.value = key === 'minutes' ? `${text(value)} min` : text(value);
  }
  return row;
};

const CALENDAR = ['list_events', 'find_free_time', 'create_event', 'delete_event'];
const REMINDERS = ['list_reminders', 'create_reminder'];

export const MAIL_TOOLS = [
  'search_emails',
  'get_email_message',
  'get_thread',
  'send_email_message',
  'create_draft_email',
  'get_draft_email',
  'update_draft_email',
  'delete_draft_email',
  'forward_email',
  'reply_to_email',
  'list_labels',
  'create_label',
  'update_label',
  'delete_label',
  'modify_message_labels',
  'remove_labels_from_message',
  'remove_labels_from_thread',
  'move_message_to_trash',
  'move_thread_to_trash',
  'remove_message_from_trash',
  'remove_thread_from_trash',
  'unmark_message_spam',
  'unmark_thread_spam',
  'apply_sensitive_label_message',
  'apply_sensitive_label_thread',
];

export const KNOWN_TOOLS = [...CALENDAR, ...REMINDERS, 'search_contacts', 'get_location', 'web_search', ...MAIL_TOOLS];

const DESTRUCTIVE = /^(delete_|move_.*_to_trash$|apply_sensitive_label_)/;

function kindOf(name: string): ConfirmKind {
  if (CALENDAR.includes(name)) return 'calendar';
  if (REMINDERS.includes(name)) return 'reminders';
  if (name === 'search_contacts') return 'contacts';
  if (name === 'get_location') return 'location';
  if (name === 'web_search') return 'web';
  return MAIL_TOOLS.includes(name) ? 'mail' : 'generic';
}

const BODY_KEY: Record<ConfirmKind, string> = {
  calendar: 'toolBodyCalendar',
  reminders: 'toolBodyReminders',
  contacts: 'toolBodyContacts',
  location: 'toolBodyLocation',
  mail: 'toolBodyMail',
  web: 'webConfirmBody',
  generic: 'toolBodyGeneric',
};

// Argument koji se ističe na vrhu kartice, redoslijedom prednosti.
const HEADLINE = ['title', 'query', 'url', 'to', 'name', 'subject'];

// `preview` su stvarni podaci sa servera (predmet i pošiljalac maila, događaj koji se briše).
export function describeTool(name: string, args: unknown, lang: string, preview?: Record<string, string | boolean>): ConfirmView {
  const a = (typeof args === 'object' && args !== null && !Array.isArray(args) ? args : {}) as Record<string, unknown>;
  const kind = kindOf(name);
  const used = new Set<string>();
  const rows: ConfirmRow[] = [];
  const present = (key: string) => a[key] !== undefined && a[key] !== null && a[key] !== '';

  // Kod raspona "to" znači kraj, a ne primalac, pa se ne ističe.
  const isRange = name === 'list_events' || name === 'list_reminders' || name === 'find_free_time';
  const headKey = HEADLINE.find((k) => present(k) && !(isRange && k === 'to'));
  let headline = headKey ? argRow(headKey, a[headKey]) : null;
  if (headKey) used.add(headKey);
  const info = preview ?? {};
  const shown = (key: string) => (typeof info[key] === 'string' ? (info[key] as string) : '');

  // Brisanje: prikazuje se događaj koji je telefon stvarno našao, umjesto id-ja i vremena iz argumenata.
  if (name === 'delete_event' && preview) {
    headline = { icon: 'text-outline', labelKey: 'toolArgTitle', value: shown('title') };
    const when = eventWhen(preview, lang);
    if (when) {
      rows.push({ icon: 'calendar-outline', labelKey: 'toolArgDate', value: when.date });
      rows.push(
        when.time === null
          ? { icon: 'time-outline', labelKey: 'toolArgTime', valueKey: 'sumAllDay' }
          : { icon: 'time-outline', labelKey: 'toolArgTime', value: when.time }
      );
      if (shown('calendar')) rows.push({ icon: 'albums-outline', labelKey: 'toolArgCalendar', value: shown('calendar') });
      if (preview.recurring === true) rows.push({ icon: 'repeat-outline', labelKey: 'toolArgRepeat', valueKey: 'toolValueThisOnly' });
      ['event_id', 'start'].forEach((k) => used.add(k));
    }
  }

  // Mail: predmet i pošiljalac (kod nacrta primalac) umjesto internog id-ja.
  if (kind === 'mail' && typeof info.subject === 'string') {
    // Argument koji je bio istaknut (npr. primalac kod prosljeđivanja) ostaje vidljiv kao običan red.
    if (headKey) used.delete(headKey);
    // Kod izmjene nacrta u argumentima je novi predmet, pa je ovaj iz pregleda trenutni.
    headline = {
      icon: 'mail-outline',
      labelKey: present('subject') ? 'toolPrevCurrentSubject' : 'toolArgSubject',
      ...(info.subject ? { value: info.subject } : { valueKey: 'toolValueNoSubject' }),
    };
    if (shown('from')) rows.push({ icon: 'person-circle-outline', labelKey: 'toolPrevSender', value: shown('from') });
    if (shown('to')) rows.push({ icon: 'person-outline', labelKey: present('to') ? 'toolPrevCurrentRecipient' : 'toolArgRecipient', value: shown('to') });
    ['message_id', 'thread_id', 'draft_id'].forEach((k) => used.add(k));
  }

  if (name === 'create_event') {
    const when = eventWhen(a, lang);
    if (when) {
      rows.push({ icon: 'calendar-outline', labelKey: 'toolArgDate', value: when.date });
      rows.push(
        when.time === null
          ? { icon: 'time-outline', labelKey: 'toolArgTime', valueKey: 'sumAllDay' }
          : { icon: 'time-outline', labelKey: 'toolArgTime', value: when.time }
      );
      rows.push({ icon: 'notifications-outline', labelKey: 'toolArgReminder', valueKey: 'toolValueEventReminder' });
      ['start', 'end', 'allDay'].forEach((k) => used.add(k));
    }
  }

  if (name === 'create_reminder') {
    const due = moment(a.due, lang);
    if (due) {
      rows.push({ icon: 'time-outline', labelKey: 'toolArgDue', value: due });
      rows.push({ icon: 'notifications-outline', labelKey: 'toolArgReminder', valueKey: 'toolValueDueReminder' });
      used.add('due');
    }
  }

  // Raspon čitanja (događaji, podsjetnici, slobodni termini). Bez argumenata alat čita samo današnji dan.
  if (isRange) {
    const from = moment(a.from, lang);
    const to = moment(a.to, lang);
    if (from) {
      rows.push({ icon: 'play-outline', labelKey: 'toolArgFrom', value: from });
      used.add('from');
    }
    if (to) {
      rows.push({ icon: 'stop-outline', labelKey: 'toolArgTo', value: to });
      used.add('to');
    }
    if (!present('from') && !present('to')) rows.push({ icon: 'calendar-outline', labelKey: 'toolArgPeriod', valueKey: 'toolValueToday' });
    if (present('workingStart') || present('workingEnd')) {
      rows.push({
        icon: 'briefcase-outline',
        labelKey: 'toolArgWorkingHours',
        value: `${text(a.workingStart ?? '00:00')} – ${text(a.workingEnd ?? '24:00')}`,
      });
      used.add('workingStart');
      used.add('workingEnd');
    }
  }

  for (const key of Object.keys(a)) {
    if (used.has(key) || !present(key)) continue;
    rows.push(isRange && (key === 'from' || key === 'to')
      ? { icon: 'calendar-outline', labelKey: key === 'from' ? 'toolArgFrom' : 'toolArgTo', value: text(a[key]) }
      : argRow(key, a[key]));
  }

  return {
    kind,
    titleKey: KNOWN_TOOLS.includes(name) ? `toolTitle_${name}` : 'toolConfirmTitle',
    bodyKey: name === 'create_event' ? 'toolBodyCreateEvent' : name === 'delete_event' ? 'toolBodyDeleteEvent' : BODY_KEY[kind],
    headline,
    rows,
    destructive: DESTRUCTIVE.test(name),
  };
}
