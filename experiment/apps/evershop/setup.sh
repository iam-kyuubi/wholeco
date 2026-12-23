export HUSKY=0 DB_HOST=127.0.0.1 DB_PORT=5432 DB_USER=postgres DB_PASSWORD=postgres DB_NAME=app DB_SSLMODE=disable
mkdir -p config themes extensions public media
npm install
npm run compile:db
npm run compile
npm run build
PORT=3999 NODE_ENV=production node ./packages/evershop/dist/bin/start/index.js > ../out/first-start.log 2>&1 &
for i in $(seq 90); do curl -sf -o /dev/null http://127.0.0.1:3999/ && break; sleep 1; done
HASH=$(node -e "import('bcryptjs').then(b=>console.log((b.default??b).hashSync('Admin-pass-123',10)))")
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "insert into admin_user(email,password,full_name,status) values('admin@example.com','$HASH','A',true)"
node ../experiment/apps/evershop/seed.mjs http://127.0.0.1:3999
pkill -f evershop/dist || true
