export NEXT_TELEMETRY_DISABLED=1 STRIPE_SECRET_KEY=sk_test_x NEXTAUTH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx AUTH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx DIRECT_URL="$DATABASE_URL" HUSKY=0
npm ci || npm install
npx prisma generate
npx prisma db push --accept-data-loss
npx next build
