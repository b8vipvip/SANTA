import {randomUUID} from "node:crypto";
function fail(message,statusCode=400){return Object.assign(new Error(message),{statusCode});}
function replayKey(accountId,key){return accountId+":"+key;}
function validateKey(key,scope,hash){if(typeof key!=="string"||key.length<8||key.length>128||typeof scope!=="string"||!scope||typeof hash!=="string"||!/^[0-9a-f]{64}$/i.test(hash))throw fail("valid idempotency key, scope and SHA-256 request hash are required");}
export class MemoryGameRepository{
 constructor(){this.isPersistent=false;this.accounts=new Map();this.emailIndex=new Map();this.sessions=new Map();this.tokenIndex=new Map();this.characters=new Map();this.businesses=new Map();this.idempotency=new Map();this.presence=new Map();this.presenceEvents=[];}
 async createAccount({accountId=randomUUID(),email,passwordHash}){
  const normalized=String(email??"").trim().toLowerCase();
  if(!normalized||!passwordHash)throw fail("email and password hash are required");
  if(this.emailIndex.has(normalized))throw fail("email already registered",409);
  const account={accountId,email:normalized,passwordHash,status:"active",createdAt:new Date().toISOString()};
  this.accounts.set(accountId,account);this.emailIndex.set(normalized,accountId);
  return {accountId,email:normalized,status:"active",createdAt:account.createdAt};
 }
 async findAccountByEmail(email){const id=this.emailIndex.get(String(email??"").trim().toLowerCase());const account=id?this.accounts.get(id):null;return account?structuredClone(account):null;}
 async createSession({sessionId=randomUUID(),accountId,tokenHash,expiresAt}){
  const account=this.accounts.get(accountId);if(!account||account.status!=="active")throw fail("account is not active",403);
  if(this.tokenIndex.has(tokenHash))throw fail("session token collision",409);
  const session={sessionId,accountId,tokenHash,expiresAt,revokedAt:null,lastSeenAt:new Date().toISOString()};
  this.sessions.set(sessionId,session);this.tokenIndex.set(tokenHash,sessionId);
  return {sessionId,accountId,expiresAt};
 }
 async findActiveSession(tokenHash){
  const id=this.tokenIndex.get(tokenHash),session=id?this.sessions.get(id):null;
  if(!session||session.revokedAt||Date.parse(session.expiresAt)<=Date.now())return null;
  const account=this.accounts.get(session.accountId);if(!account||account.status!=="active")return null;
  session.lastSeenAt=new Date().toISOString();
  return {sessionId:session.sessionId,accountId:session.accountId,expiresAt:session.expiresAt,email:account.email,status:account.status};
 }
 recordPresenceEvent(event){
  this.presenceEvents.push(structuredClone(event));
  if(this.presenceEvents.length>10000)this.presenceEvents.splice(0,this.presenceEvents.length-10000);
 }
 async revokeSession(sessionId,accountId){
  const session=this.sessions.get(sessionId);if(!session||session.accountId!==accountId||session.revokedAt)return false;
  session.revokedAt=new Date().toISOString();
  for(const [key,presence] of this.presence){
   if(presence.sessionId!==sessionId)continue;
   this.recordPresenceEvent({...presence,eventType:"session_ended",createdAt:session.revokedAt});
   this.presence.delete(key);
  }
  return true;
 }
 async rotateSession({sessionId,accountId,tokenHash,expiresAt,newSessionId=randomUUID()}){
  const session=this.sessions.get(sessionId),account=this.accounts.get(accountId);
  if(!session||session.accountId!==accountId||session.revokedAt||Date.parse(session.expiresAt)<=Date.now()||!account||account.status!=="active")return null;
  if(this.tokenIndex.has(tokenHash))throw fail("session token collision",409);
  session.revokedAt=new Date().toISOString();
  const next={sessionId:newSessionId,accountId,tokenHash,expiresAt,revokedAt:null,lastSeenAt:new Date().toISOString()};
  this.sessions.set(newSessionId,next);this.tokenIndex.set(tokenHash,newSessionId);for(const presence of this.presence.values())if(presence.sessionId===sessionId)presence.sessionId=newSessionId;
  return {sessionId:newSessionId,accountId,expiresAt};
 }
 getReplay(accountId,idempotencyKey,scope,requestHash){
  const prior=this.idempotency.get(replayKey(accountId,idempotencyKey));if(!prior)return null;
  if(prior.scope!==scope||prior.requestHash!==requestHash)throw fail("idempotency key reused with different scope or request",409);
  return {replayed:true,status:prior.status,response:structuredClone(prior.response)};
 }
 storeReplay(accountId,idempotencyKey,scope,requestHash,status,response){
  this.idempotency.set(replayKey(accountId,idempotencyKey),{scope,requestHash,status,response:structuredClone(response)});
 }
 async listCharacters(accountId){return [...this.characters.values()].filter(x=>x.accountId===accountId).sort((a,b)=>a.slot-b.slot).map(x=>structuredClone(x.character));}
 async getCharacter(accountId,characterId){const value=this.characters.get(accountId+":"+characterId);return value?structuredClone(value.character):null;}
 async updateCharacterPresence(input){
  const {accountId,sessionId,worldId,characterId,cityId,x,z,heading,sequence}=input,now=Date.now();
  const session=this.sessions.get(sessionId),account=this.accounts.get(accountId);
  if(!session||session.accountId!==accountId||session.revokedAt||Date.parse(session.expiresAt)<=now||!account||account.status!=="active")throw fail("active session is required",401);
  const record=this.characters.get(accountId+":"+characterId);if(!record)throw fail("character not found",404);
  if(record.character.currentCityId!==cityId)throw fail("character is not currently in this city",409);
  const key=worldId+":"+characterId,previous=this.presence.get(key),previousActive=!!previous&&Date.parse(previous.expiresAt)>now;
  if(previousActive&&previous.sessionId!==sessionId)throw fail("character is active in another session",409);
  if(previous&&previous.sessionId===sessionId){
   if(sequence<=previous.sequence)return {accepted:false,stale:true,presence:{characterId,displayName:previous.displayName,cityId:previous.cityId,x:previous.x,z:previous.z,heading:previous.heading,sequence:previous.sequence,lastSeenAt:previous.lastSeenAt}};
   if(previousActive&&previous.cityId===cityId){
    const elapsed=Math.max(0.1,(now-Date.parse(previous.lastSeenAt))/1000);
    if(Math.hypot(x-previous.x,z-previous.z)>2+12*elapsed)throw fail("movement speed limit exceeded",409);
   }
  }
  const isNewLease=!previousActive||previous.sessionId!==sessionId||previous.cityId!==cityId;
  const presence={accountId,sessionId,worldId,characterId,cityId,x,z,heading,sequence,displayName:record.character.displayName,appearance:structuredClone(record.character.appearance??null),appearanceVersion:record.character.appearanceVersion??1,lastSeenAt:new Date(now).toISOString(),expiresAt:new Date(now+15000).toISOString()};
  this.presence.set(key,presence);
  if(isNewLease)this.recordPresenceEvent({...presence,eventType:"entered_city"});
  return {accepted:true,presence:{characterId,displayName:presence.displayName,appearance:structuredClone(presence.appearance),appearanceVersion:presence.appearanceVersion,cityId,x,z,heading,sequence,lastSeenAt:presence.lastSeenAt}};
 }
 async listCityPresence({worldId,cityId,excludeCharacterId=null,limit=100}){
  const now=Date.now(),items=[];
  for(const presence of this.presence.values()){
   const session=this.sessions.get(presence.sessionId),account=this.accounts.get(presence.accountId);
   if(presence.worldId!==worldId||presence.cityId!==cityId||presence.characterId===excludeCharacterId||Date.parse(presence.expiresAt)<=now||!session||session.revokedAt||Date.parse(session.expiresAt)<=now||!account||account.status!=="active")continue;
   items.push({characterId:presence.characterId,displayName:presence.displayName,appearance:structuredClone(presence.appearance),appearanceVersion:presence.appearanceVersion??1,cityId:presence.cityId,x:presence.x,z:presence.z,heading:presence.heading,sequence:presence.sequence,lastSeenAt:presence.lastSeenAt});
  }
  items.sort((a,b)=>Date.parse(b.lastSeenAt)-Date.parse(a.lastSeenAt));
  return {items:items.slice(0,Math.max(1,Math.min(100,limit)))};
 }
 async createCharacter({accountId,character,idempotencyKey,scope="character:create",requestHash,status=201}){
  validateKey(idempotencyKey,scope,requestHash);
  const prior=this.getReplay(accountId,idempotencyKey,scope,requestHash);if(prior)return prior;
  if(!this.accounts.has(accountId))throw fail("account is not active",403);
  const owned=[...this.characters.values()].filter(x=>x.accountId===accountId);
  if(owned.length>=5)throw fail("account character limit of five reached",409);
  if(this.characters.has(accountId+":"+character.characterId))throw fail("character id already exists",409);
  const slot=owned.length+1;this.characters.set(accountId+":"+character.characterId,{accountId,slot,character:structuredClone(character)});
  const response={character:structuredClone(character),slot};this.storeReplay(accountId,idempotencyKey,scope,requestHash,status,response);
  return {replayed:false,status,response};
 }
 async executeCharacterCommand({accountId,characterId,idempotencyKey,scope,requestHash,status=200},mutate){
  validateKey(idempotencyKey,scope,requestHash);
  const prior=this.getReplay(accountId,idempotencyKey,scope,requestHash);if(prior)return prior;
  const record=this.characters.get(accountId+":"+characterId);if(!record)throw fail("character not found",404);
  const previous=record.character,result=await mutate(structuredClone(previous)),next=result?.character??result;
  if(!next||next.characterId!==characterId)throw fail("character command returned invalid state",500);
  if(previous.wallet.currencyId!==next.wallet.currencyId)throw fail("wallet currency changes require a dedicated FX transfer command",409);
  if(!Number.isSafeInteger(next.wallet.balanceMinor)||next.wallet.balanceMinor<0)throw fail("invalid wallet balance",409);
  record.character=structuredClone(next);
  this.storeReplay(accountId,idempotencyKey,scope,requestHash,status,result);
  return {replayed:false,status,response:structuredClone(result)};
 }
 async executeCharacterWorldCommand({accountId,characterId,idempotencyKey,scope,requestHash,status=200},mutate,hashSnapshot,fallbackWorld){
  validateKey(idempotencyKey,scope,requestHash);
  const prior=this.getReplay(accountId,idempotencyKey,scope,requestHash);if(prior)return prior;
  const record=this.characters.get(accountId+":"+characterId);if(!record)throw fail("character not found",404);
  if(!fallbackWorld||typeof hashSnapshot!=="function")throw fail("world state is unavailable",503);
  const result=await mutate(structuredClone(record.character),structuredClone(fallbackWorld));
  const {world:nextWorld,worldEvent,...response}=result??{},next=response.character;
  if(!next||next.characterId!==characterId||!nextWorld||nextWorld.worldId!==fallbackWorld.worldId||nextWorld.worldTick!==fallbackWorld.worldTick)throw fail("world command returned invalid state",500);
  if(next.wallet.currencyId!==record.character.wallet.currencyId||!Number.isSafeInteger(next.wallet.balanceMinor)||next.wallet.balanceMinor<0)throw fail("invalid world command wallet result",409);
  record.character=structuredClone(next);
  this.storeReplay(accountId,idempotencyKey,scope,requestHash,status,response);
  return {replayed:false,status,response:structuredClone(response),world:structuredClone(nextWorld)};
 }
 async listBusinesses(accountId,characterId){
  return [...this.businesses.values()].filter(x=>x.accountId===accountId&&(!characterId||x.business.ownerCharacterId===characterId)).map(x=>structuredClone(x.business));
 }
 async getBusiness(accountId,businessId){const x=this.businesses.get(accountId+":"+businessId);return x?structuredClone(x.business):null;}
 async createBusinessAtomic({accountId,characterId,worldId,idempotencyKey,scope="business:create",requestHash,status=201},createFn,fallbackWorld){
  validateKey(idempotencyKey,scope,requestHash);
  const prior=this.getReplay(accountId,idempotencyKey,scope,requestHash);if(prior)return prior;
  const record=this.characters.get(accountId+":"+characterId);if(!record)throw fail("character not found",404);
  if(!fallbackWorld||fallbackWorld.worldId!==worldId)throw fail("world state is unavailable",503);
  const result=await createFn(structuredClone(record.character),structuredClone(fallbackWorld)),next=result?.character,business=result?.business;
  if(!next||next.characterId!==characterId||!business||business.ownerCharacterId!==characterId)throw fail("business creation returned invalid state",500);
  if(next.wallet.currencyId!==record.character.wallet.currencyId||next.wallet.balanceMinor>record.character.wallet.balanceMinor||next.wallet.balanceMinor<0)throw fail("invalid business startup wallet delta",409);
  if(this.businesses.has(accountId+":"+business.businessId))throw fail("business id already exists",409);
  record.character=structuredClone(next);this.businesses.set(accountId+":"+business.businessId,{accountId,business:structuredClone(business)});
  this.storeReplay(accountId,idempotencyKey,scope,requestHash,status,result);
  return {replayed:false,status,response:structuredClone(result)};
 }
 async executeBusinessWorldCommand({accountId,businessId,idempotencyKey,scope,eventType="business_command",requestHash,status=200},mutate,fallbackWorld){
  validateKey(idempotencyKey,scope,requestHash);
  const prior=this.getReplay(accountId,idempotencyKey,scope,requestHash);if(prior)return prior;
  const record=this.businesses.get(accountId+":"+businessId);if(!record)throw fail("business not found",404);
  if(!fallbackWorld?.worldId||!Number.isInteger(fallbackWorld.worldTick))throw fail("world state is unavailable",503);
  const result=await mutate(structuredClone(record.business),structuredClone(fallbackWorld)),next=result?.business??result;
  if(!next||next.businessId!==businessId||next.ownerCharacterId!==record.business.ownerCharacterId)throw fail("business command returned invalid state",500);
  record.business=structuredClone(next);
  this.storeReplay(accountId,idempotencyKey,scope,requestHash,status,result);
  return {replayed:false,status,response:structuredClone(result)};
 }
 async executeBusinessCommand({accountId,businessId,idempotencyKey,scope,requestHash,status=200},mutate){
  validateKey(idempotencyKey,scope,requestHash);
  const prior=this.getReplay(accountId,idempotencyKey,scope,requestHash);if(prior)return prior;
  const record=this.businesses.get(accountId+":"+businessId);if(!record)throw fail("business not found",404);
  const result=await mutate(structuredClone(record.business)),next=result?.business??result;
  if(!next||next.businessId!==businessId)throw fail("business command returned invalid state",500);
  record.business=structuredClone(next);this.storeReplay(accountId,idempotencyKey,scope,requestHash,status,result);
  return {replayed:false,status,response:structuredClone(result)};
 }
}
