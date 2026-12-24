export NEXT_TELEMETRY_DISABLED=1 BETTER_AUTH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx BETTER_AUTH_URL=http://127.0.0.1:3000 GOOGLE_CLIENT_ID=x GOOGLE_CLIENT_SECRET=x STRIPE_SECRET_KEY=sk_test_x NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_x
npm ci || npm install --legacy-peer-deps
npx drizzle-kit push --force
# The shop's own address is left unset here, so that each run can give its own.
npx next build
