export DATABASE_URL="file:$PWD/../out/base.db"
npx -y pnpm@8.15.0 install --no-frozen-lockfile
cd packages/database
npx prisma generate
npx prisma db push --skip-generate
npx tsc || test -f dist/index.js
cd ../../apps/api-gateway
npx nest build || test -f dist/main.js
