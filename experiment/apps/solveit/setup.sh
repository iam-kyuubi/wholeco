cd web
# The app refuses to build unless every one of its settings is present. These are placeholders.
export AUTH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx AUTH_GITHUB_ID=x AUTH_GITHUB_SECRET=x AUTH_GOOGLE_ID=x AUTH_GOOGLE_SECRET=x NEXTAUTH_URL=http://localhost:3000 STRIPE_SECRET_KEY=sk_test_x STRIPE_SOLVER_PRICE_ID=price_solver STRIPE_SOLVER_PLUS_PRICE_ID=price_plus STRIPE_WEBHOOK_SECRET=whsec_x STRIPE_CONNECT_WEBHOOK_SECRET=whsec_y GMAIL_APP_PASSWORD=x GMAIL_APP_EMAIL=a@example.com GO_API_URL=http://127.0.0.1:1 PRODUCTION_URL=http://localhost:3000 Turn_Token_ID=x Turn_API_Token=x REDIS_URL=redis://127.0.0.1:6379 TURNSTILE_SECRET_KEY=x STRIPE_TEST_MODE=true NEXT_PORT=3000
npx --yes pnpm@10 install --frozen-lockfile || npx --yes pnpm@10 install --no-frozen-lockfile
npx drizzle-kit migrate
npm run build
