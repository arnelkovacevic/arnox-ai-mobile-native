// Brisanje test računa iz terminala: npm run user:delete -- <email>
// Bez potvrde ništa ne briše: prvo ispiše plan, pa traži tačan e-mail. Račun vlasnika se odbija.
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { loadDbPaths } from '../config.js';
import { AccountStore } from './store.js';
import { AttachmentStore } from '../attachments/store.js';
import { confirmationMatches, executeUserDeletion, ownerEmailFromEnv, planUserDeletion } from './delete-user.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Brojevi zapisa vlasnika (samo brojevi, bez sadržaja).
function ownerSummary(accounts: AccountStore, attachments: AttachmentStore): string {
  const ownerEmail = ownerEmailFromEnv();
  const owner = ownerEmail ? accounts.findUserByEmail(ownerEmail) : undefined;
  if (!owner) return 'vlasnik nije pronađen';
  const db = accounts.database();
  const conv = Number((db.prepare('SELECT COUNT(*) AS c FROM conversations WHERE user_id = ?').get(owner.id) as { c: number }).c);
  const msgs = Number((db.prepare('SELECT COUNT(*) AS c FROM messages WHERE user_id = ?').get(owner.id) as { c: number }).c);
  return `razgovora=${conv} poruka=${msgs} priloga=${attachments.countForOwner(owner.id)}`;
}

async function main(): Promise<number> {
  // Isti učitavač kao server (index.ts): .env iz server/ dok se ne postavi u okruženje. Postojeće varijable se ne prepisuju.
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }
  const email = (process.argv[2] ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    stdout.write('Upotreba: npm run user:delete -- <email>\n');
    return 2;
  }
  // Samo putanje baza: SERVER_TOKEN nije potreban za brisanje računa.
  const paths = loadDbPaths(process.env);
  const accounts = new AccountStore(paths.accountsDbPath);
  const attachments = new AttachmentStore(paths.attachmentsDbPath);
  try {
    const plan = planUserDeletion(accounts, attachments, email);
    if (!plan.ok) {
      const messages = {
        owner: 'Odbijeno: ovo je račun vlasnika aplikacije i ne briše se.\n',
        owner_not_configured: 'Odbijeno: OWNER_EMAIL nije postavljen. Postavi ga u server/.env ili u shell prije brisanja.\n',
        not_found: 'Nema računa sa tim e-mailom. Ništa nije obrisano.\n',
      } as const;
      stdout.write(messages[plan.reason]);
      return 1;
    }
    const c = plan.counts;
    stdout.write('Plan brisanja (ništa još nije obrisano):\n');
    stdout.write(`  sesije=${c.sessions} pokušaji prijave=${c.loginAttempts} razgovori=${c.conversations} poruke=${c.messages}\n`);
    stdout.write(`  veze poruka i priloga=${c.messageAttachments} tombstone-ovi=${c.deletedConversations} prilozi=${c.attachments}\n`);
    stdout.write(`Vlasnik prije: ${ownerSummary(accounts, attachments)}\n`);
    const rl = createInterface({ input: stdin, output: stdout });
    const typed = await rl.question('Za potvrdu ukucaj tačan e-mail korisnika (prazno = odustani): ');
    rl.close();
    if (!confirmationMatches(typed, email)) {
      stdout.write('Potvrda nije tačna. Ništa nije obrisano.\n');
      return 1;
    }
    executeUserDeletion(accounts, attachments, plan.userId, email);
    stdout.write(`Vlasnik poslije: ${ownerSummary(accounts, attachments)}\n`);
    console.log(`user_deleted id=${plan.userId}`);
    return 0;
  } finally {
    accounts.close();
    attachments.close();
  }
}

main().then((code) => process.exit(code));
