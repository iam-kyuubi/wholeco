export DIRECT_URL="$DATABASE_URL" STRIPE_SECRET_KEY=sk_test_x GOOGLE_CLIENT_ID=x GOOGLE_CLIENT_SECRET=x NEXTAUTH_SECRET=x
npm ci || npm install
npx prisma generate
npx prisma db push
npx next build
