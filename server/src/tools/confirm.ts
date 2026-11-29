// Potvrda za alate koji to traže. Server čeka odluku korisnika (POST /tool/confirm) do isteka vremena.
// Bez odluke u roku: odbijeno.
export const CONFIRM_TIMEOUT_MS = 120_000;

export class ConfirmRegistry {
  private pending = new Map<string, (approve: boolean) => void>();

  // Vraća promise koji se razriješi odlukom ili nakon isteka (false).
  wait(id: string, timeoutMs = CONFIRM_TIMEOUT_MS): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(false);
      }, timeoutMs);
      this.pending.set(id, (approve) => {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve(approve);
      });
    });
  }

  // Vraća false ako id nije čekajući (nepoznat ili već riješen).
  resolve(id: string, approve: boolean): boolean {
    const fn = this.pending.get(id);
    if (!fn) return false;
    fn(approve);
    return true;
  }
}
