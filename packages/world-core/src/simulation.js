import {getWorldSeed} from "./catalog.js";
import {EMPLOYERS,JOBS} from "./careers.js";
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function initializeWorld(seed=getWorldSeed()){
 return {worldId:seed.worldId,worldVersion:seed.worldVersion,worldTick:0,worldTime:seed.initialWorldTime,continents:structuredClone(seed.continents),countries:structuredClone(seed.countries),regions:structuredClone(seed.regions),cities:structuredClone(seed.cities).map(c=>({...c,localPriceIndex:100})),currencies:structuredClone(seed.currencies),fxRates:seed.currencies.map(c=>({currencyId:c.id,rateToGcu:c.fxToGcu,baseRateToGcu:c.fxToGcu})),markets:seed.markets.map(m=>({...structuredClone(m),currentPriceGcu:m.basePriceGcu})),tradeFlows:structuredClone(seed.tradeFlows),employers:EMPLOYERS.map(x=>structuredClone(x)),jobOpenings:Object.fromEntries(JOBS.map(x=>[x.id,x.openings])),events:[],lastCommittedTick:0};
}
export function applyMarketSupplyShock(state,marketId,supplyDeltaPct,eventId){
 if(!Number.isFinite(supplyDeltaPct)||supplyDeltaPct<-.95||supplyDeltaPct>5)throw new RangeError("invalid supply shock");
 const next=structuredClone(state),market=next.markets.find(m=>m.id===marketId);if(!market)throw new Error("unknown market "+marketId);
 market.supplyUnits=Math.max(1,market.supplyUnits*(1+supplyDeltaPct));
 next.events.push({eventId:eventId||("event_"+marketId+"_"+(next.worldTick+1)),eventType:"market_supply_shock",marketId,supplyDeltaPct,createdAtTick:next.worldTick,status:"applied"});
 return next;
}
export function advanceWorldTick(state,options={}){
 const hours=options.hours??24;if(!Number.isFinite(hours)||hours<=0||hours>744)throw new RangeError("hours must be between 0 and 744");
 const next=structuredClone(state),fraction=hours/24;
 for(const m of next.markets){
  const supply=Math.max(1,m.supplyUnits),demandPressure=(m.demandUnits-supply)/supply,inventoryPressure=(m.targetInventoryUnits-m.inventoryUnits)/Math.max(1,m.targetInventoryUnits);
  const raw=(demandPressure*.018+inventoryPressure*.004)*fraction,change=clamp(raw,-m.volatility*fraction,m.volatility*fraction);
  m.currentPriceGcu=Math.max(.01,m.currentPriceGcu*(1+change));m.inventoryUnits=Math.max(0,m.inventoryUnits+(m.supplyUnits-m.demandUnits)*fraction);
 }
 const energy=next.markets.find(m=>m.id==="market_energy"),energyShock=energy?(energy.currentPriceGcu/energy.basePriceGcu)-1:0;
 for(const c of next.countries){
  const m=c.macro,tradeRatio=m.tradeBalanceGcuBillion/Math.max(1,c.gdpGcuBillion);
  m.inflationPct=clamp(m.inflationPct+energyShock*m.energyImportShare*.035*fraction,-2,35);
  m.growthPct=clamp(m.growthPct+tradeRatio*.025*fraction,-8,12);
  m.unemploymentPct=clamp(m.unemploymentPct-m.growthPct*.001*fraction,1,35);
 }
 for(const fx of next.fxRates){
  const c=next.countries.find(x=>x.currencyId===fx.currencyId);if(!c)continue;const m=c.macro,tradeRatio=m.tradeBalanceGcuBillion/Math.max(1,c.gdpGcuBillion);
  const delta=((m.policyRatePct-3)*.00012-(m.inflationPct-2)*.00009+tradeRatio*.0008-m.riskIndex*.000006)*fraction;
  fx.rateToGcu=clamp(fx.rateToGcu*(1+delta),fx.baseRateToGcu*.25,fx.baseRateToGcu*2.5);
 }
 const freight=next.markets.find(m=>m.id==="market_freight"),raw=next.markets.find(m=>m.id==="market_raw_materials");
 for(const city of next.cities){
  const fx=next.fxRates.find(x=>x.currencyId===city.currencyId),depreciation=fx?(fx.baseRateToGcu/fx.rateToGcu)-1:0;
  const freightDelta=freight?(freight.currentPriceGcu/freight.basePriceGcu)-1:0,rawDelta=raw?(raw.currentPriceGcu/raw.basePriceGcu)-1:0;
  const impact=energyShock*city.energyIntensity*.22+freightDelta*city.importShare*.18+rawDelta*city.importShare*.16+depreciation*city.importShare*.24;
  city.localPriceIndex=clamp(100*(1+impact),50,300);
 }
 next.worldTick++;next.lastCommittedTick=next.worldTick;next.worldTime=new Date(Date.parse(next.worldTime)+hours*3600000).toISOString();return next;
}
export function calculateCityEconomicImpact(state,cityId){
 const city=state.cities.find(c=>c.id===cityId);if(!city)throw new Error("unknown city "+cityId);
 const fx=state.fxRates.find(x=>x.currencyId===city.currencyId),components=[];
 for(const id of ["market_energy","market_freight","market_raw_materials"]){const m=state.markets.find(x=>x.id===id);if(m)components.push({sourceId:m.id,sourceName:m.name,baseline:m.basePriceGcu,current:m.currentPriceGcu});}
 return {worldId:state.worldId,worldTick:state.worldTick,cityId:city.id,cityName:city.name,countryId:city.countryId,currencyId:city.currencyId,fxRateToGcu:fx?.rateToGcu??null,localPriceIndex:Number(city.localPriceIndex.toFixed(4)),components,explanation:"本地生活成本由能源、进口物流、工业原料和本币汇率共同形成。"};
}
export function getGlobalMarketSnapshot(state){return state.markets.map(m=>({marketId:m.id,type:m.type,name:m.name,unit:m.unit,basePriceGcu:m.basePriceGcu,currentPriceGcu:Number(m.currentPriceGcu.toFixed(4)),supplyUnits:Math.round(m.supplyUnits),demandUnits:Math.round(m.demandUnits),inventoryUnits:Math.round(m.inventoryUnits),worldTick:state.worldTick}));}
