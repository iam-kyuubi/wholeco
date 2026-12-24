export NEXT_TELEMETRY_DISABLED=1 MONGODB_URI=mongodb://127.0.0.1:27017/app MONGODB_DB=app
npm ci || npm install
npx tsx scripts/seed.ts
npx next build
