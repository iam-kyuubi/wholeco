export AUTH_SECRET=0123456789abcdef0123456789abcdef AUTH_URL=http://127.0.0.1:3000 SKIP_ENV_VALIDATION=true REDIS_HOST=127.0.0.1 REDIS_PORT=6379 NEXT_TELEMETRY_DISABLED=1 STRIPE_SECRET_KEY=sk_test_x STRIPE_WEBHOOK_SECRET=whsec_x NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_x
npm install -g pnpm@10.12.1
pnpm install --frozen-lockfile
pnpm exec prisma migrate deploy
export BILLING_TENANT_ID=default BILLING_PROJECT_ID=default
pnpm billing:migrate
pnpm build
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'S'
insert into products(id,name,price,type,updated_at) values('pack','Credits',2000,'CREDITS_PACKAGE',now());
insert into product_product_credits_packages(id,product_id,credits_amount,updated_at) values('pack','pack',100,now());
insert into users(id,name,email,email_verified) select 'u'||i,'A','u'||i||'@example.com',now() from generate_series(1,2000) i;
S
cat > wholeco-cookies.mjs <<'J'
import { encode } from 'next-auth/jwt'
import { writeFileSync } from 'node:fs'
const salt = 'next-auth.session-token', out = []
for (let i = 1; i <= 2000; i++) out.push(await encode({ secret: process.env.AUTH_SECRET, salt, maxAge: 1e7, token: { sub: 'u' + i, id: 'u' + i, email: `u${i}@example.com`, name: 'A', isAdmin: false, isBlocked: false, createdAt: new Date(0) } }))
writeFileSync('wholeco-cookies.json', JSON.stringify(out))
J
node wholeco-cookies.mjs
