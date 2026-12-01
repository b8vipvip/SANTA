import {createServer} from "node:http";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {getWorldSeed,getBirthplaceCatalog,initializeWorld,getGlobalMarketSnapshot,calculateCityEconomicImpact,createCharacter,listJobsForCity,evaluateJobApplication,listBusinessTypes,estimateBusinessLaunch,getWorldMap,getCityBlockout,listCourses,enrollCourse,completeCourse,attemptCertificateExam,obtainBusinessLicense,createBusiness,settleBusinessDay} from "../../../packages/world-core/src/index.js";
const seed=getWorldSeed(),world=initializeWorld(),MAX_BODY=1024*1024;
function send(res,status,payload){res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify(payload));}
async function readBody(req){let value="";for await(const chunk of req){value+=chunk;if(Buffer.byteLength(value)>MAX_BODY)throw new Error("request body too large");}return value?JSON.parse(value):{};}
export function createApiServer(){
 return createServer(async(req,res)=>{
  try{
   const url=new URL(req.url||"/","http://localhost"),path=url.pathname,prefix="/v1/worlds/"+world.worldId;
   if(req.method==="GET"&&path==="/health")return send(res,200,{status:"ok",service:"santa-world-api",worldId:world.worldId,worldTick:world.worldTick});
   if(req.method==="GET"&&path===prefix+"/catalog")return send(res,200,{worldId:world.worldId,counts:{countries:world.countries.length,regions:world.regions.length,cities:world.cities.length,playableCities:world.cities.filter(c=>c.playable).length},birthplaceOptions:getBirthplaceCatalog(seed)});
   if(req.method==="GET"&&path===prefix+"/countries")return send(res,200,{items:world.countries});
   if(req.method==="GET"&&path===prefix+"/cities")return send(res,200,{items:world.cities});
   if(req.method==="GET"&&path===prefix+"/birthplaces")return send(res,200,{items:getBirthplaceCatalog(seed)});
   if(req.method==="GET"&&path===prefix+"/markets")return send(res,200,{worldTick:world.worldTick,items:getGlobalMarketSnapshot(world)});
   if(req.method==="GET"&&path===prefix+"/map")return send(res,200,getWorldMap());
   const blockoutMatch=path.match(/^\\/v1\\/worlds\\/([^/]+)\\/cities\\/([^/]+)\\/blockout$/);
   if(req.method==="GET"&&blockoutMatch&&blockoutMatch[1]===world.worldId)return send(res,200,getCityBlockout(blockoutMatch[2]));
   if(req.method==="GET"&&path==="/v1/careers/courses")return send(res,200,{items:listCourses()});
   const match=path.match(/^\/v1\/worlds\/([^/]+)\/cities\/([^/]+)\/economic-impact$/);
   if(req.method==="GET"&&match&&match[1]===world.worldId)return send(res,200,calculateCityEconomicImpact(world,match[2]));
   if(req.method==="GET"&&path==="/v1/careers/jobs"){const cityId=url.searchParams.get("cityId");if(!cityId)return send(res,400,{error:"cityId is required"});return send(res,200,{items:listJobsForCity(cityId)});}
   if(req.method==="GET"&&path==="/v1/businesses/types")return send(res,200,{items:listBusinessTypes()});
   if(req.method==="POST"&&path==="/v1/characters/preview")return send(res,200,{character:createCharacter(await readBody(req),world),mode:"preview_only"});
   if(req.method==="POST"&&path==="/v1/careers/evaluate"){const x=await readBody(req);return send(res,200,evaluateJobApplication(x.character,x.jobId,world));}
   if(req.method==="POST"&&path==="/v1/careers/enroll"){const x=await readBody(req);return send(res,200,enrollCourse(x.character,x.courseId,world));}
   if(req.method==="POST"&&path==="/v1/careers/complete"){const x=await readBody(req);return send(res,200,{character:completeCourse(x.character,x.courseId,x.completedHours,world)});}
   if(req.method==="POST"&&path==="/v1/careers/exam"){const x=await readBody(req);return send(res,200,attemptCertificateExam(x.character,x.certificateId,world));}
   if(req.method==="POST"&&path==="/v1/businesses/license"){const x=await readBody(req);return send(res,200,{character:obtainBusinessLicense(x.character,x.businessTypeId,world)});}
   if(req.method==="POST"&&path==="/v1/businesses/create"){const x=await readBody(req);return send(res,200,createBusiness(x.character,x.cityId,x.businessTypeId,world,x.businessId));}
   if(req.method==="POST"&&path==="/v1/businesses/settle"){const x=await readBody(req);return send(res,200,settleBusinessDay(x.business,x.settlement));}
   if(req.method==="POST"&&path==="/v1/businesses/estimate"){const x=await readBody(req);return send(res,200,estimateBusinessLaunch(x.character,x.cityId,x.businessTypeId,world));}
   return send(res,404,{error:"route not found"});
  }catch(error){const message=error instanceof Error?error.message:"unknown error";return send(res,/unknown|not available|required|must|insufficient|invalid|too large|adult|course|certificate|license|already/.test(message)?400:500,{error:message});}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const port=Number(process.env.PORT||8080);createApiServer().listen(port,"0.0.0.0",()=>process.stdout.write("SANTA development API listening on :"+port+"; in-memory only, no production authentication/persistence\n"));
}
