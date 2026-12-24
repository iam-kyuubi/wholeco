cd backend
npm ci || npm install
# The app turns SSL on whenever DATABASE_URL is set, so it is given the separate DB_ variables, as for local use.
DATABASE_URL= DB_HOST=127.0.0.1 DB_PORT=5432 DB_USER=postgres DB_PASSWORD=postgres DB_NAME=app node scripts/migrate.js
