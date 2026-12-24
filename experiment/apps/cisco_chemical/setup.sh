export NEXT_TELEMETRY_DISABLED=1 DATABASE_URI="$DATABASE_URL" PAYLOAD_SECRET=x RESEND_API_KEY=re_x STRIPE_SECRET_KEY=sk_test_x STRIPE_WEBHOOK_SECRET=whsec_x NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_x
npm ci || npm install --legacy-peer-deps
npx payload migrate:create init
npx payload migrate
npx next build
