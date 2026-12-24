export NEXT_TELEMETRY_DISABLED=1 BETTER_AUTH_SECRET=secret BETTER_AUTH_URL=http://127.0.0.1:3000 GITHUB_CLIENT_ID=x GITHUB_CLIENT_SECRET=x RESEND_API_KEY=re_x EMAIL_FROM=a@example.com ARCJET_KEY=ajkey_x AWS_ACCESS_KEY_ID=x AWS_SECRET_ACCESS_KEY=x AWS_ENDPOINT_URL_S3=https://s3.example.com AWS_REGION=auto NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES=x STRIPE_SECRET_KEY=sk_test_x STRIPE_WEBHOOK_SECRET=whsec_x
npx -y pnpm@10 install --frozen-lockfile || npx -y pnpm@10 install --no-frozen-lockfile
npx prisma generate
npx prisma db push
npx next build
