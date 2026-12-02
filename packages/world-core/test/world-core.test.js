import {convertGeoJson} from "../../../tools/gis/import-city-geojson.js";
import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {getWorldSeed,validateWorldSeed,initializeWorld,applyMarketSupplyShock,advanceWorldTick,calculateCityEconomicImpact,createCharacter,normalizeCharacterAppearance,updateCharacterAppearance,enrollCourse,cancelCourse,studyCourse,completeCourse,attemptCertificateExam,getCertificateExamQuestions,evaluateJobApplication,acceptJobOffer,endEmploymentContract,settleEmploymentShift,obtainBusinessLicense,createBusiness,sellBusinessGoods,restockBusinessInventory,estimateBusinessLaunch} from "../src/index.js";
import {createApiServer} from "../../../apps/world-api/src/server.js";
test("global seed contains 24 countries, 72 regions and five birthplaces",()=>{
 const result=validateWorldSeed(getWorldSeed());assert.equal(result.valid,true,result.errors.join("; "));
 assert.deepEqual(result.counts,{continents:6,countries:24,regions:72,cities:24,playableCities:5,currencies:24,markets:5,tradeFlows:8,monetaryAuthorities:24,fiscalAccounts:24,politicalParties:72,politicalCoalitions:48,politicalLeaders:24,electionSchedules:24});
});
test("five cities are selectable adult birthplaces",()=>{
 const world=initializeWorld();for(const city of world.cities.filter(x=>x.birthplaceSelectable)){
  const c=createCharacter({birthplaceCityId:city.id,age:18,characterId:"test_"+city.id},world);
  assert.equal(c.currentCityId,city.id);assert.equal(c.birthplaceCountryId,city.countryId);assert.equal(c.ageAtCreation,18);
 }
});

test("birthplace catalog exposes region, continent, currency and city economic tradeoffs",async()=>{
 const {getBirthplaceCatalog}=await import("../src/index.js");
 const options=getBirthplaceCatalog(getWorldSeed());
 assert.equal(options.length,5);
 for(const option of options){
  assert.ok(option.regionId&&option.regionName);
  assert.ok(option.continentId&&option.continentName);
  assert.ok(option.currencyCode&&option.currencyName);
  assert.ok(Number.isFinite(option.localCostIndex)&&option.localCostIndex>0);
  assert.ok(Number.isFinite(option.wageIndex)&&option.wageIndex>0);
  assert.ok(option.industries.length>0&&option.languages.length>0);
 }
});
test("characters retain an explicit multiplayer or singleplayer world namespace",()=>{
 const world=initializeWorld();
 const multiplayer=createCharacter({birthplaceCityId:"city_guangfu",age:18},world);
 const singleplayer=createCharacter({birthplaceCityId:"city_guangfu",age:18,mode:"singleplayer",saveId:"save_local_0001",worldId:"singleplayer_save_local_0001"},world);
 assert.equal(multiplayer.mode,"multiplayer");
 assert.equal(multiplayer.worldId,world.worldId);
 assert.equal(singleplayer.mode,"singleplayer");
 assert.equal(singleplayer.saveId,"save_local_0001");
 assert.equal(singleplayer.worldId,"singleplayer_save_local_0001");
 assert.equal(singleplayer.createdAtWorldTick,0);
 assert.throws(()=>createCharacter({birthplaceCityId:"city_guangfu",age:18,mode:"singleplayer"},world),/valid singleplayer saveId/);
});
test("character appearance is normalized, versioned and rejects invalid or stale edits",()=>{
 const world=initializeWorld();
 const created=createCharacter({birthplaceCityId:"city_guangfu",age:24,appearance:{gender:"female",hairStyle:"long",hairColor:"auburn",topColor:"red"}},world);
 assert.equal(created.appearanceVersion,1);assert.equal(created.appearance.gender,"female");assert.equal(created.appearance.hairStyle,"long");assert.equal(created.appearance.eyeColor,"brown");
 const updated=updateCharacterAppearance(created,{expectedVersion:1,appearance:{hairStyle:"ponytail",eyeColor:"green",topStyle:"jacket"}});
 assert.equal(updated.appearanceVersion,2);assert.equal(updated.appearance.gender,"female");assert.equal(updated.appearance.hairColor,"auburn");assert.equal(updated.appearance.eyeColor,"green");
 assert.throws(()=>updateCharacterAppearance(created,{expectedVersion:2,appearance:{hairStyle:"short"}}),error=>error.statusCode===409);
 assert.throws(()=>normalizeCharacterAppearance({hairStyle:"dragon"}),/invalid character appearance/);
 assert.throws(()=>normalizeCharacterAppearance({unexpected:"value"}),/unknown character appearance field/);
 const defaults=createCharacter({birthplaceCityId:"city_guangfu",age:18},world);assert.equal(defaults.appearance.gender,"male");assert.equal(defaults.appearanceVersion,1);
});
test("minors are rejected and age is fixed",()=>{
 const world=initializeWorld();assert.throws(()=>createCharacter({birthplaceCityId:"city_guangfu",age:17},world),/adult/);
 const c=createCharacter({birthplaceCityId:"city_guangfu",age:26},world);assert.equal(c.ageAtCreation,26);assert.equal("currentAge" in c,false);
});
test("global supply shock changes deterministic city cost with source trace",()=>{
 const world=initializeWorld();assert.equal(world.monetaryAuthorities.length,24);assert.equal(world.fiscalAccounts.length,24);assert.equal(world.politicalParties.length,72);assert.equal(world.electionSchedules.length,24);const shocked=applyMarketSupplyShock(world,"market_energy",-.2,"event_energy_cut");
 const a=advanceWorldTick(shocked,{hours:24}),b=advanceWorldTick(shocked,{hours:24});assert.deepEqual(a,b);
 const impact=calculateCityEconomicImpact(a,"city_guangfu");assert.equal(impact.worldTick,1);assert.ok(impact.components.some(x=>x.sourceId==="market_energy"));assert.ok(Number.isFinite(impact.localPriceIndex));assert.ok(Number.isFinite(impact.macro.policyRatePct));assert.ok(Number.isFinite(impact.fiscal.debtGcuBillion));assert.ok(Number.isFinite(impact.trade.exportsGcuBillion));
 const energyDriver=impact.impactBreakdown.drivers.find(x=>x.sourceId==="market_energy");
 assert.ok(energyDriver&&energyDriver.impactPctPoints>0,"an energy supply shock must be attributable to the city cost index");
 assert.ok(Math.abs(impact.impactBreakdown.localPriceIndex-impact.localPriceIndex)<0.0001);
 assert.ok(impact.supplyChain.routes.some(x=>x.flowId==="trade_palm_linghai_food"&&x.direction==="import"));
 assert.ok(impact.supplyChain.routes.some(x=>x.flowId==="trade_southstar_linghai_metals"&&x.direction==="import"));
 assert.ok(impact.supplyChain.routes.some(x=>x.flowId==="trade_linghai_aster_electronics"&&x.direction==="export"));
 const foodImport=impact.supplyChain.routes.find(x=>x.flowId==="trade_palm_linghai_food");
 const electronicsExport=impact.supplyChain.routes.find(x=>x.flowId==="trade_linghai_aster_electronics");
 assert.ok(foodImport.estimatedTariffGcu>0);
 assert.equal(foodImport.tariffPayerCountryId,"country_linghai");
 assert.equal(electronicsExport.estimatedTariffGcu,0,"exporter must not be charged the importer's tariff");
 assert.equal(electronicsExport.tariffPayerCountryId,"country_aster");
 assert.ok(electronicsExport.partnerCountryName);
 assert.ok(impact.supplyChain.routes.every(x=>Number.isFinite(x.tradeValueGcu)&&Number.isFinite(x.estimatedFreightCostGcu)));
});
test("course progress is server-counted, capped and required before completion",()=>{
 const world=initializeWorld(),initial=createCharacter({birthplaceCityId:"city_guangfu",characterId:"learner_1"},world);
 assert.equal(evaluateJobApplication(initial,"job_food_service",world).eligible,false);
 let c=enrollCourse(initial,"course_food_safety",world).character;
 assert.throws(()=>completeCourse(c,"course_food_safety",world),/duration/);
 c=studyCourse(c,"course_food_safety",4,world).character;
 assert.throws(()=>studyCourse(c,"course_food_safety",4.5,world),/at most 4/);
 c=studyCourse(c,"course_food_safety",4,world).character;
 assert.throws(()=>studyCourse(c,"course_food_safety",1,world),/daily study limit/);
 c=completeCourse(c,"course_food_safety",world);
 assert.equal(c.skills.food_safety.level,32);
 const examQuestions=getCertificateExamQuestions("cert_food_safety");
 const answers={food_1:"b",food_2:"a",food_3:"c",food_4:"b",food_5:"a"};
 assert.equal(examQuestions.length,5);
 const exam=attemptCertificateExam(c,"cert_food_safety",world,answers);assert.equal(exam.passed,true);assert.equal(exam.score,100);
 assert.equal(evaluateJobApplication(exam.character,"job_food_service",world).eligible,true);
});
test("certificate exam grades answers rather than automatically granting a credential",()=>{
 const world=initializeWorld();let c=createCharacter({birthplaceCityId:"city_guangfu"},world);
 c=enrollCourse(c,"course_food_safety",world).character;c=studyCourse(c,"course_food_safety",4,world).character;c=studyCourse(c,"course_food_safety",4,world).character;c=completeCourse(c,"course_food_safety",world);
 const result=attemptCertificateExam(c,"cert_food_safety",world,{food_1:"a",food_2:"b",food_3:"a",food_4:"a",food_5:"c"});
 assert.equal(result.passed,false);assert.equal(result.score,0);assert.equal(result.character.certificates.length,0);
});
test("career lifecycle keeps unique IDs across course re-enrolment, certificate reissue and job rehire",()=>{
 const world=initializeWorld();let c=createCharacter({birthplaceCityId:"city_guangfu",characterId:"career_lifecycle_1"},world);
 const firstCourse=enrollCourse(c,"course_customer_service",world);
 const cancelled=cancelCourse(firstCourse.character,"course_customer_service",world);
 assert.equal(cancelled.enrollment.status,"cancelled");assert.equal(cancelled.refundedMinor,0);
 const secondCourse=enrollCourse(cancelled.character,"course_customer_service",world);
 assert.notEqual(secondCourse.enrollment.enrollmentId,firstCourse.enrollment.enrollmentId);
 c=enrollCourse(secondCourse.character,"course_food_safety",world).character;
 c=studyCourse(c,"course_food_safety",4,world).character;c=studyCourse(c,"course_food_safety",4,world).character;c=completeCourse(c,"course_food_safety",world);
 const answers={food_1:"b",food_2:"a",food_3:"c",food_4:"b",food_5:"a"};
 const firstExam=attemptCertificateExam(c,"cert_food_safety",world,answers);
 const revoked={...firstExam.character,certificates:firstExam.character.certificates.map(x=>({...x,status:"revoked"}))};
 const secondExam=attemptCertificateExam(revoked,"cert_food_safety",world,answers);
 assert.notEqual(secondExam.character.certificates[1].credentialId,firstExam.character.certificates[0].credentialId);
 const hired=acceptJobOffer(secondExam.character,"job_food_service",world);
 const ended=endEmploymentContract(hired.character,hired.contract.contractId,hired.world);
 assert.equal(ended.contract.status,"ended");assert.equal(ended.world.jobOpenings.job_food_service,24);
 const rehired=acceptJobOffer(ended.character,"job_food_service",ended.world);
 assert.notEqual(rehired.contract.contractId,hired.contract.contractId);assert.equal(rehired.world.jobOpenings.job_food_service,23);
});
test("employment offer reserves a real finite employer payroll and pays local currency",()=>{
 const world=initializeWorld();let c=createCharacter({birthplaceCityId:"city_guangfu"},world);
 c=enrollCourse(c,"course_food_safety",world).character;c=studyCourse(c,"course_food_safety",4,world).character;c=studyCourse(c,"course_food_safety",4,world).character;c=completeCourse(c,"course_food_safety",world);
 c=attemptCertificateExam(c,"cert_food_safety",world,{food_1:"b",food_2:"a",food_3:"c",food_4:"b",food_5:"a"}).character;
 const reserveBefore=world.employers.find(x=>x.id==="employer_food_group").payrollReserveGcuMinor;
 const hired=acceptJobOffer(c,"job_food_service",world),balanceBefore=hired.character.wallet.balanceMinor;
 assert.equal(world.jobOpenings.job_food_service,24);
 assert.equal(hired.world.jobOpenings.job_food_service,23);
 const paid=settleEmploymentShift(hired.character,hired.contract.contractId,8,hired.world);
 assert.ok(paid.character.wallet.balanceMinor>balanceBefore);
 assert.equal(paid.receipt.hoursWorked,8);
 assert.equal(paid.world.employers.find(x=>x.id==="employer_food_group").payrollReserveGcuMinor,reserveBefore-paid.receipt.payrollGcuMinor);
 assert.equal(hired.world.employers.find(x=>x.id==="employer_food_group").payrollReserveGcuMinor,reserveBefore);
 assert.throws(()=>settleEmploymentShift(paid.character,hired.contract.contractId,5,paid.world),/daily work limit/);
});
test("business startup charges both working capital and inventory and records sales",()=>{
 const world=initializeWorld();let c=createCharacter({birthplaceCityId:"city_guangfu",characterId:"founder_1"},world);
 const estimate=estimateBusinessLaunch(c,"city_guangfu","market_stall",world);
 assert.equal(estimate.totalGcu,estimate.licenseFeeGcu+estimate.capitalGcu+estimate.initialInventoryGcu);assert.equal(estimate.ownerHasEnoughFunds,true);
 c=obtainBusinessLicense(c,"market_stall",world);
 const created=createBusiness(c,"city_guangfu","market_stall",world,"business_1");
 assert.equal(created.business.inventoryUnits,60);
 assert.equal(created.business.cashBalanceGcuMinor,created.business.paidInCapitalGcuMinor);
 const sale=sellBusinessGoods(created.business,10,world);
 assert.equal(sale.receipt.unitsSold,10);assert.ok(sale.business.cashBalanceGcuMinor>created.business.cashBalanceGcuMinor);
 const restock=restockBusinessInventory(sale.business,5,world);
 assert.equal(restock.business.inventoryUnits,55);
 assert.equal(restock.business.cashBalanceGcuMinor<sale.business.cashBalanceGcuMinor,true);
});
test("business cannot sell more than inventory or restock without cash",()=>{
 const world=initializeWorld();let c=createCharacter({birthplaceCityId:"city_guangfu"},world);
 c=obtainBusinessLicense(c,"market_stall",world);const b=createBusiness(c,"city_guangfu","market_stall",world).business;
 const sale=sellBusinessGoods(b,1000,world);assert.equal(sale.receipt.unitsSold,b.dailySalesLimitUnits);assert.throws(()=>sellBusinessGoods(sale.business,1,world),/capacity|inventory/);
 assert.throws(()=>restockBusinessInventory({...b,cashBalanceGcuMinor:0},1,world),/insufficient/);
});
test("world atlas and five city blockout layouts have valid references",async()=>{
 const {getWorldMap,getAllCityBlockouts,validateMapAssets}=await import("../src/index.js");
 const validation=validateMapAssets();assert.equal(validation.valid,true,validation.errors.join("; "));
 const atlas=getWorldMap(),blockouts=getAllCityBlockouts();
 assert.equal(atlas.features.filter(x=>x.featureType==="country").length,24);
 assert.equal(atlas.features.filter(x=>x.featureType==="region").length,72);
 assert.equal(blockouts.length,5);
 assert.ok(blockouts.every(x=>x.parcels.length===16&&x.roads.length===60&&x.roadNodes.length===36&&x.pois.length===8));
});

test("map validator rejects country containment, region overlap and city-parent errors",async()=>{
 const {getWorldMap,getAllCityBlockouts,validateMapData,getWorldSeed}=await import("../src/index.js");
 const base={map:getWorldMap(),blockouts:getAllCityBlockouts(),seed:getWorldSeed()};
 const outside=structuredClone(base);
 const country=outside.map.features.find(x=>x.featureId==="country_linghai");
 for(const index of [0,3,4]){country.geometry.coordinates[0][index][0]=599;country.polygon[index][0]=599;}
 assert.ok(validateMapData(outside).errors.some(x=>x.includes("country boundary outside continent")));
 const overlap=structuredClone(base);
 const first=overlap.map.features.find(x=>x.featureId==="region_linghai_capital");
 const second=overlap.map.features.find(x=>x.featureId==="region_linghai_east");
 second.geometry.coordinates[0]=structuredClone(first.geometry.coordinates[0]);second.polygon=structuredClone(first.polygon);
 const overlapErrors=validateMapData(overlap).errors;
 assert.ok(overlapErrors.some(x=>x.includes("region boundaries overlap")));
 const incomplete=structuredClone(base);
 const lastRegion=incomplete.map.features.find(x=>x.featureId==="region_linghai_industry");
 for(const index of [1,2]){lastRegion.geometry.coordinates[0][index][0]=690;lastRegion.polygon[index][0]=690;}
 assert.ok(validateMapData(incomplete).errors.some(x=>x.includes("regions do not fully cover country")));
 const cityOutside=structuredClone(base);
 const city=cityOutside.map.features.find(x=>x.featureId==="city_guangfu");
 city.geometry.coordinates=[9999,9999];city.point=[9999,9999];
 assert.ok(validateMapData(cityOutside).errors.some(x=>x.includes("city point outside parent region")));
});

test("map validator checks city district coverage, road topology and parcel containment",async()=>{
 const {getWorldMap,getAllCityBlockouts,validateMapData,getWorldSeed}=await import("../src/index.js");
 const base={map:getWorldMap(),blockouts:getAllCityBlockouts(),seed:getWorldSeed()};
 const brokenRoad=structuredClone(base);
 brokenRoad.blockouts[0].roads[0].start=[5,0];
 assert.ok(validateMapData(brokenRoad).errors.some(x=>x.includes("road endpoint differs from graph node")));
 const brokenParcel=structuredClone(base);
 brokenParcel.blockouts[0].parcels[0].center=[1900,1900];
 assert.ok(validateMapData(brokenParcel).errors.some(x=>x.includes("parcel outside city bounds")||x.includes("parcel outside or inconsistent")));
 const brokenDistrict=structuredClone(base);
 brokenDistrict.blockouts[0].districts[0].polygon[1][0]=2500;
 assert.ok(validateMapData(brokenDistrict).errors.some(x=>x.includes("district polygon outside city bounds")));
});
async function withApi(fn){
 const server=createApiServer();await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const address=server.address(),base="http://127.0.0.1:"+address.port;
 try{return await fn(base);}finally{const closed=new Promise(resolve=>server.close(resolve));server.closeAllConnections?.();await closed;}
}
test("API exposes city blockout and persists authoritative career/business state for its process",async()=>{
 await withApi(async base=>{
  const blockout=await fetch(base+"/v1/worlds/santa-world-v1/cities/city_guangfu/blockout");
  assert.equal(blockout.status,200);assert.equal((await blockout.json()).parcels.length,16);
  const registered=await fetch(base+"/v1/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"api-test@example.test",password:"a-long-api-test-password-2026"})});
  assert.equal(registered.status,201);const session=(await registered.json()).session,token=session.token;
  const created=await fetch(base+"/v1/characters",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+token,"idempotency-key":"character-create-01"},body:JSON.stringify({birthplaceCityId:"city_guangfu",age:18})});
  assert.equal(created.status,201);const {character}=await created.json();
  const enrollBody=JSON.stringify({courseId:"course_food_safety"});
  const headers={"content-type":"application/json","authorization":"Bearer "+token,"idempotency-key":"course-enroll-01"};
  const first=await fetch(base+"/v1/characters/"+character.characterId+"/courses/enroll",{method:"POST",headers,body:enrollBody});
  const firstJson=await first.json();assert.equal(first.status,200);
  const repeat=await fetch(base+"/v1/characters/"+character.characterId+"/courses/enroll",{method:"POST",headers,body:enrollBody});
  assert.deepEqual(await repeat.json(),firstJson);
  const conflict=await fetch(base+"/v1/characters/"+character.characterId+"/courses/enroll",{method:"POST",headers,body:JSON.stringify({courseId:"course_customer_service"})});
  assert.equal(conflict.status,409);
  const forged=await fetch(base+"/v1/characters/"+character.characterId+"/courses/complete",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+token,"idempotency-key":"course-complete-01"},body:JSON.stringify({courseId:"course_food_safety",character:{skills:{food_safety:{level:100}},courseEnrollments:[{courseId:"course_food_safety",status:"enrolled",completedHours:999}]}})});
  assert.equal(forged.status,400);
  const economicImpact=await fetch(base+"/v1/worlds/santa-world-v1/cities/city_guangfu/economic-impact");
  assert.equal(economicImpact.status,200);
  const impact=await economicImpact.json();
  assert.ok(Array.isArray(impact.impactBreakdown.drivers));
  assert.ok(Array.isArray(impact.supplyChain.routes));
  assert.ok(impact.supplyChain.routes.some(route=>route.direction==="import"));
  const health=await fetch(base+"/health");const status=await health.json();assert.equal(status.productionReady,false);assert.equal(status.authentication,"enabled");
  const publicSettlement=await fetch(base+"/v1/businesses/settle",{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
  assert.equal(publicSettlement.status,404);
 });
});

test("every country has a linked central bank, treasury, election and political institutions",()=>{
 const seed=getWorldSeed();
 for(const country of seed.countries){
  const bank=seed.monetaryAuthorities.find(x=>x.id===country.government.monetaryAuthorityId);
  const treasury=seed.fiscalAccounts.find(x=>x.id===country.government.treasuryId);
  const election=seed.electionSchedules.find(x=>x.id===country.government.electionScheduleId);
  const leader=seed.politicalLeaders.find(x=>x.id===country.government.headOfStateNpcId);
  const coalition=seed.politicalCoalitions.find(x=>x.id===country.government.rulingCoalitionId);
  assert.ok(bank&&treasury&&election&&leader&&coalition,country.id);
  assert.equal(bank.countryId,country.id);assert.equal(treasury.countryId,country.id);
  assert.equal(election.countryId,country.id);assert.equal(leader.countryId,country.id);
 }
});
test("trade, monetary policy, fiscal accounts and government confidence evolve deterministically",()=>{
 const world=initializeWorld(),a=advanceWorldTick(world,{hours:24}),b=advanceWorldTick(world,{hours:24});
 assert.deepEqual(a,b);
 assert.ok(a.tradeAccounts.some(x=>x.lastExportsGcuBillion>0));
 assert.ok(a.tradeAccounts.some(x=>x.lastImportsGcuBillion>0));
 assert.ok(a.monetaryAuthorities.some(x=>x.policyRatePct!==world.monetaryAuthorities.find(y=>y.id===x.id).policyRatePct));
 assert.ok(a.fiscalAccounts.some(x=>x.treasuryCashGcuBillion!==world.fiscalAccounts.find(y=>y.id===x.id).treasuryCashGcuBillion));
 assert.ok(a.politicalCoalitions.some(x=>x.confidenceIndex!==world.politicalCoalitions.find(y=>y.id===x.id).confidenceIndex));
});
test("seed validator rejects missing central bank references",()=>{
 const seed=getWorldSeed();seed.monetaryAuthorities=seed.monetaryAuthorities.slice(1);
 const result=validateWorldSeed(seed);assert.equal(result.valid,false);
 assert.ok(result.errors.some(x=>x.includes("monetary authority")));
});

test("Unity Android project bundles the canonical five-city assets",()=>{
 const projectVersion=readFileSync(new URL("../../../client-unity/ProjectSettings/ProjectVersion.txt",import.meta.url),"utf8");
 const manifest=JSON.parse(readFileSync(new URL("../../../client-unity/Packages/manifest.json",import.meta.url),"utf8"));
 const bundled=JSON.parse(readFileSync(new URL("../../../client-unity/Assets/Resources/WorldData/city-blockouts.json",import.meta.url),"utf8"));
 const source=JSON.parse(readFileSync(new URL("../../../data/world/v1/city-blockouts.json",import.meta.url),"utf8"));
 const androidManifest=readFileSync(new URL("../../../client-unity/Assets/Plugins/Android/AndroidManifest.xml",import.meta.url),"utf8");
 assert.match(projectVersion,/6000\.3/);
 assert.ok(manifest.dependencies["com.unity.render-pipelines.universal"]);
 assert.deepEqual(bundled,source);
 assert.equal(bundled.blockouts.length,5);
 assert.match(androidManifest,/usesCleartextTraffic="true"/);
});

test("Unity Android build profile pins API 36, IL2CPP and ARM64",()=>{
 const profile=readFileSync(new URL("../../../client-unity/Assets/Editor/AndroidBuildProfile.cs",import.meta.url),"utf8");
 assert.match(profile,/AndroidApiLevel36/);
 assert.match(profile,/ScriptingImplementation\.IL2CPP/);
 assert.match(profile,/AndroidArchitecture\.ARM64/);
 assert.match(profile,/buildAppBundle\s*=\s*true/);
});

test("licensed WGS84 city GeoJSON imports into local metre coordinates",()=>{
 const manifest={
  cityId:"city_guangfu",
  coordinateSystem:"EPSG:4326",
  origin:{longitude:113.2644,latitude:23.1291},
  source:{name:"synthetic fixture",url:"https://example.com/geo-fixture",licenseId:"ODbL-1.0",attribution:"Synthetic test data",commercialUseAllowed:true,shareAlikeRequired:true,retrievedAt:"2026-12-01"}
 };
 const input={type:"FeatureCollection",features:[
  {type:"Feature",id:"origin",properties:{layer:"poi",name:"origin"},geometry:{type:"Point",coordinates:[113.2644,23.1291]}},
  {type:"Feature",id:"road",properties:{highway:"residential"},geometry:{type:"LineString",coordinates:[[113.2644,23.1291],[113.2654,23.1291]]}},
  {type:"Feature",id:"block",properties:{building:"yes"},geometry:{type:"Polygon",coordinates:[[[113.2644,23.1291],[113.2654,23.1291],[113.2654,23.1301],[113.2644,23.1301],[113.2644,23.1291]]]}}
 ]};
 const converted=convertGeoJson(input,manifest);
 assert.equal(converted.cityId,"city_guangfu");
 assert.equal(converted.coordinateSystem,"CITY_LOCAL_METERS_V1");
 assert.equal(converted.projection.name,"UTM");
 assert.equal(converted.features.length,3);
 assert.deepEqual(converted.features[0].geometry.coordinates,[0,0]);
 assert.ok(converted.features[1].geometry.coordinates[1][0]>90);
 assert.equal(converted.features[2].geometry.coordinates[0].length,5);
 assert.equal(converted.source.licenseId,"ODbL-1.0");
});
test("GIS importer rejects missing commercial permission, attribution and invalid geometry",()=>{
 const manifest={cityId:"city_guangfu",coordinateSystem:"EPSG:4326",origin:{longitude:113.2644,latitude:23.1291},source:{name:"fixture",url:"https://example.com",licenseId:"unknown",attribution:"",commercialUseAllowed:false,shareAlikeRequired:false}};
 const input={type:"FeatureCollection",features:[{type:"Feature",id:"p",properties:{},geometry:{type:"Point",coordinates:[113.2644,23.1291]}}]};
 assert.throws(()=>convertGeoJson(input,manifest),/commercial use/);
 const allowed={...manifest,source:{...manifest.source,commercialUseAllowed:true}};
 assert.throws(()=>convertGeoJson(input,allowed),/attribution/);
 const attributed={...allowed,source:{...allowed.source,attribution:"Required attribution"}};
 const invalid={type:"FeatureCollection",features:[{type:"Feature",id:"bad",properties:{},geometry:{type:"Polygon",coordinates:[[[1,2],[3,4],[5,6]]]}}]};
 assert.throws(()=>convertGeoJson(invalid,attributed),/ring|polygon/);
});

test("PostgreSQL schema and repository define durable account, character and ledger boundaries",async()=>{
 const schema=readFileSync(new URL("../../../storage/postgres/migrations/001_initial_schema.sql",import.meta.url),"utf8");
 const repository=await import("../../../storage/postgres/repository.js");
 assert.match(schema,/UNIQUE\s*\(account_id,slot\)/);
 assert.match(schema,/CHECK\(age_at_creation BETWEEN 18 AND 75\)/);
 assert.match(schema,/CREATE TABLE IF NOT EXISTS wallet_ledger/);
 assert.match(schema,/CREATE TABLE IF NOT EXISTS world_snapshots/);
 assert.match(schema,/CREATE TABLE IF NOT EXISTS idempotency_records/);
 assert.match(schema,/ledger rows are append-only/);
 assert.equal(typeof repository.PostgresRepository.connect,"function");
});

test("PostgreSQL repository includes business atomicity and fenced world tick leases",async()=>{
 const schema=readFileSync(new URL("../../../storage/postgres/migrations/002_world_leases.sql",import.meta.url),"utf8");
 const repository=await import("../../../storage/postgres/repository.js");
 assert.match(schema,/fencing_token/);
 assert.match(repository.PostgresRepository.prototype.createBusinessAtomic.toString(),/wallet_ledger/);
 assert.match(repository.PostgresRepository.prototype.executeBusinessCommand.toString(),/business_ledger/);
 assert.match(repository.PostgresRepository.prototype.executeCharacterWorldCommand.toString(),/world_snapshots/);
 assert.match(repository.PostgresRepository.prototype.executeCharacterWorldCommand.toString(),/wallet_ledger/);
 assert.match(repository.PostgresRepository.prototype.executeCharacterCommand.toString(),/syncCharacterProjections/);
 assert.match(repository.PostgresRepository.prototype.syncCharacterProjections.toString(),/course_enrollments/);
 assert.match(repository.PostgresRepository.prototype.syncCharacterProjections.toString(),/certificate_credentials/);
 assert.match(repository.PostgresRepository.prototype.syncCharacterProjections.toString(),/employment_contracts/);
 assert.match(repository.PostgresRepository.prototype.auditCharacterProjections.toString(),/state_mismatch/);
 assert.match(repository.PostgresRepository.prototype.rebuildCharacterProjections.toString(),/pruneOrphans/);
 const payrollSchema=readFileSync(new URL("../../../storage/postgres/migrations/004_business_and_payroll_projections.sql",import.meta.url),"utf8");
 assert.match(payrollSchema,/employer_payroll_ledger/);
 assert.match(payrollSchema,/business_licenses/);
 assert.match(repository.PostgresRepository.prototype.syncCharacterProjections.toString(),/business_licenses/);
 assert.match(repository.PostgresRepository.prototype.syncEmployerPayrollAccounts.toString(),/employer_payroll_ledger/);
 assert.match(repository.PostgresRepository.prototype.auditEmployerPayrollProjection.toString(),/ledger_mismatch/);
 assert.match(repository.PostgresRepository.prototype.rebuildEmployerPayrollProjection.toString(),/employer_payroll_accounts/);
 await assert.rejects(()=>repository.PostgresRepository.prototype.saveWorldSnapshot.call({},"not-allowed"),/unfenced/);
 assert.match(repository.PostgresRepository.prototype.commitWorldTick.toString(),/expectedPreviousHash/);
 assert.match(repository.PostgresRepository.prototype.rotateSession.toString(),/transaction/);
});
test("world snapshot hashing is stable across JSONB key order and undefined fields",async()=>{
 const {hashWorldSnapshot,canonicalJson}=await import("../src/serialization.js");
 assert.equal(hashWorldSnapshot({b:2,a:1}),hashWorldSnapshot({a:1,b:2}));
 assert.equal(hashWorldSnapshot({a:1,ignored:undefined}),hashWorldSnapshot({a:1}));
 assert.equal(canonicalJson([undefined,1]),"[null,1]");
});
