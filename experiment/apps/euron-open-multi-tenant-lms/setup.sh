npm i -g pnpm@9.15.0
pnpm install --frozen-lockfile || pnpm install --no-frozen-lockfile
npx tsx db/migrate.ts
cd apps/learner-api
npx tsc || test -f dist/index.js
