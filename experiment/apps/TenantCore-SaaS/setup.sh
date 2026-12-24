export NEXT_TELEMETRY_DISABLED=1
npm ci || npm install
npx prisma db push --skip-generate
npm run build
