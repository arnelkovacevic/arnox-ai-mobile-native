# Brave Search: podešavanje web pretrage

Server koristi Brave Search API za web pretragu. Ključ se čuva samo na serveru, u `server/.env`. Aplikacija ključ nikad ne vidi.

## 1. Nalog i plan

1. Napravi nalog na Brave Search API sajtu.
2. Izaberi plan **Search** (ne Answers). Plan Search ima besplatni mjesečni kredit; iznad njega se plaća po zahtjevu. Cijene i uslove provjeri na sajtu, jer se mogu mijenjati.
3. Napravi API ključ za Search plan. Ključ mora biti aktivan, a plan odabran (bez toga Brave vraća grešku `SUBSCRIPTION_TOKEN_INVALID`).

## 2. Ključ u `server/.env`

Dodaj jedan red (bez navodnika i bez razmaka oko `=`):

```
BRAVE_API_KEY=ovdje_ide_kljuc
```

Ključ nikad ne lijepi u chat, u kod, niti u git. Fajl `server/.env` je u `.gitignore`. Primjer bez vrijednosti je u `server/.env.example`.

## 3. Restart servera

Server čita `.env` pri pokretanju, pa poslije izmjene treba restart:

```
cd server
npm run build
npm run start
```

Provjera: server pokrenut, `GET /health` vraća 200.

## 4. Kako radi

- Ako je `BRAVE_API_KEY` postavljen, pretraga ide preko Brave-a. Ako nije, koristi se DuckDuckGo.
- Greška Brave-a ne prebacuje automatski na DuckDuckGo. Model dobija `web_provider_failed`.
- Svaki poziv Brave-u se broji u `server/data/web-usage.json` (mjesečno). Brojač vidi se u aplikaciji: Postavke → Alati → Pretraga na webu.
- Brojač broji pozive koje šalje server, uključujući neuspjele. Stvarni kredit je na Brave sajtu i tu je mjerodavna brojka.
- U logu (`server/server.log`) se bilježi samo HTTP status i tehnička polja greške, npr. `WEB brave_http_status 422 code="SUBSCRIPTION_TOKEN_INVALID"`. Ključ i upit se ne bilježe.

## 5. Ako pretraga ne radi

| Greška u logu | Šta znači | Šta uraditi |
|---|---|---|
| `SUBSCRIPTION_TOKEN_INVALID` | Ključ nije ispravan ili plan nije aktivan | Napravi novi ključ za Search plan i zamijeni red u `.env`, pa restart |
| `brave_http_status 429` | Previše zahtjeva u kratkom roku | Sačekaj minut, pa pokušaj ponovo |
| `web_provider_failed` bez `brave_http_status` | Mreža ili Brave nije dostupan | Provjeri internet na Mac-u i pokušaj kasnije |

## 6. Promjena brojača

Brojač se postavlja u `server/data/web-usage.json`, u obliku:

```
{"month":"2026-12","searches":9}
```

Poslije izmjene obavezno restart servera, jer server drži brojač u memoriji i pri sljedećem pozivu bi prepisao fajl.
