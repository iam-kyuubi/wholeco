cd backend
export DATABASE_URL
npm ci || npm install
npx prisma db push
npx nest build
ls dist/main.js
