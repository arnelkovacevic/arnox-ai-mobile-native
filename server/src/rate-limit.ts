// Ograničenje broja zahtjeva po IP-u, u memoriji (fiksni prozor).
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
    private readonly now: () => number = () => Date.now()
  ) {}

  // Vraća true ako zahtjev smije proći.
  hit(key: string): boolean {
    const t = this.now();
    let w = this.windows.get(key);
    if (!w || t - w.start >= this.windowMs) {
      w = { start: t, count: 0 };
      this.windows.set(key, w);
    }
    w.count += 1;
    this.sweep(t);
    return w.count <= this.limit;
  }

  // Čisti istekle prozore kad mapa naraste, da memorija ne raste bez kraja.
  private sweep(t: number): void {
    if (this.windows.size < 1000) return;
    for (const [key, w] of this.windows) {
      if (t - w.start >= this.windowMs) this.windows.delete(key);
    }
  }
}
