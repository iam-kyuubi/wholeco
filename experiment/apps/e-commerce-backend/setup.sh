# The app is written for Atlas, a replica set, so it gets one here.
docker run -d -p 27018:27017 mongo:7 --replSet rs0 --bind_ip_all
for i in $(seq 30); do docker exec "$(docker ps -q --filter publish=27018)" mongosh --quiet --eval 'try{rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})}catch(e){};if(!db.hello().isWritablePrimary)quit(1)' && break || sleep 1; done
npm ci || npm install
