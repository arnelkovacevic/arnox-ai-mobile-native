// Aktivni poslovi odgovora (u memoriji): ko je vlasnik i kako se posao zaustavlja. Zaustavljanje je samo
// za vlasnika posla; tuđ posao se ne otkriva (vraća se "nije pronađeno").

export class JobRegistry {
  private readonly jobs = new Map<string, { userId: number; controller: AbortController; conversationId: string | null }>();

  register(id: string, userId: number, controller: AbortController, conversationId: string | null): void {
    this.jobs.set(id, { userId, controller, conversationId });
  }

  // Da li korisnik već ima odgovor u toku u tom razgovoru (drugi odgovor u istom razgovoru se ne pokreće).
  activeForConversation(userId: number, conversationId: string): boolean {
    for (const job of this.jobs.values()) {
      if (job.userId === userId && job.conversationId === conversationId) return true;
    }
    return false;
  }

  unregister(id: string): void {
    this.jobs.delete(id);
  }

  // Zaustavlja posao vlasnika. Vraća false ako posao ne postoji ili nije njegov.
  stop(id: string, userId: number): boolean {
    const job = this.jobs.get(id);
    if (!job || job.userId !== userId) return false;
    job.controller.abort();
    return true;
  }

  activeCount(): number {
    return this.jobs.size;
  }
}
