import { getMigrations } from 'better-auth/db/migration';

import { auth } from '../lib/auth.ts';
import { createTables } from '../lib/db.ts';

const { runMigrations } = await getMigrations(auth().options);
await runMigrations();
createTables();
