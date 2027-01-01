import { createApp } from './app';
import { migrate, openDatabase } from './db';
import { seed } from './db/seed';
import { env } from './lib/env';

const db = await openDatabase();
const ran = await migrate(db);
if (ran.length) console.log(`[db] applied ${ran.join(', ')}`);
await seed(db);
const game = await createApp(db);
game.http.listen(env.port, () => console.log(`CAMPUS ATTACK server on http://localhost:${env.port}  (${db.kind === 'pglite' ? 'embedded PostgreSQL' : 'PostgreSQL'})`));

let closing = false;
const stop = async () => {
  if (closing) return;
  closing = true;
  await game.close().catch((e) => console.error(e)); // saves every running match
  await db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
