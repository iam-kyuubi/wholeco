export HUSKY=0
npm ci || npm install
npx prisma db push --skip-generate
npm run build
