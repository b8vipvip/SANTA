import {createHash,randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {getWorldSeed,initializeWorld,advanceWorldTick} from "../../../packages/world-core/src/index.js";

function canonical(value){
 if(value===null||typeof value!=="object")return JSON.stringify(value);
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 return "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonical(value[key])).join(",")+"}";
}
export function hashWorldSnapshot(snapshot){
 return createHash("sha256").update(canonical(snapshot)).digest("hex");
}
function validateSnapshot(snapshot,worldId,expectedHash){
 if(!snapshot||snapshot.worldId!==worldId||!Number.isInteger(snapshot.worldTick)||snapshot.worldTick<0)throw new Error("persisted world snapshot has invalid identity or tick");
 if(hashWorldSnapshot(snapshot)!==expectedHash)throw new Error("persisted world snapshot hash mismatch");
}
function buildEvents(previous,next,snapshotHash){
 const known=new Set((previous.events??[]).map(event=>event.eventId));
 const domainEvents=(next.events??[]).filter(event=>event.eventId&&!known.has(event.eventId)).map(event=>({
  worldId:next.worldId,eventId:event.eventId,worldTick:next.worldTick,eventType:event.eventType??"world_event",payload:event
 }));
 domainEvents.push({
  worldId:next.worldId,eventId:"world_tick:"+next.worldTick,worldTick:next.worldTick,
  eventType:"world_tick_committed",
  payload:{worldVersion:next.worldVersion,worldTime:next.worldTime,snapshotHash}
 });
 return domainEvents;
}
export async function advanceOneWorldTick({repository,worldId=getWorldSeed().worldId,ownerId=randomUUID(),leaseSeconds=30,hours=24}){
 if(!repository)throw new TypeError("repository is required");
 const lease=await repository.acquireWorldLease(worldId,ownerId,leaseSeconds);
 const fencingToken=Number(lease.fencing_token??lease.fencingToken);
 try{
  let saved=await repository.getWorldSnapshot(worldId),current;
  if(!saved){
   current=initializeWorld(getWorldSeed());
   const initialHash=hashWorldSnapshot(current);
   const initialized=await repository.initializeWorldSnapshot({snapshot:current,snapshotHash:initialHash,ownerId,fencingToken});
   if(!initialized.initialized)saved=await repository.getWorldSnapshot(worldId);
  }
  if(saved){current=saved.snapshot;validateSnapshot(current,worldId,saved.snapshot_hash??saved.snapshotHash);}
  if(!current)throw new Error("world snapshot initialization did not produce a snapshot");
  const next=advanceWorldTick(current,{hours}),snapshotHash=hashWorldSnapshot(next),events=buildEvents(current,next,snapshotHash);
  await repository.renewWorldLease(worldId,ownerId,fencingToken,leaseSeconds);
  const committed=await repository.commitWorldTick({snapshot:next,snapshotHash,ownerId,fencingToken,expectedPreviousTick:current.worldTick,events});
  return {snapshot:next,snapshotHash,commit:committed};
 }finally{await repository.releaseWorldLease(worldId,ownerId,fencingToken);}
}
function wait(ms,signal){
 if(signal?.aborted)return Promise.resolve();
 return new Promise(resolveWait=>{
  const done=()=>{clearTimeout(timer);signal?.removeEventListener("abort",done);resolveWait();};
  const timer=setTimeout(done,ms);
  signal?.addEventListener("abort",done,{once:true});
 });
}
export async function runWorldWorker({repository,worldId=getWorldSeed().worldId,ownerId=randomUUID(),leaseSeconds=30,hours=24,intervalMs=60000,signal,onTick,onLeaseBusy}){
 if(!Number.isInteger(intervalMs)||intervalMs<250)throw new RangeError("intervalMs must be at least 250ms");
 while(!signal?.aborted){
  try{const result=await advanceOneWorldTick({repository,worldId,ownerId,leaseSeconds,hours});onTick?.(result);}
  catch(error){if(error?.statusCode!==409)throw error;onLeaseBusy?.(error);}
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
   onLeaseBusy:error=>process.stderr.write(JSON.stringify({event:"world_lease_busy",message:error.message})+"\n")});
 }finally{await repository.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{process.stderr.write("SANTA world worker failed: "+error.message+"\n");process.exitCode=1;});
