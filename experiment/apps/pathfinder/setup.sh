export NEXT_TELEMETRY_DISABLED=1
npx -y pnpm@9 install --frozen-lockfile || npx -y pnpm@9 install --no-frozen-lockfile
npx prisma db push --skip-generate
npx prisma generate
npx next build
