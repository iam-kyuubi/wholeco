npm ci || npm install
# Start once so the app creates its own tables before several copies run at the same time.
NODE_ENV=production JWT_SECRET=$(printf 'j%.0s' {1..48}) ENCRYPTION_KEY=$(head -c 32 /dev/zero | base64) PORT=3999 timeout 25 node src/index.js || [ $? = 124 ]
psql "$DATABASE_URL" -c 'select count(*) from workspaces'
