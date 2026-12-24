export NEXT_TELEMETRY_DISABLED=1 DIRECT_URL="$DATABASE_URL" ADMIN_EMAIL=host@example.com HOST_TIMEZONE=UTC BOOKKIT_CALENDAR=memory
npm ci || npm install
npx prisma migrate deploy
# The project's own bootstrap: a host, its working hours and one meeting type, then given a price.
npm run seed
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c 'update "MeetingType" set "priceCents"=5000'
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c 'create database seeded template app'
npx next build
