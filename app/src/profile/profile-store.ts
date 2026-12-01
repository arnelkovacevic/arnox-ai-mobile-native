// Jedan izvor obavještenja za profil (ime, nadimak, slika, jezik). Svaka uspješna izmjena profila poziva
// notifyProfileChanged(); sidebar i ekrani koji čitaju profil ponovo učitavaju podatke odmah.
type Listener = () => void;

const listeners = new Set<Listener>();
let version = 0;

export function subscribeProfile(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getProfileVersion(): number {
  return version;
}

export function notifyProfileChanged(): void {
  version += 1;
  for (const listener of [...listeners]) listener();
}
