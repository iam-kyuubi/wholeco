export IGNORE_LINT=true IGNORE_TYPE_ERRORS=true NEXT_TELEMETRY_DISABLED=1 CYPRESS_INSTALL_BINARY=0 STRIPE_SECRET_KEY=sk_test_x NEXTAUTH_URL=http://127.0.0.1:3000/api/admin/auth NEXT_PUBLIC_SHOP_DOMAIN=http://127.0.0.1:3000 NEXTAUTH_SECRET=x NEXT_PUBLIC_NEXTAUTH_PATH=/api/admin/auth
sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
npm ci --legacy-peer-deps || npm install --legacy-peer-deps
npx prisma generate
npx prisma db push --skip-generate --accept-data-loss
npm run build
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'S'
insert into "Event"(id,title,"seatType") values(1,'E','free');
insert into "EventDate"(id,"eventId",date) values(1,1,now()+interval '30 days');
insert into "Category"(id,label,price) values(1,'C',20);
insert into "CategoriesOnEvents"("eventId","categoryId") values(1,1);
S
