export NEXT_TELEMETRY_DISABLED=1
# Prisma writes to MongoDB need a replica set, which the shared service is not.
docker run -d -p 27018:27017 mongo:7 --replSet rs0 --bind_ip_all
for i in $(seq 30); do docker exec "$(docker ps -q --filter publish=27018)" mongosh --quiet --eval 'try{rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})}catch(e){};if(!db.hello().isWritablePrimary)quit(1)' && break || sleep 1; done
export DATABASE_URL="mongodb://127.0.0.1:27018/app?directConnection=true" STRIPE_SECRET_KEY=sk_test_x NEXTAUTH_SECRET=x NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_x
npm ci --legacy-peer-deps || npm install --legacy-peer-deps
npx prisma db push
npx next build
