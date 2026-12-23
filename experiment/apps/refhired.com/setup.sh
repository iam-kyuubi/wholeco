export NEXT_TELEMETRY_DISABLED=1 STRIPE_SECRET_KEY=sk_test_x STRIPE_WEBHOOK_SECRET=whsec_x AUTH_SECRET=x AUTH_RESEND_KEY=re_x RESEND_API_KEY=re_x POSTGRES_PRISMA_URL="$DATABASE_URL" POSTGRES_URL_NON_POOLING="$DATABASE_URL" HUSKY=0
npm i -g pnpm@10.12.4
pnpm install --filter "@refhiredcom/web..." --ignore-scripts --no-frozen-lockfile
# The project's code imports the client from its usual place, while the schema writes it elsewhere.
sed -i '/^ *output *=/d' packages/prisma/schema.prisma
(cd packages/prisma && npx prisma db push --schema=./schema.prisma --accept-data-loss)
cd apps/web
npx next build
