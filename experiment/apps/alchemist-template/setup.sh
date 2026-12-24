# This app runs on Deno.
npm install -g deno@2.9.6
export DATABASE_URL="${DATABASE_URL}"
deno run --allow-all db/migrate.ts
deno cache main.ts
