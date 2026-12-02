# ArnoxAI-Mob server

Lokalni API server između aplikacije ArnoxAI-Mob i Ollame na ovom Macu. Aplikacija na telefonu razgovara
samo sa ovim serverom; server razgovara sa Ollamom na `127.0.0.1:11434`.

Šta server radi: chat sa streamingom, alati (vrijeme, računanje, pretraga, web), prilozi (PDF, XLSX, CSV, slike),
istorija razgovora, računi i sesije (prijava, uloge, admin), profil i avatar, konektori Kalendar i Podsjetnici
(samo postavke; događaji i podsjetnici ostaju na telefonu) i kod za povezivanje (ARX).

## Pokretanje

```bash
cd server
cp .env.example .env          # zatim upiši SERVER_TOKEN (i PUBLIC_SERVER_URL za kod za povezivanje)
npm install
npm run check                 # provjera tipova i svi testovi (node:test, bez mreže)
npm run build && npm start    # ili: npm run dev
```

Token generiši komandom `openssl rand -hex 32` i upiši ga u `.env` kao `SERVER_TOKEN`.
Najmanje 32 znaka. Server odbija da se pokrene s kraćim tokenom.

Baze se čuvaju u `data/` (`arnox.db` za račune, istoriju i postavke konektora; `attachments.sqlite` za priloge).
Folder `data/` i `.env` nikad ne idu u git. Migracije se primjenjuju pri pokretanju (`PRAGMA user_version`).

## Rute

Sve rute osim `/health`, `/ping` i `/auth/login` zahtijevaju sesiju: `Authorization: Bearer <token>` (token sesije
iz prijave). Bez tokena ili s pogrešnim: `401`. Ograničenje broja zahtjeva: po klasi rute (`get`, `chat`, `upload`).

| Metoda | Putanja | Namjena |
|---|---|---|
| GET | `/health` | Stanje servera i Ollame. Javno (bez sadržaja razgovora). |
| GET | `/ping` | Javna provjera da je ovo Arnox server. Vraća samo `{ app, version }`. |
| GET | `/models` | Modeli iz Ollame, s oznakama alata i vida. `503` ako Ollama nije dostupna. |
| POST | `/chat` | Chat sa streamingom (SSE), alati, upis u istoriju. |
| POST | `/tool/confirm` | Potvrda alata koji traži dozvolu (npr. pisanje u kalendar). |
| POST | `/upload` | Prilog (PDF, XLSX, CSV, slika). Tijelo do 10 MB. |
| POST | `/auth/login` | Prijava (email i lozinka). Javna ruta. |
| POST | `/auth/logout` | Odjava (opoziva sesiju). |
| GET | `/auth/me` | Račun i profil prijavljenog korisnika (uklj. `language_chosen`). |
| PATCH | `/auth/profile` | Ime, nadimak i jezik. Promjena jezika postavlja `language_chosen`. |
| PUT | `/auth/avatar` | Profilna slika (do 256 KB, JPEG ili PNG). |
| GET | `/auth/avatar` | Profilna slika. |
| GET/POST | `/admin/users` | Lista i kreiranje korisnika (samo admin). |
| GET/PATCH | `/admin/users/:id` | Uloga, onemogućavanje, jezik (samo admin). |
| GET | `/pairing-code` | ARX kod za povezivanje sa adresom iz `PUBLIC_SERVER_URL` (samo admin). |
| GET/POST/PATCH/DELETE | `/conversations`, `/conversations/:id` | Razgovori i poruke. |
| GET | `/conversations/changes` | Promjene za sinhronizaciju. |
| GET | `/favicon/...` | Ikona sajta za izvore (keširana). |
| GET/PUT | `/calendar/settings` | Postavke konektora Kalendar (režimi i izbor kalendara). |
| GET/PUT | `/reminders/settings` | Postavke konektora Podsjetnici (režimi i lista za pisanje). |
| GET | `/calendar/requests` | Telefon čeka zahtjeve kalendara i podsjetnika (dugi poziv, ~20 s). |
| POST | `/calendar/responses` | Telefon šalje odgovor na zahtjev. |

Primjer:

```bash
TOKEN=$(grep '^SERVER_TOKEN=' .env | cut -d= -f2-)
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/health
curl http://127.0.0.1:8787/ping
```

## Konfiguracija (`.env`)

| Varijabla | Zadano | Opis |
|---|---|---|
| `SERVER_TOKEN` | (obavezno) | Bearer token, najmanje 32 znaka. |
| `HOST` | `127.0.0.1` | Adresa na kojoj server sluša. Za telefon preko Tailscalea: Tailscale IP ovog Maca. Upozorenje se ispiše ako nije loopback. |
| `PORT` | `8787` | Port. |
| `CORS_ORIGINS` | prazno | Zarezom odvojeni origin-i (`http://localhost:8081`). Nikad `*`. |
| `RATE_LIMIT_PER_MINUTE` | `60` | Zahtjeva po IP-u u minuti (u memoriji). |
| `MAX_BODY_BYTES` | `16384` | Najveće tijelo zahtjeva. Veće: `413`. |
| `CHAT_MAX_BODY_BYTES` | `65536` | Najveće tijelo za `/chat`. |
| `SYNC_MAX_BODY_BYTES` | `1048576` | Najveće tijelo za sinhronizaciju poruka. |
| `DB_PATH` | `data/arnox.db` | Baza računa, istorije i postavki konektora. |
| `ATTACHMENTS_DB` | `data/attachments.sqlite` | Baza priloga. |
| `PUBLIC_SERVER_URL` | prazno | Javna adresa servera za ARX kod (npr. `http://<tailscale-ip>:8787`). Samo adresa, bez putanje. |

Vrijednosti u `.env` nikad ne idu u git i ne ispisuju se u izvještajima.

## Sigurnosna pravila

- Ollama se koristi samo preko `127.0.0.1:11434`. Klijent odbija drugu adresu.
- Redoslijed provjera: OPTIONS (preflight), rate limit, veličina tijela, metoda, token, rute.
- Token se poredi preko `crypto.timingSafeEqual`. Lozinke se heširaju (scrypt), sesije se čuvaju kao heš.
- Logovi sadrže samo metodu, putanju (bez upita), status, trajanje i metapodatke (npr. broj događaja). Nikad sadržaj poruka, imena kalendara, naslove podsjetnika, lozinke ni tokene.
- Kalendar i podsjetnici: server čuva samo postavke. Događaji i podsjetnici se čitaju i pišu na telefonu u trenutku zahtjeva.
- Odgovori imaju `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.

## Pristup s telefona

Telefon dolazi do servera preko Tailscale mreže. Server sluša na Tailscale adresi ovog Maca
(`HOST=<tailscale-ip>`), a aplikacija koristi `http://<tailscale-ip>:8787`.

Ukućani ili drugi korisnici moraju dobiti pozivnicu za tailnet iz admin konzole Tailscalea, inače kod za povezivanje
i adresa neće raditi izvan tvoje mreže.

Tunel (`--tunnel`, ngrok i slični) se ne koristi: prolazi kroz treće servise.

## Kod za povezivanje (ARX)

Admin u aplikaciji vidi kod `ARX-…` koji sadrži samo adresu servera iz `PUBLIC_SERVER_URL` u `.env`.
Kod se računa pri svakom zahtjevu i ne mijenja se bez promjene `.env`. Nakon izmjene `.env` treba ponovo pokrenuti server.

Kod pomaže samo ako je telefon u istoj Tailscale mreži (vidi gore).
