npx --yes pnpm@9 install --frozen-lockfile || npx --yes pnpm@9 install --no-frozen-lockfile
npx prisma db push --skip-generate
npm run build
