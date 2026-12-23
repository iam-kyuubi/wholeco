export MONGODB_URL=mongodb://127.0.0.1:27017/app PAYLOAD_SECRET=x STRIPE_SECRET_KEY=sk_test_x RESEND_API_KEY=x NEXT_PUBLIC_SERVER_URL=http://127.0.0.1:3000 PORT=3000 STRIPE_PRODUCT_KEY=price_fee
npm ci --legacy-peer-deps || npm install --legacy-peer-deps
# At this commit its database adapter needs a newer Payload than the one it pins, and does not start. Use the adapter made for its version.
npm install --no-save --legacy-peer-deps @payloadcms/db-mongodb@1.7.5
# Its lock file is out of date, so a fresh install picks a newer prettier that its receipt email cannot load. Use the locked one.
npm install --no-save --legacy-peer-deps @payloadcms/db-mongodb@1.7.5 prettier@3.4.2
# Its settings file leaves the site's own address for the owner to fill in.
echo 'module.exports.images.remotePatterns[1].hostname = "example.com"' >> next.config.js
npm run build:payload
# The type check fails at this commit, and still writes the server.
npm run build:server || true
npm run copyfiles
# The pages fail the same type check. The payment code is in the server built above, so skip it for the pages.
echo 'module.exports.typescript = { ignoreBuildErrors: true }; module.exports.eslint = { ignoreDuringBuilds: true }' >> next.config.js
# Two pages also cannot be prepared ahead of time, so render them on request.
echo 'export const dynamic = "force-dynamic";' >> src/app/layout.tsx
npm run build:next
ls .next/BUILD_ID
# Its receipt email fails in the background after every purchase, and Next then stops the server. Keep it up, as a host that restarts it would.
sed -i 's/process.exit(1)/void 0/' node_modules/next/dist/lib/setup-exception-listeners.js
! grep -n 'process.exit' node_modules/next/dist/lib/setup-exception-listeners.js
