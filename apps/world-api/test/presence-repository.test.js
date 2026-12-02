import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {MemoryGameRepository} from "../src/memory-repository.js";

const sha=value=>createHash("sha256").update(value).digest("hex");

test("presence authenticates its session and records lifecycle events, not every heartbeat",async()=>{
 const repository=new MemoryGameRepository(),accountId=randomUUID(),characterId="presence-"+randomUUID();
 const account=await repository.createAccount({accountId,email:"presence-"+randomUUID()+"@example.test",passwordHash:"test-password-hash"});
 const expiresAt=new Date(Date.now()+60*60*1000).toISOString();
 const session=await repository.createSession({accountId,tokenHash:sha("presence-token"),expiresAt});
 const otherSession=await repository.createSession({accountId,tokenHash:sha("presence-other-token"),expiresAt});
 const character={characterId,displayName:"Presence Test",worldId:"santa-world-v1",currentCityId:"city_guangfu",wallet:{currencyId:"currency_linghai",balanceMinor:100}};
 await repository.createCharacter({accountId,character,idempotencyKey:"presence-character-001",scope:"presence:test:create",requestHash:sha(characterId)});
 const input={accountId,sessionId:session.sessionId,worldId:"santa-world-v1",characterId,cityId:"city_guangfu",x:100,z:100,heading:0,sequence:1};
 const first=await repository.updateCharacterPresence(input);
 assert.equal(first.accepted,true);
 assert.equal(repository.presenceEvents.length,1);
 assert.equal(repository.presenceEvents[0].eventType,"entered_city");
 const heartbeat=await repository.updateCharacterPresence({...input,x:101,sequence:2});
 assert.equal(heartbeat.accepted,true);
 assert.equal(repository.presenceEvents.length,1,"ordinary movement heartbeat must not grow lifecycle history");
 await assert.rejects(()=>repository.updateCharacterPresence({...input,sessionId:otherSession.sessionId,sequence:1}),error=>error.statusCode===409);
 const visible=await repository.listCityPresence({worldId:"santa-world-v1",cityId:"city_guangfu"});
 assert.equal(visible.items.length,1);
 assert.equal(visible.items[0].characterId,characterId);
 assert.equal(await repository.revokeSession(session.sessionId,accountId),true);
 assert.equal(repository.presence.size,0);
 assert.equal(repository.presenceEvents.length,2);
 assert.equal(repository.presenceEvents[1].eventType,"session_ended");
 assert.equal((await repository.listCityPresence({worldId:"santa-world-v1",cityId:"city_guangfu"})).items.length,0);
 await assert.rejects(()=>repository.updateCharacterPresence({...input,sequence:3}),error=>error.statusCode===401);
 assert.ok(account.accountId);
});

test("expired and revoked sessions cannot renew a presence lease",async()=>{
 const repository=new MemoryGameRepository(),accountId=randomUUID(),characterId="presence-expired-"+randomUUID();
 await repository.createAccount({accountId,email:"expired-"+randomUUID()+"@example.test",passwordHash:"test-password-hash"});
 const expired=await repository.createSession({accountId,tokenHash:sha("expired-token"),expiresAt:new Date(Date.now()-1000).toISOString()});
 repository.characters.set(accountId+":"+characterId,{accountId,slot:1,character:{characterId,currentCityId:"city_guangfu",displayName:"Expired"}}); 
 const input={accountId,sessionId:expired.sessionId,worldId:"santa-world-v1",characterId,cityId:"city_guangfu",x:1,z:1,heading:0,sequence:1};
 await assert.rejects(()=>repository.updateCharacterPresence(input),error=>error.statusCode===401);
});
