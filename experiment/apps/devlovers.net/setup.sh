cd frontend
export GMAIL_USER=x@example.com GMAIL_APP_PASSWORD=x EMAIL_FROM=x@example.com NEXT_TELEMETRY_DISABLED=1 APP_ENV=local DATABASE_URL_LOCAL="$DATABASE_URL" AUTH_SECRET=0123456789abcdef0123456789abcdef
npm ci || npm install --legacy-peer-deps
npx drizzle-kit migrate
export -n DATABASE_URL; DB="$DATABASE_URL"; unset DATABASE_URL
export SHOP_STATUS_TOKEN_SECRET=0123456789abcdef0123456789abcdef CSRF_SECRET=0123456789abcdef0123456789abcdef NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_0123456789abcdef APP_ORIGIN=http://127.0.0.1:3000 NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
psql "$DB" -v ON_ERROR_STOP=1 <<'S'
insert into users(id,name,email,role) values('admin','Staff','staff@example.com','admin');
insert into products(id,slug,title,image_url,price,stock) values('11111111-1111-4111-8111-111111111111','p','P','https://example.com/p.png',20,1000000);
insert into product_prices(product_id,currency,price_minor,price) values('11111111-1111-4111-8111-111111111111','USD',2000,20),('11111111-1111-4111-8111-111111111111','UAH',80000,800);
S
npm run build
