// Jedan izvor obavještenja za listu razgovora. Svaka promjena u tabeli razgovora (kreiranje, naslov,
// model, prikvačivanje, brisanje, poruka koja mijenja redoslijed, sinhronizacija sa servera) poziva
// notifyConversationsChanged() nakon uspješnog upisa. Pretplatnici (sidebar) ponovo učitavaju listu.
type Listener = () => void;

const listeners = new Set<Listener>();
let version = 0;

export function subscribeConversations(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Broj promjena. Koristi se kao zavisnost za ponovno učitavanje liste.
export function getConversationsVersion(): number {
  return version;
}

export function notifyConversationsChanged(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}
