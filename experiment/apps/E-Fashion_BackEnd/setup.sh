npm ci || npm install
npx tsc || true
npx tsc-alias
mkdir -p keys
openssl genrsa -out keys/private.key 2048
openssl rsa -in keys/private.key -pubout -out keys/public.key
if [ -f dist/index.js ]; then echo "require('./dist/index.js')" > start.cjs; else echo "require('./dist/src/index.js')" > start.cjs; fi
