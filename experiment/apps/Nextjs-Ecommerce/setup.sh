export NEXT_TELEMETRY_DISABLED=1 STRIPE_SECRET_KEY=sk_test_x NEXTAUTH_SECRET=x RESEND_API_KEY=re_x
npm ci --legacy-peer-deps || npm install --legacy-peer-deps
npx prisma generate
npx prisma db push --skip-generate --accept-data-loss
# A plain door to the same server actions the checkout page calls. The actions themselves are untouched.
mkdir -p app/api/door
cat > app/api/door/route.ts <<'T'
import { createCheckout } from '@/server/actions/checkout'
export async function POST(request: Request) { const r = await createCheckout(await request.formData()); return Response.json(r, { status: r.success ? 200 : 500 }) }
T
npx next build
