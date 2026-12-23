export DATABASE_URL="file:$PWD/../out/base.db" DATABASE_PROVIDER=sqlite DEMO_MODE=true DEMO_HOST_EMAIL=host@example.com DEMO_HOST_PASSWORD='Demo-pass-12345' AUTH_SECRET=0123456789abcdef0123456789abcdef
npm ci || npm install
npx prisma generate
# The pages import both database clients, even in local mode.
npx prisma generate --schema prisma/postgresql/schema.prisma
npx prisma migrate deploy
npx tsx prisma/seed.ts
# It hides the reason for an error; print it, so a failed setup can be understood.
sed -i 's/console.error("Unhandled API error", {/console.error(error, {/' apps/web/src/server/http.ts
# A development build made ahead of time, so runs do not compile pages again.
sed -i 's/^export default nextConfig;/nextConfig.experimental = { allowDevelopmentBuild: true };\nexport default nextConfig;/' apps/web/next.config.ts
export NEXT_TELEMETRY_DISABLED=1 BOOKING_CAPABILITY_SECRET=0123456789abcdef0123456789abcdefx EMAIL_TOKEN_SECRET=0123456789abcdef0123456789abcdefy TOKEN_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000 CALENDAR_PROVIDER=local EMAIL_PROVIDER=local PAYMENTS_PROVIDER=stripe STRIPE_SECRET_KEY=sk_test_x STRIPE_WEBHOOK_SECRET=whsec_x
cd apps/web && NODE_ENV=development npx next build
