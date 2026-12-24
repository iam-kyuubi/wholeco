export NEXT_TELEMETRY_DISABLED=1
npm ci || npm install
npx prisma generate
npx prisma db push
npx next build
