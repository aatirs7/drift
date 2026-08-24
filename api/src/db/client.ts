import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';

import * as schema from './schema';

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is not set. Copy api/.env.example to api/.env.local.');
}

// neon-http over the pooled endpoint. Serverless functions are short lived and
// each invocation is a fresh connection, so pooling belongs on Neon's side.
export const db = drizzle(neon(url), { schema });
export { schema };
