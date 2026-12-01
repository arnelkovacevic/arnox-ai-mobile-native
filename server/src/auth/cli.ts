// Upravljanje računima iz terminala (ne HTTP). Lozinka se unosi skriveno (bez prikaza na ekranu),
// i nikad se ne ispisuje, ne loguje i ne upisuje u fajl.
//   npm run user:create   -> kreira račun (prvi račun dobija admin ulogu)
//   npm run user:list     -> ispisuje račune (bez hasha)
import { existsSync } from 'node:fs';
import { stdin, stdout } from 'node:process';
import { loadDbPaths } from '../config.js';
import { AccountStore } from './store.js';
import { hashPassword, validatePassword } from './password.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Čita jedan red bez prikaza unosa (raw mod kad je terminal).
function readHidden(prompt: string): Promise<string> {
  stdout.write(prompt);
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      // Bez terminala (npr. ulaz iz cijevi): čita se red.
      let buf = '';
      stdin.setEncoding('utf8');
      const onData = (chunk: string) => {
        buf += chunk;
        const nl = buf.indexOf('\n');
        if (nl !== -1) {
          stdin.off('data', onData);
          stdin.pause();
          resolve(buf.slice(0, nl).replace(/\r$/, ''));
        }
      };
      stdin.on('data', onData);
      stdin.resume();
      return;
    }
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (key: string) => {
      for (const ch of key) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.off('data', onData);
          stdin.pause();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          stdout.write('\n');
          reject(new Error('prekinuto'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

function readLine(prompt: string): Promise<string> {
  stdout.write(prompt);
  return new Promise((resolve) => {
    stdin.setEncoding('utf8');
    stdin.resume();
    const onData = (chunk: string) => {
      const nl = chunk.indexOf('\n');
      if (nl !== -1) {
        stdin.off('data', onData);
        stdin.pause();
        resolve(chunk.slice(0, nl).replace(/\r$/, '').trim());
      }
    };
    stdin.on('data', onData);
  });
}

const PASSWORD_MESSAGES: Record<string, string> = {
  'auth.password_too_short': 'Lozinka mora imati najmanje 10 znakova.',
  'auth.password_needs_lower': 'Lozinka mora imati bar jedno malo slovo.',
  'auth.password_needs_upper': 'Lozinka mora imati bar jedno veliko slovo.',
  'auth.password_needs_digit': 'Lozinka mora imati bar jednu cifru.',
  'auth.password_needs_special': 'Lozinka mora imati bar jedan specijalni znak.',
  'auth.password_repeated': 'Lozinka ne smije biti jedan znak ponovljen.',
};

async function create(store: AccountStore): Promise<void> {
  const email = (await readLine('E-mail: ')).toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) {
    console.log('Neispravan e-mail.');
    return;
  }
  if (store.findUserByEmail(email)) {
    console.log('Račun s tim e-mailom već postoji.');
    return;
  }
  const password = await readHidden('Lozinka (neće se prikazati): ');
  const again = await readHidden('Ponovi lozinku: ');
  if (password !== again) {
    console.log('Lozinke se ne podudaraju.');
    return;
  }
  const code = validatePassword(password);
  if (code) {
    console.log(PASSWORD_MESSAGES[code] ?? 'Lozinka nije dovoljno dobra.');
    return;
  }
  const isFirst = store.listUsers().length === 0;
  const id = store.createUser(email, await hashPassword(password), isFirst);
  console.log(`Račun kreiran: id ${id}, uloga: ${isFirst ? 'admin' : 'korisnik'}.`);
}

function list(store: AccountStore): void {
  const rows = store.listUsers();
  if (rows.length === 0) {
    console.log('Nema računa.');
    return;
  }
  const fmt = (ms: number | null) => (ms === null ? '-' : new Date(ms).toISOString().replace('T', ' ').slice(0, 16));
  console.log('ID  E-mail                          Uloga    Kreiran            Zadnja prijava');
  for (const r of rows) {
    console.log(`${String(r.id).padEnd(4)}${r.email.padEnd(32)}${(r.is_admin ? 'admin' : 'korisnik').padEnd(9)}${fmt(r.created_at).padEnd(19)}${fmt(r.last_login_at)}`);
  }
}

async function main(): Promise<void> {
  // Isto kao server: .env iz radnog foldera (sadrži DB_PATH i SERVER_TOKEN; vrijednosti se ne ispisuju).
  if (existsSync('.env')) process.loadEnvFile('.env');
  const cmd = process.argv[2];
  const paths = loadDbPaths(process.env);
  const store = new AccountStore(paths.accountsDbPath);
  try {
    if (cmd === 'create') await create(store);
    else if (cmd === 'list') list(store);
    else console.log('Upotreba: npm run user:create | npm run user:list');
  } finally {
    store.close();
  }
}

main().catch((err: Error) => {
  console.log(err.message === 'prekinuto' ? 'Prekinuto.' : 'Greška.');
  process.exitCode = 1;
});
