export HUSKY=0
npm ci || npm install
npx drizzle-kit migrate
npm run build
# Where the compiler puts the entry point depends on its settings; give it one fixed name.
[ -f dist/src/main.js ] || { mkdir -p dist/src && echo "require('../main')" > dist/src/main.js; }
