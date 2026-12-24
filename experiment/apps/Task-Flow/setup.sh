cd apps/api
export DIRECT_URL="$DATABASE_URL"
npm ci || npm install
npx prisma generate
npx prisma migrate deploy
npx tsc
