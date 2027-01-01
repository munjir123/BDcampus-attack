# Architecture

```
shared/   Types, balance values, battle formula, campus network, borders. Used by both sides.
server/   Express REST API, Socket.IO, game engine, PostgreSQL.
client/   React, Tailwind, Framer Motion, Leaflet.
```

## One rule: the server decides

The client sends an intent ("Tech Invasion on KUET"). The server checks it, rolls the result, and
sends back what changed. The client uses the same formula from `shared/` only to preview odds.

```
click → socket match:action → MatchManager → engine.applyAction → Effects
                                                ├─ match:patch to every player in the match
                                                └─ one database transaction, at most 3 s later
```

| Part | File | Job |
|---|---|---|
| Engine | `server/src/engine/engine.ts` | Pure rules. No database, network or clock, so tests can run whole matches in milliseconds. |
| AI | `server/src/engine/ai.ts` | Scores its options every few seconds and plays through the same checks as a person |
| Match manager | `server/src/game/manager.ts` | Ticks live matches each second, sends patches, saves, settles rewards and ratings |
| Lobby | `server/src/game/lobby.ts` | Quick-match queue and private rooms |
| Progress | `server/src/game/progress.ts` | Missions, badges, levels |
| Map | `client/src/map/` | Territories (Voronoi cells clipped to the border), markers, links, battle effects on canvas |

Solo matches advance only while their player is connected. Multiplayer matches never pause; two
minutes offline counts as leaving.

## Browser edition

`client/vite.browser.config.ts` builds the game with its server inside the page. The route, match, AI,
progress and migration code is the real code from `server/src`, not a copy. Only what Node provides is
replaced, by small files in `client/browser/shims`: Express routing, Socket.IO (one in-page connection),
`node:crypto`, and sign-in, which becomes just a commander name. `client/browser/transport.ts` starts it
all on PGlite and saves to IndexedDB, at most a few seconds behind. One tab at a time holds the save.
Players can change their own save with browser tools, so its leaderboard is for fun.

Server files shared this way (`server/src/{game,engine,routes}`, `sockets.ts`, `db/core.ts`, `db/seed.ts`)
must not import Node modules other than `node:crypto`.

## Adding a university

Use the dashboard or the CSV. The link network is a Gabriel graph computed from coordinates, and
territories, divisions and match sizes are derived from the list, so no code changes.

## Fair play

- The server checks ownership, range, price, cooldown and target for every action.
- Each action has an ID. A repeat returns the first answer and is not charged twice.
- Each connection has an action budget. Floods, malformed messages and impossible moves are recorded
  for admins.
- Coins and energy inside a match are separate from the account, so a rich account has no head start.
  Bought items are limited to three per match.
- Quick match pairs close ratings first and widens the gap as people wait. Only quick matches change
  ratings.
- A live win in under two minutes, or without a capture, pays no win bonus. This stops two accounts
  from trading wins.
- Rivals' resources are never sent to other players.

## Accounts

Passwords use bcrypt. Access tokens last 20 minutes and live in memory. The refresh token is an
httpOnly cookie that changes at each use; using an old one signs out that whole session chain and is
recorded. Sign-in attempts are rate-limited, and suspending a player disconnects them at once.

## REST API

All under `/api`, JSON, with `Authorization: Bearer <token>` unless noted.

| Method and path | Purpose |
|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Account access (no token) |
| `GET /health`, `GET /bootstrap` | Status; universities and rules (no token) |
| `GET`, `PATCH /me` · `POST /daily` | Profile; daily reward |
| `GET`, `POST /matches` · `GET /matches/:id` | List, start and read matches |
| `POST /matches/:id/actions` · `/forfeit` · `GET /matches/:id/battles` | Act, give up, history |
| `GET /universities/:id/stats` | Campus statistics across all matches |
| `GET /missions` · `POST /missions/:id/claim` | Missions and badges |
| `GET /inventory` · `POST /shop` | Items |
| `GET /leaderboard` | Boards by period and division |
| `GET /notifications` · `POST /notifications/read` · `GET /feed` | Messages; latest captures |
| `/admin/*` | Admins only, see `server/src/routes/admin.ts` |

Socket events: `match:join`, `match:leave`, `match:action`, and `lobby:get`, `queue`, `create`, `join`,
`start` and `leave`. The server sends `match:patch`, `match:reward`, `lobby:state`, `lobby:matched`,
`profile:changed` and `toasts`.

## Database

Migrations are plain SQL in `server/src/db/migrations`, applied in name order, once each. To change
the schema, add `002_something.sql`. The embedded PGlite is PostgreSQL itself, so both use the same SQL.

## Tests

`npm test` uses an in-memory database. To run the API tests on a real server, pass an **empty,
disposable** database, because its contents are erased:

```bash
TEST_DATABASE_URL=postgres://user:password@localhost:5432/campus_test npm test
```
