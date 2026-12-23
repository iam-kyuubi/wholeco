export MONGODB_URL=mongodb://127.0.0.1:27017/app PAYLOAD_SECRET=x STRIPE_SECRET_KEY=sk_test_x RESEND_API_KEY=x NEXT_PUBLIC_SERVER_URL=http://127.0.0.1:3000 PORT=3000 STRIPE_PRODUCT_KEY=price_fee
npm ci --legacy-peer-deps || npm install --legacy-peer-deps
npm run build
