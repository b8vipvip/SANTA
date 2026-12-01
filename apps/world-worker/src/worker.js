import {randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {getWorldSeed,initializeWorld,advanceWorldTick,hashWorldSnapshot} from "../../../packages/world-core/src/index.js";
export {hashWorldSnapshot};
function validateSnapshot(snapshot,worldId,expectedHash){
 if(!snapshot||snapshot.worldId!==worldId||!Number.isInteger(snapshot.worldTick)||snapshot.worldTick<0)throw new Error("persisted world snapshot has invalid identity or tick");
 if(hashWorldSnapshot(snapshot)!==expectedHash)throw new Error("persisted world snapshot hash mismatch");
}
function buildEvents(previous,next,snapshotHash){
 const known=new Set((previous.events??[]).map(event=>event.eventId));
 const domainEvents=(next.events??[]).filter(event=>event.eventId&&!known.has(event.eventId)).map(event=>({
  worldId:next.worldId,eventId:event.eventId,worldTick:next.worldTick,eventType:event.eventType??"world_event",payload:event
 }));
 domainEvents.push({worldId:next.worldId,eventId:"world_tick:"+next.worldTick,worldTick:next.worldTick,eventType:"world_tick_committed",payload:{worldVersion:next.worldVersion,worldTime:next.worldTime,snapshotHash}});
 return domainEvents;
}
export async function advanceOneWorldTick({repository,worldId=getWorldSeed().worldId,ownerId=randomUUID(),leaseSeconds=30,hours=24}){
 if(!repository)throw new TypeError("repository is required");
 const lease=await repository.acquireWorldLease(worldId,ownerId,leaseSeconds),fencingToken=Number(lease.fencing_token??lease.fencingToken);
 try{
  let saved=await repository.getWorldSnapshot(worldId),current,previousHash;
  if(!saved){
   current=initializeWorld(getWorldSeed());previousHash=hashWorldSnapshot(current);
   const initialized=await repository.initializeWorldSnapshot({snapshot:current,snapshotHash:previousHash,ownerId,fencingToken});
   if(!initialized.initialized)saved=await repository.getWorldSnapshot(worldId);
  }
  if(saved){current=saved.snapshot;previousHash=saved.snapshot_hash??saved.snapshotHash;validateSnapshot(current,worldId,previousHash);}
  if(!current)throw new Error("world snapshot initialization did not produce a snapshot");
  const next=advanceWorldTick(current,{hours}),snapshotHash=hashWorldSnapshot(next),events=buildEvents(current,next,snapshotHash);
  await repository.renewWorldLease(worldId,ownerId,fencingToken,leaseSeconds);
  const committed=await repository.commitWorldTick({snapshot:next,snapshotHash,ownerId,fencingToken,expectedPreviousTick:current.worldTick,expectedPreviousHash:previousHash,events});
  return {snapshot:next,snapshotHash,commit:committed};
 }finally{await repository.releaseWorldLease(worldId,ownerId,fencingToken);}
}
export function isTransientWorldWorkerError(error){
 const code=String(error?.code??"");
 return code.startsWith("08")||new Set(["40001","40P01","55P03","53300","57P01","57P02","57P03","ECONNRESET","ECONNREFUSED","ETIMEDOUT","EPIPE","EHOSTUNREACH","ENETUNREACH","EAI_AGAIN"]).has(code);
}
function wait(ms,signal){
 if(signal?.aborted)return Promise.resolve();
 return new Promise(resolveWait=>{
  const done=()=>{clearTimeout(timer);signal?.removeEventListener("abort",done);resolveWait();};
  const timer=setTimeout(done,ms);
  if(signal?.aborted)done();else signal?.addEventListener("abort",done,{once:true});
 });
}
export async function runWorldWorker({repository,worldId=getWorldSeed().worldId,ownerId=randomUUID(),leaseSeconds=30,hours=24,intervalMs=60000,retryBaseMs=1000,retryMaxMs=30000,signal,onTick,onLeaseBusy,onRetry}){
 if(!Number.isInteger(intervalMs)||intervalMs<250)throw new RangeError("intervalMs must be at least 250ms");
 if(!Number.isInteger(retryBaseMs)||retryBaseMs<100||!Number.isInteger(retryMaxMs)||retryMaxMs<retryBaseMs)throw new RangeError("invalid worker retry backoff");
 let failures=0;
 while(!signal?.aborted){
  let result;
  try{result=await advanceOneWorldTick({repository,worldId,ownerId,leaseSeconds,hours});}
  catch(error){
   if(signal?.aborted)break;
   if(error?.statusCode===409){onLeaseBusy?.(error);await wait(intervalMs,signal);continue;}
   if(!isTransientWorldWorkerError(error))throw error;
   const delayMs=Math.min(retryBaseMs*2**Math.min(failures,10),retryMaxMs);failures++;
   onRetry?.({error,delayMs,attempt:failures});
   await wait(delayMs,signal);continue;
  }
  failures=0;onTick?.(result);
  await wait(intervalMs,signal);
 }
}
async function main(){
 const {PostgresRepository}=await import("../../../storage/postgres/repository.js");
 const repository=await PostgresRepository.connect(),controller=new AbortController(),ownerId="world-worker:"+randomUUID();
 process.once("SIGINT",()=>controller.abort());process.once("SIGTERM",()=>controller.abort());
 try{
  await repository.migrate();
  await runWorldWorker({repository,ownerId,leaseSeconds:Number(process.env.SANTA_WORLD_LEASE_SECONDS??30),hours:Number(process.env.SANTA_WORLD_TICK_HOURS??24),intervalMs:Number(process.env.SANTA_WORLD_TICK_INTERVAL_MS??60000),signal:controller.signal,
   onTick:result=>process.stdout.write(JSON.stringify({event:"world_tick_committed",...result.commit})+"\n"),
   onLeaseBusy:error=>process.stderr.write(JSON.stringify({event:"world_lease_busy",message:error.message})+"\n"),
   onRetry:retry=>process.stderr.write(JSON.stringify({event:"world_worker_retry",attempt:retry.attempt,delayMs:retry.delayMs,code:retry.error?.code??null,message:retry.error.message})+"\n")});
 }finally{await repository.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{process.stderr.write("SANTA world worker failed: "+error.message+"\n");process.exitCode=1;});
