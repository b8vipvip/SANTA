import {createServer} from "node:http";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {getWorldSeed,getBirthplaceCatalog,initializeWorld,hashWorldSnapshot,getGlobalMarketSnapshot,calculateCityEconomicImpact,createCharacter,updateCharacterAppearance,listJobsForCity,evaluateJobApplication,listBusinessTypes,estimateBusinessLaunch,getWorldMap,getCityBlockout,listCourses,getCertificateExamQuestions,enrollCourse,cancelCourse,studyCourse,completeCourse,attemptCertificateExam,acceptJobOffer,endEmploymentContract,settleEmploymentShift,obtainBusinessLicense,createBusiness,sellBusinessGoods,restockBusinessInventory} from "../../../packages/world-core/src/index.js";
import {MemoryGameRepository} from "./memory-repository.js";
import {hashPassword,verifyPassword,hashSessionToken,createSessionToken,sessionExpiry,validateEmail} from "./auth.js";
const MAX_BODY=1024*1024;
function send(res,status,payload){res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"});res.end(JSON.stringify(payload));}
async function readBody(req){
 let value="";for await(const chunk of req){value+=chunk;if(Buffer.byteLength(value)>MAX_BODY)throw Object.assign(new Error("request body too large"),{statusCode:413});}
 try{return value?JSON.parse(value):{};}catch{throw Object.assign(new Error("invalid JSON body"),{statusCode:400});}
}
function fingerprint(value){return createHash("sha256").update(JSON.stringify(value)).digest("hex");}
function idempotencyKey(req){const key=req.headers["idempotency-key"];if(typeof key!=="string"||!/^[A-Za-z0-9._:-]{8,128}$/.test(key))throw Object.assign(new Error("Idempotency-Key header (8-128 safe characters) is required"),{statusCode:400});return key;}
function domainStatus(error){
 if(error?.statusCode)return error.statusCode;
 if(error?.code==="23505")return 409;
 if(error?.code==="23503")return 409;
 if(error?.code==="23514")return 400;
 const message=error instanceof Error?error.message:"unknown error";
 return /not found|unknown|not available|required|must|insufficient|invalid|too large|adult|course|certificate|license|already|limit|rejected|not active|no inventory|recognized|currency|payroll|exam|study|work shift|daily/.test(message)?400:500;
}
export function validateWorldSnapshotRecord(record,expectedWorldId){
 const snapshot=record?.snapshot,storedHash=String(record?.snapshot_hash??record?.snapshotHash??"").trim();
 const rowWorldId=record?.world_id??record?.worldId,rowTick=Number(record?.world_tick??record?.worldTick),rowVersion=Number(record?.world_version??record?.worldVersion);
 const rowTime=record?.world_time??record?.worldTime;
 if(!snapshot||rowWorldId!==expectedWorldId||snapshot.worldId!==expectedWorldId||!Number.isInteger(snapshot.worldTick)||snapshot.worldTick<0||rowTick!==snapshot.worldTick||!Number.isInteger(snapshot.worldVersion)||rowVersion!==snapshot.worldVersion||typeof snapshot.worldTime!=="string"||!Number.isFinite(Date.parse(snapshot.worldTime))||!Number.isFinite(Date.parse(rowTime))||Date.parse(snapshot.worldTime)!==Date.parse(rowTime)||!/^[0-9a-f]{64}$/i.test(storedHash)||hashWorldSnapshot(snapshot)!==storedHash){
  throw Object.assign(new Error("persisted world snapshot integrity check failed"),{statusCode:503});
 }
 return snapshot;
}
function principalFromSession(session){
 if(!session)return null;
 return {accountId:session.accountId??session.account_id,sessionId:session.sessionId??session.session_id,email:session.email??session.email_normalized};
}
export function createApiServer({repository=new MemoryGameRepository(),initialWorld=null,worldSnapshotPersisted=false}={}){
 const seed=getWorldSeed();let world=initialWorld??initializeWorld(seed),lastWorldRefreshAt=0;const loginAttempts=new Map();
 async function refreshWorld(){
  if(!repository.isPersistent||Date.now()-lastWorldRefreshAt<1000)return;
  const saved=await repository.getWorldSnapshot(seed.worldId);
  if(saved?.snapshot){
   const restored=validateWorldSnapshotRecord(saved,seed.worldId);
   if(restored.worldTick>=world.worldTick)world=restored;
   worldSnapshotPersisted=true;
  }else if(worldSnapshotPersisted)throw Object.assign(new Error("persisted world snapshot disappeared"),{statusCode:503});
  else worldSnapshotPersisted=false;
  lastWorldRefreshAt=Date.now();
 }
 async function authenticate(req){
  const header=req.headers.authorization;
  if(typeof header!=="string"||!/^Bearer\s+\S+$/i.test(header))return null;
  const token=header.replace(/^Bearer\s+/i,"");
  const session=await repository.findActiveSession(hashSessionToken(token));
  return principalFromSession(session);
 }
 async function issueSession(accountId){
  const token=createSessionToken(),expiresAt=sessionExpiry(30);
  const saved=await repository.createSession({accountId,tokenHash:hashSessionToken(token),expiresAt});
  return {token,expiresAt,sessionId:saved.sessionId??saved.session_id};
 }
 function loginAllowed(ip){
  const now=Date.now(),prior=loginAttempts.get(ip);
  if(!prior||now-prior.startedAt>15*60*1000){loginAttempts.set(ip,{startedAt:now,count:1});return true;}
  if(prior.count>=10)return false;
  prior.count++;return true;
 }
 async function requirePrincipal(req,res){
  const principal=await authenticate(req);
  if(!principal)send(res,401,{error:"authentication required"});
  return principal;
 }
 async function mutateCharacter(req,res,principal,characterId,scope,body,operation,status=200){
  const result=await repository.executeCharacterCommand({accountId:principal.accountId,characterId,idempotencyKey:idempotencyKey(req),scope,requestHash:fingerprint(body),status},operation);
  return send(res,result.status,result.response);
 }
 async function mutateCharacterWorld(req,res,principal,characterId,scope,body,operation,status=200){
  const result=await repository.executeCharacterWorldCommand({accountId:principal.accountId,characterId,worldId:world.worldId,idempotencyKey:idempotencyKey(req),scope,requestHash:fingerprint(body),status},operation,hashWorldSnapshot,world);
  if(result.world){world=result.world;lastWorldRefreshAt=Date.now();worldSnapshotPersisted=Boolean(repository.isPersistent);}
  return send(res,result.status,result.response);
 }
 return createServer(async(req,res)=>{
  try{
   await refreshWorld();
   const url=new URL(req.url||"/","http://localhost"),path=url.pathname,prefix="/v1/worlds/"+world.worldId;
   if(req.method==="POST"&&path==="/v1/auth/register"){
    const input=await readBody(req);
    if(!validateEmail(input.email))return send(res,400,{error:"valid email is required"});
    const passwordHash=await hashPassword(input.password);
    const account=await repository.createAccount({email:input.email,passwordHash});
    const accountId=account.accountId??account.account_id,session=await issueSession(accountId);
    return send(res,201,{account:{accountId,email:account.email??account.email_normalized},session});
   }
   if(req.method==="POST"&&path==="/v1/auth/login"){
    const ip=req.socket.remoteAddress||"unknown";
    if(!loginAllowed(ip))return send(res,429,{error:"too many login attempts; try again later"});
    const input=await readBody(req),account=await repository.findAccountByEmail(input.email??"");
    const valid=account?await verifyPassword(input.password,account.passwordHash??account.password_hash):false;
    if(!valid||account.status!=="active")return send(res,401,{error:"email or password is incorrect"});
    loginAttempts.delete(ip);
    const accountId=account.accountId??account.account_id,session=await issueSession(accountId);
    return send(res,200,{account:{accountId,email:account.email??account.email_normalized},session});
   }
   if(req.method==="POST"&&path==="/v1/auth/refresh"){
    const principal=await authenticate(req);if(!principal)return send(res,401,{error:"valid session required"});
    const token=createSessionToken(),expiresAt=sessionExpiry(30);
    const rotated=await repository.rotateSession({sessionId:principal.sessionId,accountId:principal.accountId,tokenHash:hashSessionToken(token),expiresAt});
    if(!rotated)return send(res,401,{error:"session has already expired or been revoked"});
    return send(res,200,{session:{token,expiresAt,sessionId:rotated.sessionId??rotated.session_id}});
   }
   if(req.method==="POST"&&path==="/v1/auth/logout"){
    const principal=await authenticate(req);if(!principal)return send(res,401,{error:"valid session required"});
    await repository.revokeSession(principal.sessionId,principal.accountId);
    return send(res,200,{success:true});
   }
   if(req.method==="GET"&&path==="/v1/auth/me"){
    const principal=await authenticate(req);if(!principal)return send(res,401,{error:"authentication required"});
    return send(res,200,{account:{accountId:principal.accountId,email:principal.email}});
   }
   if(req.method==="GET"&&path==="/health")return send(res,200,{status:"ok",service:"santa-world-api",worldId:world.worldId,worldTick:world.worldTick,storage:repository.isPersistent?"postgresql":"memory",authentication:"enabled",worldSimulationStorage:worldSnapshotPersisted?"postgresql":"memory",worldSnapshotPersisted,productionReady:false});
   if(req.method==="GET"&&path===prefix+"/catalog")return send(res,200,{worldId:world.worldId,counts:{countries:world.countries.length,regions:world.regions.length,cities:world.cities.length,playableCities:world.cities.filter(c=>c.playable).length},birthplaceOptions:getBirthplaceCatalog(seed)});
   if(req.method==="GET"&&path===prefix+"/countries")return send(res,200,{items:world.countries});
   if(req.method==="GET"&&path===prefix+"/cities")return send(res,200,{items:world.cities});
   if(req.method==="GET"&&path===prefix+"/birthplaces")return send(res,200,{items:getBirthplaceCatalog(seed)});
   if(req.method==="GET"&&path===prefix+"/markets")return send(res,200,{worldTick:world.worldTick,items:getGlobalMarketSnapshot(world)});
   if(req.method==="GET"&&path===prefix+"/map")return send(res,200,getWorldMap());
   const blockoutMatch=path.match(/^\/v1\/worlds\/([^/]+)\/cities\/([^/]+)\/blockout$/);
   if(req.method==="GET"&&blockoutMatch&&blockoutMatch[1]===world.worldId)return send(res,200,getCityBlockout(blockoutMatch[2]));
      const cityPresenceMatch=path.match(/^\/v1\/worlds\/([^/]+)\/cities\/([^/]+)\/presence$/);
   if(req.method==="GET"&&cityPresenceMatch){
    if(cityPresenceMatch[1]!==world.worldId)return send(res,404,{error:"world not found"});
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const cityId=cityPresenceMatch[2];getCityBlockout(cityId);
    const excludeCharacterId=url.searchParams.get("excludeCharacterId")||null;
    return send(res,200,await repository.listCityPresence({worldId:world.worldId,cityId,excludeCharacterId,limit:100}));
   }
const impactMatch=path.match(/^\/v1\/worlds\/([^/]+)\/cities\/([^/]+)\/economic-impact$/);
   if(req.method==="GET"&&impactMatch&&impactMatch[1]===world.worldId)return send(res,200,calculateCityEconomicImpact(world,impactMatch[2]));
   if(req.method==="GET"&&path==="/v1/careers/courses")return send(res,200,{items:listCourses()});
   if(req.method==="GET"&&path==="/v1/careers/jobs"){
    const cityId=url.searchParams.get("cityId");if(!cityId)return send(res,400,{error:"cityId is required"});
    return send(res,200,{items:listJobsForCity(cityId)});
   }
   if(req.method==="GET"&&path==="/v1/businesses/types")return send(res,200,{items:listBusinessTypes()});
   const examMatch=path.match(/^\/v1\/certificates\/([^/]+)\/exam$/);
   if(req.method==="GET"&&examMatch)return send(res,200,{certificateId:examMatch[1],questions:getCertificateExamQuestions(examMatch[1])});
   if(req.method==="GET"&&path==="/v1/characters"){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const mode=url.searchParams.get("mode")||"multiplayer";
    if(!["multiplayer","singleplayer"].includes(mode))return send(res,400,{error:"mode must be multiplayer or singleplayer"});
    const all=await repository.listCharacters(principal.accountId);
    return send(res,200,{items:all.filter(character=>(character.mode??"multiplayer")===mode)});
   }
   if(req.method==="POST"&&path==="/v1/characters/preview"){
    const input=await readBody(req);return send(res,200,{character:createCharacter(input,world),mode:"preview_only"});
   }
   if(req.method==="POST"&&path==="/v1/characters"){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const input=await readBody(req);
    if(input.mode==="singleplayer"){
     if(typeof input.saveId!=="string"||!/^[A-Za-z0-9_-]{8,64}$/.test(input.saveId))return send(res,400,{error:"a valid singleplayer saveId is required"});
     input.worldId="singleplayer_"+input.saveId;
    }else{input.mode="multiplayer";input.worldId=world.worldId;delete input.saveId;}
    const character=createCharacter(input,world),result=await repository.createCharacter({accountId:principal.accountId,character,idempotencyKey:idempotencyKey(req),scope:"character:create",requestHash:fingerprint(input),status:201});
    return send(res,result.status,result.response);
   }
   const characterMatch=path.match(/^\/v1\/characters\/([^/]+)(?:\/(.*))?$/);
   if(req.method==="GET"&&characterMatch&&!characterMatch[2]){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const character=await repository.getCharacter(principal.accountId,characterMatch[1]);
    return character?send(res,200,{character}):send(res,404,{error:"character not found"});
   }
   if(req.method==="GET"&&characterMatch&&characterMatch[2]==="businesses"){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const character=await repository.getCharacter(principal.accountId,characterMatch[1]);if(!character)return send(res,404,{error:"character not found"});
    return send(res,200,{items:await repository.listBusinesses(principal.accountId,characterMatch[1])});
   }
   if(req.method==="POST"&&characterMatch){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const characterId=characterMatch[1],action=characterMatch[2]||"",body=await readBody(req);
    const character=await repository.getCharacter(principal.accountId,characterId);if(!character)return send(res,404,{error:"character not found"});
    let m;
    if(action==="appearance")return await mutateCharacter(req,res,principal,characterId,characterId+":appearance:update",body,c=>({character:updateCharacterAppearance(c,body)}));
    if(action==="presence"){
     const cityId=String(body.cityId||""),blockout=cityId?getCityBlockout(cityId):null,bounds=blockout?.boundsMeters;
     const x=Number(body.x),z=Number(body.z),heading=Number(body.heading),sequence=Number(body.sequence);
     if(cityId!==character.currentCityId)return send(res,409,{error:"character is not currently in this city"});
     if(!bounds||!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(heading)||!Number.isSafeInteger(sequence)||sequence<=0)
      return send(res,400,{error:"valid city coordinates, heading and positive sequence are required"});
     if(x<0||x>bounds.width||z<0||z>bounds.height)return send(res,400,{error:"presence coordinates are outside the city bounds"});
     const presence=await repository.updateCharacterPresence({accountId:principal.accountId,sessionId:principal.sessionId,worldId:world.worldId,characterId,cityId,x,z,heading:((heading%360)+360)%360,sequence});
     return send(res,200,presence);
    }
    if(action==="courses/enroll")return await mutateCharacter(req,res,principal,characterId,characterId+":course:enroll",body,c=>enrollCourse(c,body.courseId,world));
    if(action==="courses/cancel")return await mutateCharacter(req,res,principal,characterId,characterId+":course:cancel",body,c=>cancelCourse(c,body.courseId,world));
    if(action==="courses/study")return await mutateCharacter(req,res,principal,characterId,characterId+":course:study",body,c=>studyCourse(c,body.courseId,body.hours,world));
    if(action==="courses/complete")return await mutateCharacter(req,res,principal,characterId,characterId+":course:complete",body,c=>({character:completeCourse(c,body.courseId,world)}));
    if((m=action.match(/^certificates\/([^/]+)\/exam$/)))return await mutateCharacter(req,res,principal,characterId,characterId+":exam:"+m[1],body,c=>attemptCertificateExam(c,m[1],world,body.answers));
    if((m=action.match(/^jobs\/([^/]+)\/apply$/)))return send(res,200,evaluateJobApplication(character,m[1],world));
    if((m=action.match(/^jobs\/([^/]+)\/accept$/)))return await mutateCharacterWorld(req,res,principal,characterId,characterId+":job:accept:"+m[1],body,(c,w)=>acceptJobOffer(c,m[1],w),201);
    if((m=action.match(/^employment\/([^/]+)\/end$/)))return await mutateCharacterWorld(req,res,principal,characterId,characterId+":employment:end:"+m[1],body,(c,w)=>endEmploymentContract(c,m[1],w));
    if((m=action.match(/^employment\/([^/]+)\/settle$/)))return await mutateCharacterWorld(req,res,principal,characterId,characterId+":employment:settle:"+m[1],body,(c,w)=>settleEmploymentShift(c,m[1],body.hours,w));
    if(action==="businesses/license"){
     const key=idempotencyKey(req);
     return await mutateCharacterWorld(req,res,principal,characterId,characterId+":business:license",body,(c,w)=>{
      const updated=obtainBusinessLicense(c,body.businessTypeId,w),license=updated.businessLicenses.at(-1);
      return {character:updated,world:w,worldEvent:{eventId:"business_license:"+characterId+":"+key,eventType:"business_license_issued",payload:{characterId,businessTypeId:body.businessTypeId,licenseId:license.licenseId,countryId:license.countryId,feePaidMinor:license.feePaidMinor,currencyId:license.currencyId}}};
     });
    }
    if(action==="businesses"){
     const result=await repository.createBusinessAtomic({accountId:principal.accountId,characterId,worldId:world.worldId,idempotencyKey:idempotencyKey(req),scope:characterId+":business:create",requestHash:fingerprint(body),status:201},(c,w)=>createBusiness(c,body.cityId,body.businessTypeId,w,body.businessId),world);
     return send(res,result.status,result.response);
    }
   }
   if(req.method==="POST"&&path==="/v1/businesses/estimate"){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const body=await readBody(req),character=await repository.getCharacter(principal.accountId,body.characterId);
    if(!character)return send(res,404,{error:"character not found"});
    return send(res,200,estimateBusinessLaunch(character,body.cityId,body.businessTypeId,world));
   }
   const businessMatch=path.match(/^\/v1\/businesses\/([^/]+)\/(sell|restock)$/);
   if(req.method==="POST"&&businessMatch){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const businessId=businessMatch[1],body=await readBody(req),business=await repository.getBusiness(principal.accountId,businessId);
    if(!business)return send(res,404,{error:"business not found"});
    const action=businessMatch[2],result=await repository.executeBusinessWorldCommand({accountId:principal.accountId,businessId,worldId:world.worldId,idempotencyKey:idempotencyKey(req),scope:"business:"+businessId+":"+action,requestHash:fingerprint(body),eventType:action==="sell"?"business_goods_sold":"business_inventory_restocked"},(b,w)=>action==="sell"?sellBusinessGoods(b,body.units,w):restockBusinessInventory(b,body.units,w),world);
    return send(res,result.status,result.response);
   }
   const businessRead=path.match(/^\/v1\/businesses\/([^/]+)$/);
   if(req.method==="GET"&&businessRead){
    const principal=await requirePrincipal(req,res);if(!principal)return;
    const business=await repository.getBusiness(principal.accountId,businessRead[1]);
    return business?send(res,200,{business}):send(res,404,{error:"business not found"});
   }
   return send(res,404,{error:"route not found"});
  }catch(error){return send(res,domainStatus(error),{error:error instanceof Error?error.message:"unknown error"});}
 });
}
export async function startApiServer({env=process.env}={}){
 const databaseUrl=env.DATABASE_URL,host=env.SANTA_API_HOST||(databaseUrl?"0.0.0.0":"127.0.0.1"),port=Number(env.PORT||8080);
 let repository;
 if(databaseUrl){
  const {PostgresRepository}=await import("../../../storage/postgres/repository.js");
  repository=await PostgresRepository.connect({connectionString:databaseUrl});
  await repository.migrate();
 }else{
  if(!["127.0.0.1","::1","localhost"].includes(host))throw new Error("ephemeral memory storage may only bind to loopback; configure DATABASE_URL for network deployment");
  repository=new MemoryGameRepository();
 }
 const seed=getWorldSeed();let initialWorld=initializeWorld(seed),worldSnapshotPersisted=false;
 try{
  if(repository.isPersistent){const saved=await repository.getWorldSnapshot(seed.worldId);if(saved?.snapshot){initialWorld=validateWorldSnapshotRecord(saved,seed.worldId);worldSnapshotPersisted=true;}}
  const server=createApiServer({repository,initialWorld,worldSnapshotPersisted});
  await new Promise((resolveListen,reject)=>{server.once("error",reject);server.listen(port,host,resolveListen);});
  return {server,repository,host,port};
 }catch(error){if(repository.isPersistent)await repository.close().catch(()=>{});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 startApiServer().then(({host,port,repository,server})=>{
  process.stdout.write("SANTA API listening on "+host+":"+port+"; storage="+(repository.isPersistent?"postgresql":"memory")+"; account authentication enabled\n");
  let closing=false;
  const shutdown=()=>{if(closing)return;closing=true;server.close(async()=>{if(repository.isPersistent)await repository.close();process.exitCode=0;});server.closeAllConnections?.();};
  process.once("SIGINT",shutdown);process.once("SIGTERM",shutdown);
 })
 .catch(error=>{process.stderr.write("SANTA API startup failed: "+error.message+"\n");process.exitCode=1;});
}
