export DATABASE_URL="file:$PWD/../out/base.db" DATABASE_PROVIDER=sqlite DEMO_MODE=true DEMO_HOST_EMAIL=host@example.com DEMO_HOST_PASSWORD='Demo-pass-12345' AUTH_SECRET=0123456789abcdef0123456789abcdef
npm ci
npx prisma generate
npx prisma migrate deploy
npx tsx prisma/seed.ts
