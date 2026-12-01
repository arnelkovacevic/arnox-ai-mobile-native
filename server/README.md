# ArnoxAI-Mob server (M2: kostur)

Lokalni API server između aplikacije ArnoxAI-Mob i Ollame na ovom Macu.
M2 sadrži samo `GET /health` i `GET /models`. Chat, streaming, alati i upload dolaze u sljedećim fazama.

## Pokretanje

```bash
cd server
cp .env.example .env          # zatim upiši SERVER_TOKEN
npm install
npm test                      # testovi (lažna Ollama, bez mreže)
npm run build && npm start    # ili: npm run dev
```

Token generiši komandom `openssl rand -hex 32` i upiši ga u `.env` kao `SERVER_TOKEN`.
Najmanje 32 znaka. Server odbija da se pokrene s kraćim tokenom.

## Rute

Sve rute zahtijevaju `Authorization: Bearer <token>`. Bez tokena ili s pogrešnim tokenom: `401`.

| Metoda | Putanja | Odgovor |
|---|---|---|
| GET | `/health` | `{ status, api_version, ollama: { reachable, version } }`. Uvijek `200`, `reachable` je `false` ako Ollama ne odgovara. |
| GET | `/models` | `{ models: [{ name, parameter_size, quantization_level, supports_tools, supports_vision, capabilities_known }] }`. `503` ako Ollama nije dostupna. |

Primjer:

```bash
TOKEN=$(grep '^SERVER_TOKEN=' .env | cut -d= -f2-)
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/health
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/models
```

## Konfiguracija (`.env`)

| Varijabla | Zadano | Opis |
|---|---|---|
| `SERVER_TOKEN` | (obavezno) | Bearer token, najmanje 32 znaka. |
| `HOST` | `127.0.0.1` | Adresa na kojoj server sluša. Upozorenje se ispiše ako nije loopback. |
| `PORT` | `8787` | Port. |
| `CORS_ORIGINS` | prazno | Zarezom odvojeni origin-i (`http://localhost:8081`). Nikad `*`. |
| `RATE_LIMIT_PER_MINUTE` | `60` | Zahtjeva po IP-u u minuti (u memoriji). |
| `MAX_BODY_BYTES` | `16384` | Najveće tijelo zahtjeva. Veće: `413`. |

## Sigurnosna pravila

- Ollama se koristi samo preko `127.0.0.1:11434`. Klijent odbija drugu adresu.
- Redoslijed provjera: OPTIONS (preflight), rate limit, veličina tijela, metoda (samo GET i HEAD), token, rute.
- Token se poredi preko `crypto.timingSafeEqual`.
- Logovi sadrže samo metodu, putanju (bez upita), status i trajanje. Nikad sadržaj poruka, ni token.
- Odgovori imaju `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.

## Pristup s telefona (opis, nije pokrenuto)

Server sluša samo na `127.0.0.1`, pa telefon ne može doći do njega direktno. Preporučeni način je
Tailscale, s `tailscale serve` koji proslijeđuje HTTPS samo tvom tailnetu:

```bash
tailscale serve --bg 8787        # NIJE pokrenuto u M2; samo opis
```

Tada aplikacija koristi `https://<ime-maca>.<tailnet>.ts.net` kao adresu servera.
Napomena: kad ide preko `tailscale serve`, IP koji server vidi je loopback. Rate limit je tada zajednički za sve klijente koji dolaze preko te veze.

Tunel (`--tunnel`, ngrok i slični) se ne koristi: prolazi kroz treće servise.

## Kod za povezivanje (ARX)

Admin u aplikaciji vidi kod `ARX-…` koji sadrži samo adresu servera iz `PUBLIC_SERVER_URL` u `.env`
(npr. `PUBLIC_SERVER_URL=http://203.0.113.10:8787`). Nakon izmjene `.env` treba ponovo pokrenuti server.

Kod pomaže samo ako je telefon u istoj Tailscale mreži. Ukućani moraju dobiti pozivnicu za tailnet iz admin konzole Tailscalea.
