import test from "node:test";
import assert from "node:assert/strict";
import {getWorldSeed,validateWorldSeed,initializeWorld,applyMarketSupplyShock,advanceWorldTick,calculateCityEconomicImpact,createCharacter,enrollCourse,completeCourse,attemptCertificateExam,evaluateJobApplication,obtainBusinessLicense,createBusiness,settleBusinessDay} from "../src/index.js";
test("global seed contains 24 countries, 72 regions and five birthplaces",()=>{
 const result=validateWorldSeed(getWorldSeed());assert.equal(result.valid,true,result.errors.join("; "));
 assert.deepEqual(result.counts,{countries:24,regions:72,cities:24,playableCities:5,currencies:24,markets:5,tradeFlows:8});
});
test("five cities are selectable adult birthplaces",()=>{
 const world=initializeWorld();for(const city of world.cities.filter(x=>x.birthplaceSelectable)){
  const c=createCharacter({birthplaceCityId:city.id,age:18,characterId:"test_"+city.id},world);
  assert.equal(c.currentCityId,city.id);assert.equal(c.birthplaceCountryId,city.countryId);assert.equal(c.ageAtCreation,18);
 }
});
test("minors are rejected and age is fixed",()=>{
 const world=initializeWorld();assert.throws(()=>createCharacter({birthplaceCityId:"city_guangfu",age:17},world),/adult/);
 const c=createCharacter({birthplaceCityId:"city_guangfu",age:26},world);assert.equal(c.ageAtCreation,26);assert.equal("currentAge" in c,false);
});
test("global supply shock changes deterministic city cost with source trace",()=>{
 const world=initializeWorld(),shocked=applyMarketSupplyShock(world,"market_energy",-.2,"event_energy_cut");
 const a=advanceWorldTick(shocked,{hours:24}),b=advanceWorldTick(shocked,{hours:24});assert.deepEqual(a,b);
 const impact=calculateCityEconomicImpact(a,"city_guangfu");assert.equal(impact.worldTick,1);assert.ok(impact.components.some(x=>x.sourceId==="market_energy"));assert.ok(Number.isFinite(impact.localPriceIndex));
});
test("course completion and certificate unlock a regulated job",()=>{
 const world=initializeWorld(),initial=createCharacter({birthplaceCityId:"city_guangfu",characterId:"learner_1"},world);
 assert.equal(evaluateJobApplication(initial,"job_food_service",world).eligible,false);
 let c=enrollCourse(initial,"course_food_safety",world).character;c=completeCourse(c,"course_food_safety",8,world);
 const exam=attemptCertificateExam(c,"cert_food_safety",world);assert.equal(exam.passed,true);
 assert.equal(evaluateJobApplication(exam.character,"job_food_service",world).eligible,true);
});
test("business license, startup capital and daily settlement use integer units",()=>{
 const world=initializeWorld();let c=createCharacter({birthplaceCityId:"city_guangfu",characterId:"founder_1"},world);
 c=obtainBusinessLicense(c,"market_stall",world);const created=createBusiness(c,"city_guangfu","market_stall",world,"business_1");
 const settled=settleBusinessDay(created.business,{grossRevenueGcuMinor:5000,costOfGoodsGcuMinor:2000,payrollGcuMinor:500,operatingCostGcuMinor:1000,taxRateBps:1200});
 assert.equal(settled.settlement.operatingProfitGcuMinor,1500);assert.equal(settled.settlement.taxGcuMinor,180);assert.equal(settled.settlement.netProfitGcuMinor,1320);
});

test("world atlas and five city blockout layouts have valid references",async()=>{
 const {getWorldMap,getAllCityBlockouts,validateMapAssets}=await import("../src/index.js");
 const validation=validateMapAssets();assert.equal(validation.valid,true,validation.errors.join("; "));
 const atlas=getWorldMap(),blockouts=getAllCityBlockouts();
 assert.equal(atlas.features.filter(x=>x.featureType==="country").length,24);
 assert.equal(atlas.features.filter(x=>x.featureType==="region").length,72);
 assert.equal(blockouts.length,5);
 assert.ok(blockouts.every(x=>x.parcels.length===16&&x.roads.length===10&&x.pois.length===8));
});
