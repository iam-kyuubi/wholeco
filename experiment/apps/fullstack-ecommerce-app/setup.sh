npm ci || npm install
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f db/schema.sql
# Cart numbers start far from user numbers: the payment names both, and they must not be confused when matching.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qc "alter sequence carts_id_seq restart with 1000000"
