export HUSKY=0 DIRECT_URL="$DATABASE_URL" COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack enable
pnpm install --frozen-lockfile --filter fintrack-api... || pnpm install --filter fintrack-api...
pnpm --filter @fintrack/types run build
cd apps/api
pnpm run prisma:generate
pnpm run prisma:migrate:deploy
pnpm run build
