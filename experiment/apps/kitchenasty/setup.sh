npm ci || npm install
npx prisma generate --schema prisma/schema.prisma
npx prisma db push --schema prisma/schema.prisma --skip-generate --accept-data-loss
npm run build -w packages/shared
npm run build -w packages/server
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "insert into locations(id,name,slug,address,city,\"postalCode\",\"updatedAt\") values('l','L','l','a','c','1',now());"
