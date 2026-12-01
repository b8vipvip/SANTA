import test from "node:test";
import assert from "node:assert/strict";
import {advanceOneWorldTick,hashWorldSnapshot,runWorldWorker} from "../src/worker.js";
import {initializeWorld} from "../../../packages/world-core/src/index.js";
class FakeRepository{
 constructor(){this.snapshot=null;this.events=[];this.fencing=0;this.lease=null;this.releaseCount=0;}
 async acquireWorldLease(worldId,ownerId){this.lease={worldId,ownerId,fencing_token:++this.fencing};return this.lease;}
 async getWorldSnapshot(){return this.snapshot?structuredClone(this.snapshot):null;}
 assertLease(worldId,ownerId,fencingToken){if(!this.lease||this.lease.worldId!==worldId||this.lease.ownerId!==ownerId||this.lease.fencing_token!==fencingToken)throw Object.assign(new Error("stale lease"),{statusCode:409});}
 async initializeWorldSnapshot({snapshot,snapshotHash,ownerId,fencingToken}){this.assertLease(snapshot.worldId,ownerId,fencingToken);if(this.snapshot)return {initialized:false,worldTick:this.snapshot.snapshot.worldTick};this.snapshot={snapshot:structuredClone(snapshot),snapshot_hash:snapshotHash,world_tick:0};return {initialized:true,worldTick:0};}
 async renewWorldLease(worldId,ownerId,fencingToken){this.assertLease(worldId,ownerId,fencingToken);return true;}
 async commitWorldTick({snapshot,snapshotHash,ownerId,fencingToken,expectedPreviousTick,expectedPreviousHash,events}){this.assertLease(snapshot.worldId,ownerId,fencingToken);const current=this.snapshot?.snapshot.worldTick??0,currentHash=this.snapshot?.snapshot_hash??null;if(current!==expectedPreviousTick||currentHash!==expectedPreviousHash)throw Object.assign(new Error("snapshot CAS conflict"),{statusCode:409});this.snapshot={snapshot:structuredClone(snapshot),snapshot_hash:snapshotHash,world_tick:snapshot.worldTick};this.events.push(...structuredClone(events));return {worldId:snapshot.worldId,worldTick:snapshot.worldTick,eventsCommitted:events.length,fencingToken};}
 async releaseWorldLease(worldId,ownerId,fencingToken){this.assertLease(worldId,ownerId,fencingToken);this.releaseCount++;this.lease=null;return true;}
}
test("world worker initializes once, commits deterministic ticks and restores from the last snapshot",async()=>{
 const repository=new FakeRepository(),ownerId="worker-test";
 const first=await advanceOneWorldTick({repository,ownerId});
 assert.equal(first.snapshot.worldTick,1);assert.equal(repository.snapshot.snapshot.worldTick,1);
 assert.equal(repository.events[0].eventId,"world_tick:1");assert.equal(repository.events[0].eventType,"world_tick_committed");
 assert.equal(repository.releaseCount,1);
 const second=await advanceOneWorldTick({repository,ownerId});
 assert.equal(second.snapshot.worldTick,2);assert.equal(repository.snapshot.snapshot.worldTick,2);
 assert.equal(repository.events.length,2);assert.equal(repository.releaseCount,2);
 assert.equal(repository.snapshot.snapshot_hash,hashWorldSnapshot(repository.snapshot.snapshot));
});
test("world worker refuses a corrupt snapshot and still releases its lease",async()=>{
 const repository=new FakeRepository(),snapshot=initializeWorld();
 repository.snapshot={snapshot,snapshot_hash:"0".repeat(64),world_tick:0};
 await assert.rejects(()=>advanceOneWorldTick({repository,ownerId:"worker-test"}),/snapshot hash mismatch/);
 assert.equal(repository.releaseCount,1);assert.equal(repository.snapshot.snapshot.worldTick,0);
});

test("world worker retries transient database failures with bounded backoff and stops on abort",async()=>{
 const repository=new FakeRepository(),originalAcquire=repository.acquireWorldLease.bind(repository);let attempts=0,retries=0;
 repository.acquireWorldLease=async(...args)=>{attempts++;if(attempts===1)throw Object.assign(new Error("connection reset"),{code:"ECONNRESET"});return originalAcquire(...args);};
 const controller=new AbortController();
 await runWorldWorker({repository,ownerId:"retry-worker",intervalMs:250,retryBaseMs:250,retryMaxMs:500,signal:controller.signal,onRetry:info=>{retries++;assert.equal(info.delayMs,250);},onTick:()=>controller.abort()});
 assert.equal(attempts,2);assert.equal(retries,1);assert.equal(repository.snapshot.snapshot.worldTick,1);
});
test("world worker does not retry permanent database constraint failures",async()=>{
 const repository=new FakeRepository();repository.acquireWorldLease=async()=>{throw Object.assign(new Error("duplicate key"),{code:"23505"});};
 await assert.rejects(()=>runWorldWorker({repository,ownerId:"permanent-worker",intervalMs:250}),/duplicate key/);
});
