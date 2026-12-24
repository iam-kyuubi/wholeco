export NEXT_TELEMETRY_DISABLED=1
npm ci || npm install
npx prisma migrate deploy
npx next build
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "insert into \"Restaurant\"(id,name,slug,description,\"avatarImageUrl\",\"coverImageUrl\",\"updatedAt\") values('r','R','r','d','https://example.com/a','https://example.com/c',now()); insert into \"MenuCategory\"(id,name,\"restaurantId\",\"updatedAt\") values('c','C','r',now()); insert into \"Product\"(id,name,description,price,\"imageUrl\",ingredients,\"restaurantId\",\"menuCategoryId\",\"updatedAt\") values('p','Burger','d',40,'https://example.com/p','{}','r','c',now());"
