cd agencyos
npm ci || npm install
cd apps/api
npx prisma generate
npx prisma migrate deploy
npm run build
