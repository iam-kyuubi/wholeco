# The app refuses to start unless MongoDB supports transactions, so it gets a one-node replica set of its own.
docker run -d --name rs -p 27018:27017 mongo:7 --replSet rs0
for i in $(seq 30); do docker exec rs mongosh --quiet --eval 'db.runCommand({ping:1})' && break; sleep 2; done
docker exec rs mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
for i in $(seq 30); do docker exec rs mongosh --quiet --eval 'quit(db.hello().isWritablePrimary?0:1)' && break; sleep 2; done
cd backend
npm ci || npm install
