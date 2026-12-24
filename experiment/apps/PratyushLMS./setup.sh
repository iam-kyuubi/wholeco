cat > .env <<ENV
BETTER_AUTH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
BETTER_AUTH_URL=http://localhost:3000
AUTH_GITHUB_CLIENT_ID=x
AUTH_GITHUB_CLIENT_SECRET=x
RESEND_API_KEY=re_x
ARCJET_KEY=ajkey_x
AWS_ACCESS_KEY_ID=x
AWS_SECRET_ACCESS_KEY=x
AWS_ENDPOINT_URL_S3=http://127.0.0.1:9
AWS_ENDPOINT_URL_IAM=http://127.0.0.1:9
AWS_REGION=auto
STRIPE_SECRET_KEY=sk_test_x
STRIPE_WEBHOOK_SECRET=whsec_wholeco_test
NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES=x
ENV
export NEXT_TELEMETRY_DISABLED=1
npx -y pnpm@10 install --frozen-lockfile || npx -y pnpm@10 install
npx prisma generate
npx prisma db push
npx next build
