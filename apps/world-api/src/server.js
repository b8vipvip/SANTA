import {createServer} from "node:http";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {getWorldSeed,getBirthplaceCatalog,initializeWorld,getGlobalMarketSnapshot,calculateCityEconomicImpact,createCharacter,listJobsForCity,evaluateJobApplication,listBusinessTypes,estimateBusinessLaunch,getWorldMap,getCityBlockout,listCourses,getCertificateExamQuestions,enrollCourse,studyCourse,completeCourse,attemptCertificateExam,acceptJobOffer,settleEmploymentShift,obtainBusinessLicense,createBusiness,sellBusinessGoods,restockBusinessInventory} from "../../../packages/world-core/src/index.js";
const MAX_BODY=1024*1024;
function send(res,status,payload){res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});res.end(JSON.stringify(payload));}
async function readBody(req){
 let value="";for await(const chunk of req){value+=chunk;if(Buffer.byteLength(value)>MAX_BODY)throw Object.assign(new Error("request body too large"),{statusCode:413});}
 try{return value?JSON.parse(value):{};}catch{throw Object.assign(new Error("invalid JSON body"),{statusCode:400});}
}
function fingerprint(value){return createHash("sha256").update(JSON.stringify(value)).digest("hex");}
function domainStatus(error){
 if(error?.statusCode)return error.statusCode;
 const message=error instanceof Error?error.message:"unknown error";
 return /not found|unknown|not available|required|must|insufficient|invalid|too large|adult|course|certificate|license|already|limit|rejected|not active|no inventory|recognized|currency|payroll|exam|study|work shift|daily/.test(message)?400:500;
}
export function createApiServer(){
 const seed=getWorldSeed(),world=initializeWorld(),characters=new Map(),businesses=new Map(),idempotency=new Map();
 function getCharacter(id){const value=characters.get(id);if(!value)throw new Error("character not found");return structuredClone(value);}
 function saveCharacter(character){characters.set(character.characterId,structuredClone(character));return structuredClone(character);}
 function getBusiness(id){const value=businesses.get(id);if(!value)throw new Error("business not found");return structuredClone(value);}
 function mutate(req,res,scope,body,operation,status=200){
  const key=req.headers["idempotency-key"];
  if(typeof key!=="string"||!/^[A-Za-z0-9._:-]{8,128}$/.test(key))return send(res,400,{error:"Idempotency-Key header (8-128 safe characters) is required"});
  const storageKey=scope+":"+key,hash=fingerprint(body),prior=idempotency.get(storageKey);
  if(prior){if(prior.hash!==hash)return send(res,409,{error:"idempotency key was already used with a different request"});return send(res,prior.status,prior.payload);}
  const result=operation();idempotency.set(storageKey,{hash,status,payload:structuredClone(result)});return send(res,status,result);
 }
 return createServer(async(req,res)=>{
  try{
   const url=new URL(req.url||"/","http://localhost"),path=url.pathname,prefix="/v1/worlds/"+world.worldId;
   if(req.method==="GET"&&path==="/health")return send(res,200,{status:"ok",service:"santa-world-api",worldId:world.worldId,worldTick:world.worldTick,storage:"ephemeral",authentication:"disabled",productionReady:false});
   if(req.method==="GET"&&path===prefix+"/catalog")return send(res,200,{worldId:world.worldId,counts:{countries:world.countries.length,regions:world.regions.length,cities:world.cities.length,playableCities:world.cities.filter(c=>c.playable).length},birthplaceOptions:getBirthplaceCatalog(seed)});
   if(req.method==="GET"&&path===prefix+"/countries")return send(res,200,{items:world.countries});
   if(req.method==="GET"&&path===prefix+"/cities")return send(res,200,{items:world.cities});
   if(req.method==="GET"&&path===prefix+"/birthplaces")return send(res,200,{items:getBirthplaceCatalog(seed)});
   if(req.method==="GET"&&path===prefix+"/markets")return send(res,200,{worldTick:world.worldTick,items:getGlobalMarketSnapshot(world)});
   if(req.method==="GET"&&path===prefix+"/map")return send(res,200,getWorldMap());
   const blockoutMatch=path.match(/^\/v1\/worlds\/([^/]+)\/cities\/([^/]+)\/blockout$/);
   if(req.method==="GET"&&blockoutMatch&&blockoutMatch[1]===world.worldId)return send(res,200,getCityBlockout(blockoutMatch[2]));
   const impactMatch=path.match(/^\/v1\/worlds\/([^/]+)\/cities\/([^/]+)\/economic-impact$/);
   if(req.method==="GET"&&impactMatch&&impactMatch[1]===world.worldId)return send(res,200,calculateCityEconomicImpact(world,impactMatch[2]));
   if(req.method==="GET"&&path==="/v1/careers/courses")return send(res,200,{items:listCourses()});
   if(req.method==="GET"&&path==="/v1/careers/jobs"){const cityId=url.searchParams.get("cityId");if(!cityId)return send(res,400,{error:"cityId is required"});return send(res,200,{items:listJobsForCity(cityId)});}
   if(req.method==="GET"&&path==="/v1/businesses/types")return send(res,200,{items:listBusinessTypes()});
   const examMatch=path.match(/^\/v1\/certificates\/([^/]+)\/exam$/);
   if(req.method==="GET"&&examMatch)return send(res,200,{certificateId:examMatch[1],questions:getCertificateExamQuestions(examMatch[1])});
   const characterMatch=path.match(/^\/v1\/characters\/([^/]+)(?:\/(.*))?$/);
   if(req.method==="GET"&&characterMatch&&!characterMatch[2])return send(res,200,{character:getCharacter(characterMatch[1])});
   if(req.method==="GET"&&characterMatch&&characterMatch[2]==="businesses")return send(res,200,{items:[...businesses.values()].filter(x=>x.ownerCharacterId===characterMatch[1])});
   if(req.method==="POST"&&path==="/v1/characters/preview"){const input=await readBody(req);return send(res,200,{character:createCharacter(input,world),mode:"preview_only"});}
   if(req.method==="POST"&&path==="/v1/characters"){
    const input=await readBody(req);return mutate(req,res,"character:create",input,()=>{const character=createCharacter(input,world);if(characters.has(character.characterId))throw new Error("character id already exists");saveCharacter(character);return {character};},201);
   }
   if(req.method==="POST"&&characterMatch){
    const characterId=characterMatch[1],action=characterMatch[2]||"",body=await readBody(req),character=getCharacter(characterId);
    let m;
    if(action==="courses/enroll")return mutate(req,res,characterId+":course:enroll",body,()=>{const result=enrollCourse(character,body.courseId,world);saveCharacter(result.character);return result;});
    if(action==="courses/study")return mutate(req,res,characterId+":course:study",body,()=>{const result=studyCourse(character,body.courseId,body.hours,world);saveCharacter(result.character);return result;});
    if(action==="courses/complete")return mutate(req,res,characterId+":course:complete",body,()=>{const updated=completeCourse(character,body.courseId,world);saveCharacter(updated);return {character:updated};});
    if((m=action.match(/^certificates\/([^/]+)\/exam$/)))return mutate(req,res,characterId+":exam:"+m[1],body,()=>{const result=attemptCertificateExam(character,m[1],world,body.answers);saveCharacter(result.character);return result;});
    if((m=action.match(/^jobs\/([^/]+)\/apply$/)))return send(res,200,evaluateJobApplication(character,m[1],world));
    if((m=action.match(/^jobs\/([^/]+)\/accept$/)))return mutate(req,res,characterId+":job:accept:"+m[1],body,()=>{const result=acceptJobOffer(character,m[1],world);saveCharacter(result.character);return result;},201);
    if((m=action.match(/^employment\/([^/]+)\/settle$/)))return mutate(req,res,characterId+":employment:settle:"+m[1],body,()=>{const result=settleEmploymentShift(character,m[1],body.hours,world);saveCharacter(result.character);return result;});
    if(action==="businesses/license")return mutate(req,res,characterId+":business:license",body,()=>{const updated=obtainBusinessLicense(character,body.businessTypeId,world);saveCharacter(updated);return {character:updated};});
    if(action==="businesses")return mutate(req,res,characterId+":business:create",body,()=>{const result=createBusiness(character,body.cityId,body.businessTypeId,world,body.businessId);if(businesses.has(result.business.businessId))throw new Error("business id already exists");saveCharacter(result.character);businesses.set(result.business.businessId,structuredClone(result.business));return result;},201);
   }
   if(req.method==="POST"&&path==="/v1/businesses/estimate"){
    const body=await readBody(req),character=getCharacter(body.characterId);return send(res,200,estimateBusinessLaunch(character,body.cityId,body.businessTypeId,world));
   }
   const businessMatch=path.match(/^\/v1\/businesses\/([^/]+)\/(sell|restock)$/);
   if(req.method==="POST"&&businessMatch){
    const body=await readBody(req),business=getBusiness(businessMatch[1]);
    return mutate(req,res,"business:"+business.businessId+":"+businessMatch[2],body,()=>{
     const result=businessMatch[2]==="sell"?sellBusinessGoods(business,body.units,world):restockBusinessInventory(business,body.units,world);
     businesses.set(result.business.businessId,structuredClone(result.business));return result;
    });
   }
   if(req.method==="GET"&&(m=path.match(/^\/v1\/businesses\/([^/]+)$/)))return send(res,200,{business:getBusiness(m[1])});
   return send(res,404,{error:"route not found"});
  }catch(error){return send(res,domainStatus(error),{error:error instanceof Error?error.message:"unknown error"});}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const port=Number(process.env.PORT||8080),host=process.env.SANTA_API_HOST||"127.0.0.1";
 createApiServer().listen(port,host,()=>process.stdout.write("SANTA development API listening on "+host+":"+port+"; ephemeral state, no authentication or production persistence\n"));
}
