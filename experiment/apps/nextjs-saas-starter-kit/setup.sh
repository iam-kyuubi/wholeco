export NEXT_TELEMETRY_DISABLED=1 SKIP_ENV_VALIDATION=true
npm ci || npm install
npx prisma migrate deploy
npx next build
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "insert into \"Plan\"(id,name,slug,price,interval,\"stripePriceId\",features,\"updatedAt\") values('life','Life','life',9900,'ONE_TIME','price_life','{}',now());"
