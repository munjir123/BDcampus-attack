import { migrate, openDatabase } from './index';
import { seed } from './seed';

const db = await openDatabase();
const ran = await migrate(db);
console.log(`[${db.kind}] ${ran.length ? `applied ${ran.join(', ')}` : 'schema is up to date'}`);
if (process.argv[2] === 'seed') { await seed(db); console.log('seed data is in place'); }
await db.close();
