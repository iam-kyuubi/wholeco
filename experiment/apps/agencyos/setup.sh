cd agencyos
npm ci || npm install
# The committed lockfile hoists a second, older copy of the Nest core for one plugin, and the app then cannot start.
# Both names are pointed at the version the API declares.
for p in core common; do rm -rf node_modules/@nestjs/$p; ln -s ../../apps/api/node_modules/@nestjs/$p node_modules/@nestjs/$p; done
cd apps/api
npx prisma generate
npx prisma migrate deploy
npm run build
