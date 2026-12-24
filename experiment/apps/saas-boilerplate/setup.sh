export NEXT_TELEMETRY_DISABLED=1 HUSKY=0
npm ci || npm install
npx drizzle-kit migrate
npx next build
