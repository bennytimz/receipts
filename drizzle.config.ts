import { defineConfig } from 'drizzle-kit';

// Migrations are written where Netlify Database applies them automatically
// on deploy. Once a migration has shipped it is never edited.
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.ts',
  out: 'netlify/database/migrations',
});
