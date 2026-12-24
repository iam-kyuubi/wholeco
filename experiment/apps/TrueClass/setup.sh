# The app talks to Redis over Upstash's REST protocol, so a small proxy puts that protocol in front of the local Redis.
docker run -d -p 8079:80 --add-host=host.docker.internal:host-gateway -e SRH_MODE=env -e SRH_TOKEN=x -e SRH_CONNECTION_STRING=redis://host.docker.internal:6379 hiett/serverless-redis-http:0.0.10
for f in drizzle/migrations/*.sql; do psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$f"; done
cat > .env.production.local <<'ENV'
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_GOOGLE_CLIENT_ID=x
GOOGLE_CLIENT_SECRET=x
NEXT_PUBLIC_STRIPE_PK=pk_test_xxxxxxxx
STRIPE_SECRET_KEY=sk_test_xxxxxxxx
STRIPE_WEBHOOK_SECRET=whsec_wholeco_test
BETTER_AUTH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
BETTER_AUTH_URL=http://localhost:3000
RESEND_API_KEY=re_x
RESEND_FROM_EMAIL=noreply@example.com
PAYLOAD_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
MONGO_URL=mongodb://127.0.0.1:27017/payload
ENABLE_S3=false
MUX_TOKEN_ID=x
MUX_TOKEN_SECRET=x
MUX_WEBHOOK_SIGNING_SECRET=x
MUX_JWT_KEY_ID=x
MUX_JWT_KEY=x
UPSTASH_REDIS_REST_URL=http://127.0.0.1:8079
UPSTASH_REDIS_REST_TOKEN=x
ENV
export NEXT_TELEMETRY_DISABLED=1 HUSKY=0 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack enable
pnpm install --frozen-lockfile || pnpm install
pnpm build
# A MongoDB driver for the test story only, in its own folder, since pnpm does not expose the app's.
npm install --prefix .wholeco --no-save mongodb@6 && echo "{}" > .wholeco/package.json
