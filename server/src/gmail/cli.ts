// Pokretanje povezivanja Gmail naloga na ovom Mac-u: npm run gmail:connect -- <email korisnika>
// Ispisuje jednokratni link (važi 5 minuta). Link se otvara u browseru na Mac-u; ne šalje se SERVER_TOKEN.
import { existsSync } from 'node:fs';
import { AccountStore } from '../auth/store.js';
import { loadConfig, loadDbPaths } from '../config.js';
import { GmailStore, TICKET_TTL_MS } from './store.js';

async function main(): Promise<void> {
  // Isto kao server: .env iz radnog foldera. Vrijednosti se ne ispisuju.
  if (existsSync('.env')) process.loadEnvFile('.env');
  const email = process.argv[2];
  if (!email) {
    console.log('Upotreba: npm run gmail:connect -- <email korisnika>');
    return;
  }
  const paths = loadDbPaths(process.env);
  const accounts = new AccountStore(paths.accountsDbPath);
  try {
    const user = accounts.findUserByEmail(email);
    if (!user) {
      console.log('Korisnik nije pronađen.');
      return;
    }
    const ticket = new GmailStore(accounts.database()).createTicket(user.id, Date.now());
    const port = loadConfig(process.env).port;
    console.log(`Otvori ovaj link u browseru na ovom Mac-u (važi ${TICKET_TTL_MS / 60_000} min, jednokratno):`);
    console.log(`http://localhost:${port}/oauth/google/start?ticket=${ticket}`);
  } finally {
    accounts.database().close();
  }
}

main().catch(() => {
  console.log('Greška pri pripremi povezivanja.');
  process.exitCode = 1;
});
