# CAMPUS ATTACK: Bangladesh University Strategy Game

A real-time strategy game on a real map of Bangladesh. Start from your home campus, attack along the
network of 141 universities, defend what you take, and control the country. It is fiction: every
"attack" is a move in the game, and nothing touches a real system. The game is not affiliated with any
university.

## Play online

**https://munjir123.github.io/BDcampus-attack/**

The **browser edition** is the whole game as a static website, with no server and no account: the same
rules, AI, campaign, missions, badges and leaderboard run inside the page, on an embedded database.
Progress is saved in the player's own browser. It leaves out what needs a shared server: live
multiplayer and the admin dashboard.

```bash
npm run build:browser
```

Put the `client/dist-browser` folder on any static host over HTTPS. All paths are relative, so a
subfolder such as GitHub Pages works. The site above is served from the `gh-pages` branch: to update it,
replace that branch's files with a new `client/dist-browser`, including an empty `.nojekyll` file. The first visit downloads about 20 MB, or about 7 MB from a host that compresses files.

## Play it in two commands

You need **Node.js 22.12 or newer**. You do not need to install a database.

```bash
npm install
```

```bash
npm run dev
```

Open **http://localhost:5173**. The first start creates the database, runs the migrations, and adds
the universities and sample accounts.

| Sample account | Password | Role |
|---|---|---|
| `player1@campusattack.local` | `Player#2025` | Player (PadmaRaider, University of Dhaka) |
| `player2@campusattack.local` | `Player#2025` | Player (SundarbanFox, Khulna University) |
| `admin@campusattack.local` | `Admin#2025` | Admin; the dashboard is at `/admin` |

To try multiplayer alone, sign in as player 1 in one browser and player 2 in a private window. One
creates a private room and the other joins with the code.

## How to play

1. Choose a mode on **Home**. Campaign chapter 1 is the gentlest start.
2. Select a **pulsing** campus on the map. Pulsing means it is linked to one of yours.
3. Choose an attack. The panel shows the chance to land and the expected damage first.
4. Wear the defense down, then finish with an attack that can capture.
5. Select your own campuses to defend or upgrade them.

| Mode | Goal |
|---|---|
| Campaign | Nine chapters, from Sylhet to the whole country |
| Bangladesh Conquest | Every campus, three AI rivals; hold half the map |
| Division War | Control 60% of one division (all eight are playable) |
| Multiplayer | 2–4 live players, by quick match or room code; AI fills empty places if allowed |
| AI Challenge | Choose the battlefield, 1–3 rivals and one of four difficulties |
| Time Attack | Three minutes, no rivals; capture all you can |

Full rules and numbers: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Server on :4000 and client on :5173, both with live reload |
| `npm run build` | Production build of client and server |
| `npm run build:browser` | The browser edition, as static files in `client/dist-browser` |
| `npm run dev:browser -w client` | The browser edition on :5174 with live reload |
| `npm start` | Runs the production build; the server also serves the client |
| `npm run migrate` | Applies database migrations (also runs at every start) |
| `npm run seed` | Adds missing universities, missions and sample accounts |
| `npm test` | Data, engine and API/socket tests |
| `npm run typecheck` | TypeScript checks for the whole project |
| `npm run balance` | Plays AI-only matches and reports how balanced the attacks are |

## Settings

Copy `.env.example` to `.env` to change anything. In development, every value is optional.

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Empty means the embedded PostgreSQL (PGlite) in `.data/`. Required in production. |
| `JWT_SECRET` | Signs access tokens, 32+ characters. Required in production; generated locally otherwise. |
| `PORT` | Server port, default 4000 |
| `CORS_ORIGINS` | Other origins allowed to call the API |
| `TRUST_PROXY` | Number of reverse proxies in front, so rate limits see the real IP address |
| `COOKIE_SECURE` | `0` allows the sign-in cookie over plain HTTP. Default is on in production. |
| `SEED_SAMPLE_ACCOUNTS` | `1` or `0`. Default is on in development and off in production. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates the first admin in production |
| `VITE_TILE_URL`, `VITE_TILE_ATTRIBUTION` | Street map tiles. Read when the client is built. |

**To use your own PostgreSQL** (13 or newer), set `DATABASE_URL`, then run `npm run dev`. The tables
are created at start.

```bash
createdb campus_attack
```

```bash
DATABASE_URL=postgres://user:password@localhost:5432/campus_attack npm run dev
```

**Map tiles.** The default is OpenStreetMap, which needs no key. Their
[tile policy](https://operations.osmfoundation.org/policies/tiles/) covers light use, so a public
launch should use a tile provider of its own. Without internet access, the game uses the Bangladesh
map that ships with the project, and everything stays playable.

## Production

```bash
npm ci && npm run build
```

```bash
NODE_ENV=production DATABASE_URL=postgres://... JWT_SECRET=$(openssl rand -hex 32) ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a strong one' npm start
```

Keep `JWT_SECRET` the same between restarts, or everyone is signed out. Serve it over HTTPS, and let
the proxy pass WebSocket upgrades for `/socket.io`.

Or use Docker, which includes PostgreSQL:

```bash
JWT_SECRET=$(openssl rand -hex 32) docker compose up --build
```

The compose file turns the sample accounts on. Set `SEED_SAMPLE_ACCOUNTS=0` before you let other
people in.

## Admin dashboard

Sign in as an admin and open `/admin`. You can add, edit, move and retire universities by clicking the
map; edit players, roles, resources and suspensions; tune every attack, defense and economy value;
manage missions; watch battles; moderate leaderboards; and review suspicious activity. Every change is
logged. New balance values apply to matches started afterwards.

## Universities and map data

- `server/data/universities.csv` is the starting list. Later changes belong in the dashboard. New rows
  are added at the next start. Campuses you edited or deleted in the dashboard stay that way.
- **Coordinates are approximate.** Each one was checked to lie inside its district, not surveyed.
  Correct any of them in the dashboard.
- Borders come from [geoBoundaries](https://www.geoboundaries.org) (CC BY 4.0), simplified.
  `scripts/geo/build.sh` rebuilds them.
- Street tiles are © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

## Limits to know about

- Live matches are held in the memory of **one server process** and saved to the database every three
  seconds. Running several servers would need matches pinned to a server and a shared Socket.IO adapter.
- There is no password reset by email. An admin cannot see passwords, and players can change their own
  in Settings.

How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
