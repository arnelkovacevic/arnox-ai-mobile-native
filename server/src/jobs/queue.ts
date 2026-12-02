// Red odgovora modela: najviše `maxTotal` odgovora rade istovremeno (globalno), a po korisniku samo jedan.
// Ostali čekaju po redu dolaska. Čeka se bez zauzimanja modela; zaustavljanje (signal) skida posao iz reda.

export interface QueueSlot {
  // true ako je posao morao da čeka u redu.
  queued: boolean;
  // Oslobađa mjesto (poziva se jednom; drugi poziv ne radi ništa).
  release: () => void;
}

interface Waiter {
  userId: number;
  go: () => void;
}

export class ChatQueue {
  private readonly running = new Map<number, number>();
  private total = 0;
  private waiters: Waiter[] = [];

  constructor(private readonly maxTotal = 2) {}

  // Može li korisnik odmah da pokrene posao.
  private canRun(userId: number): boolean {
    return this.total < this.maxTotal && (this.running.get(userId) ?? 0) === 0;
  }

  private start(userId: number): void {
    this.total += 1;
    this.running.set(userId, (this.running.get(userId) ?? 0) + 1);
  }

  private finish(userId: number): void {
    this.total -= 1;
    const left = (this.running.get(userId) ?? 1) - 1;
    if (left <= 0) this.running.delete(userId);
    else this.running.set(userId, left);
    this.pump();
  }

  // Pušta na red one koji mogu da rade, po redoslijedu dolaska.
  private pump(): void {
    for (const waiter of [...this.waiters]) {
      if (!this.canRun(waiter.userId)) continue;
      this.waiters = this.waiters.filter((w) => w !== waiter);
      this.start(waiter.userId);
      waiter.go();
    }
  }

  // Čeka slobodno mjesto. `onQueued` se poziva ako posao mora da čeka. Ako se signal prekine dok čeka, baca grešku.
  async acquire(userId: number, signal?: AbortSignal, onQueued?: () => void): Promise<QueueSlot> {
    let queued = false;
    if (this.canRun(userId)) {
      this.start(userId);
    } else {
      queued = true;
      onQueued?.();
      await new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new Error('aborted'));
          return;
        }
        const waiter: Waiter = {
          userId,
          go: () => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
          },
        };
        const onAbort = () => {
          this.waiters = this.waiters.filter((w) => w !== waiter);
          reject(new Error('aborted'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        this.waiters.push(waiter);
      });
    }
    let released = false;
    return {
      queued,
      release: () => {
        if (released) return;
        released = true;
        this.finish(userId);
      },
    };
  }

  // Broj poslova koji rade (za testove i dijagnostiku; bez identiteta korisnika).
  activeCount(): number {
    return this.total;
  }

  waitingCount(): number {
    return this.waiters.length;
  }
}
