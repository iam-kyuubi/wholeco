cd src/server
npm ci || npm install
npx prisma generate
npx prisma db push --skip-generate --accept-data-loss
npx tsc || test -f dist/server.js
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "insert into \"Product\"(id,name,slug,\"updatedAt\") values('p','P','p',now()); insert into \"ProductVariant\"(id,\"productId\",sku,price,stock,\"updatedAt\") values('v','p','s',20,1000000,now());"
