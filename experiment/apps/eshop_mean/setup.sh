export HUSKY=0
npm ci || npm install
npm run db:migrate
echo '{"compilerOptions":{"experimentalDecorators":true,"emitDecoratorMetadata":true,"esModuleInterop":true,"module":"commonjs","target":"es2018"}}' > tsconfig.seed.json
npx tsx --tsconfig tsconfig.seed.json server/scripts/db-seed.ts
npm run build:server
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'S'
insert into users(email,password_hash,roles) values('admin@example.com','x','{admin}');
insert into products(id,title_url,tags,main_image_url,main_image_name) values('11111111-1111-4111-8111-111111111111','p','{}','','');
insert into product_translations(product_id,lang,title,description,description_full,regular_price,sale_price,on_sale,stock,visibility) values('11111111-1111-4111-8111-111111111111','en','P','d','{}',25,20,true,'onStock',true);
S
