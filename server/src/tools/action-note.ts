// Zaštita za alate s posljedicama (kalendar, podsjetnici): model ponekad TVRDI da je upisao događaj
// ili podsjetnik a da alat uopšte nije uspješno pozvan. Isti obrazac kao claimsSearch/WEB_NO_SEARCH_WARNING
// u web-note.ts, ovdje za create_event i create_reminder. Jezik korisnika može biti bosanski ili italijanski
// (model ponekad odgovori na italijanskom), zato regex hvata oba.
export const ACTION_NO_CALL_WARNING =
  '\n\nNapomena: ovaj odgovor tvrdi da je događaj ili podsjetnik upisan, ali odgovarajući alat nije uspješno pozvan. Provjeri kalendar/podsjetnike.';

// Bosanske fraze: "kreirao/upisao/dodao sam [događaj/podsjetnik]..."; italijanske: "ho creato/aggiunto/inserito...".
const CLAIMS_ACTION =
  /(kreirao|kreirala|upisao|upisala|dodao|dodala|napravio|napravila|postavio|postavila)\s+(sam|smo)\b.{0,40}(događaj|dogadjaj|podsjetnik|promemorij|event|reminder)|ho\s+(creato|aggiunto|inserito|impostato)\s+(l'evento|l'appuntamento|il\s+promemoria|un\s+evento|un\s+promemoria)|evento\s+creato|promemoria\s+(creato|aggiunto|impostato)/i;

export function claimsCalendarAction(text: string): boolean {
  return CLAIMS_ACTION.test(text);
}
