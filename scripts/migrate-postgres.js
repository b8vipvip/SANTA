import {PostgresRepository} from "../storage/postgres/repository.js";
const repository=await PostgresRepository.connect();
try{console.log(JSON.stringify(await repository.migrate()));}
finally{await repository.close();}
