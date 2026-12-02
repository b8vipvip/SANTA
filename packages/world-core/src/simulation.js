import {getWorldSeed} from "./catalog.js";
import {EMPLOYERS,JOBS} from "./careers.js";
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function initializeWorld(seed=getWorldSeed()){
 const tradeAccounts=seed.countries.map(c=>({countryId:c.id,lastExportsGcuBillion:0,lastImportsGcuBillion:0,lastTariffRevenueGcuBillion:0,lastFreightCostGcuBillion:0,cumulativeExportsGcuBillion:0,cumulativeImportsGcuBillion:0}));
 return {worldId:seed.worldId,worldVersion:seed.worldVersion,worldTick:0,worldTime:seed.initialWorldTime,continents:structuredClone(seed.continents),countries:structuredClone(seed.countries),regions:structuredClone(seed.regions),cities:structuredClone(seed.cities).map(c=>({...c,localPriceIndex:100})),currencies:structuredClone(seed.currencies),fxRates:seed.currencies.map(c=>({currencyId:c.id,rateToGcu:c.fxToGcu,baseRateToGcu:c.fxToGcu})),markets:seed.markets.map(m=>({...structuredClone(m),currentPriceGcu:m.basePriceGcu})),tradeFlows:structuredClone(seed.tradeFlows),monetaryAuthorities:structuredClone(seed.monetaryAuthorities),fiscalAccounts:structuredClone(seed.fiscalAccounts),politicalParties:structuredClone(seed.politicalParties),politicalCoalitions:structuredClone(seed.politicalCoalitions),politicalLeaders:structuredClone(seed.politicalLeaders),electionSchedules:structuredClone(seed.electionSchedules),tradeAccounts,employers:EMPLOYERS.map(x=>structuredClone(x)),jobOpenings:Object.fromEntries(JOBS.map(x=>[x.id,x.openings])),events:[],lastCommittedTick:0};
}
export function applyMarketSupplyShock(state,marketId,supplyDeltaPct,eventId){
 if(!Number.isFinite(supplyDeltaPct)||supplyDeltaPct<-.95||supplyDeltaPct>5)throw new RangeError("invalid supply shock");
 const next=structuredClone(state),market=next.markets.find(m=>m.id===marketId);if(!market)throw new Error("unknown market "+marketId);
 market.supplyUnits=Math.max(1,market.supplyUnits*(1+supplyDeltaPct));next.events.push({eventId:eventId||("event_"+marketId+"_"+(next.worldTick+1)),eventType:"market_supply_shock",marketId,supplyDeltaPct,createdAtTick:next.worldTick,status:"applied"});return next;
}
function updateTradeAccounts(state,fraction){
 for(const a of state.tradeAccounts){a.lastExportsGcuBillion=0;a.lastImportsGcuBillion=0;a.lastTariffRevenueGcuBillion=0;a.lastFreightCostGcuBillion=0;}
 const freight=state.markets.find(x=>x.id==="market_freight");
 for(const flow of state.tradeFlows){
  const market=state.markets.find(x=>x.id===flow.commodityMarketId);if(!market)continue;
  const value=flow.quantityUnits*market.currentPriceGcu*fraction,tariff=value*flow.tariffBps/10000,freightCost=flow.quantityUnits*(freight?.currentPriceGcu??0)*flow.freightIndex*fraction;
  const exporter=state.tradeAccounts.find(x=>x.countryId===flow.exporterCountryId),importer=state.tradeAccounts.find(x=>x.countryId===flow.importerCountryId);
  if(exporter){exporter.lastExportsGcuBillion+=value/1e9;exporter.lastFreightCostGcuBillion+=freightCost/1e9;}
  if(importer){importer.lastImportsGcuBillion+=value/1e9;importer.lastTariffRevenueGcuBillion+=tariff/1e9;}
 }
 for(const a of state.tradeAccounts){a.cumulativeExportsGcuBillion+=a.lastExportsGcuBillion;a.cumulativeImportsGcuBillion+=a.lastImportsGcuBillion;}
}
export function advanceWorldTick(state,options={}){
 const hours=options.hours??24;if(!Number.isFinite(hours)||hours<=0||hours>744)throw new RangeError("hours must be between 0 and 744");
 const next=structuredClone(state),fraction=hours/24;
 for(const m of next.markets){const supply=Math.max(1,m.supplyUnits),demandPressure=(m.demandUnits-supply)/supply,inventoryPressure=(m.targetInventoryUnits-m.inventoryUnits)/Math.max(1,m.targetInventoryUnits),raw=(demandPressure*.018+inventoryPressure*.004)*fraction,change=clamp(raw,-m.volatility*fraction,m.volatility*fraction);m.currentPriceGcu=Math.max(.01,m.currentPriceGcu*(1+change));m.inventoryUnits=Math.max(0,m.inventoryUnits+(m.supplyUnits-m.demandUnits)*fraction);}
 updateTradeAccounts(next,fraction);
 const energy=next.markets.find(m=>m.id==="market_energy"),energyShock=energy?(energy.currentPriceGcu/energy.basePriceGcu)-1:0;
 for(const c of next.countries){const m=c.macro,t=next.tradeAccounts.find(x=>x.countryId===c.id),tradeRatio=m.tradeBalanceGcuBillion/Math.max(1,c.gdpGcuBillion),dailyNet=(t?.lastExportsGcuBillion??0)-(t?.lastImportsGcuBillion??0);m.tradeBalanceGcuBillion=clamp(m.tradeBalanceGcuBillion*.98+dailyNet*365*.02,-c.gdpGcuBillion*.3,c.gdpGcuBillion*.3);m.inflationPct=clamp(m.inflationPct+energyShock*m.energyImportShare*.035*fraction,-2,35);m.growthPct=clamp(m.growthPct+tradeRatio*.025*fraction,-8,12);m.unemploymentPct=clamp(m.unemploymentPct-m.growthPct*.001*fraction,1,35);}
 for(const a of next.monetaryAuthorities){const c=next.countries.find(x=>x.id===a.countryId);if(!c)continue;const m=c.macro,gap=m.inflationPct-a.inflationTargetPct,outputGap=m.growthPct-2.5,delta=clamp(gap*.012-outputGap*.003,-.08,.08)*fraction;a.policyRatePct=clamp(a.policyRatePct+delta,.1,20);a.foreignReservesGcuBillion=clamp(a.foreignReservesGcuBillion+(m.tradeBalanceGcuBillion/365)*.0005*fraction,0,c.gdpGcuBillion*.8);m.policyRatePct=a.policyRatePct;}
 for(const a of next.fiscalAccounts){const c=next.countries.find(x=>x.id===a.countryId);if(!c)continue;const t=next.tradeAccounts.find(x=>x.countryId===c.id),rev=a.annualRevenueGcuBillion*clamp(1+c.macro.growthPct*.004,.8,1.2)/365*fraction+(t?.lastTariffRevenueGcuBillion??0),spend=a.annualSpendingGcuBillion*clamp(1+c.macro.inflationPct*.002,.8,1.3)/365*fraction,deficit=spend-rev;a.treasuryCashGcuBillion+=rev-spend;a.debtGcuBillion=deficit>0?a.debtGcuBillion+deficit:Math.max(0,a.debtGcuBillion+deficit*.25);c.macro.debtToGdpPct=a.debtGcuBillion/c.gdpGcuBillion*100;}
 for(const coalition of next.politicalCoalitions.filter(x=>x.coalitionType==="governing")){const c=next.countries.find(x=>x.id===coalition.countryId);if(!c)continue;const m=c.macro,performance=clamp(56+m.growthPct*2-Math.max(0,m.inflationPct-2)*2.2-(m.unemploymentPct-5)*1.4,0,100);coalition.confidenceIndex=clamp(coalition.confidenceIndex*.96+performance*.04,0,100);c.government.confidenceIndex=coalition.confidenceIndex;const leader=next.politicalLeaders.find(x=>x.id===c.government.headOfStateNpcId);if(leader)leader.approvalIndex=clamp(leader.approvalIndex*.97+coalition.confidenceIndex*.03,0,100);}
 for(const e of next.electionSchedules)if(Date.parse(next.worldTime)>=Date.parse(e.nextElectionAt))e.status="election_due";
 for(const fx of next.fxRates){const c=next.countries.find(x=>x.currencyId===fx.currencyId);if(!c)continue;const m=c.macro,t=m.tradeBalanceGcuBillion/Math.max(1,c.gdpGcuBillion),a=next.monetaryAuthorities.find(x=>x.countryId===c.id),delta=((a.policyRatePct-3)*.00012-(m.inflationPct-2)*.00009+t*.0008-m.riskIndex*.000006)*fraction;fx.rateToGcu=clamp(fx.rateToGcu*(1+delta),fx.baseRateToGcu*.25,fx.baseRateToGcu*2.5);}
 for(const city of next.cities)city.localPriceIndex=calculateCityPriceImpact(next,city).localPriceIndex;
 next.worldTick++;next.lastCommittedTick=next.worldTick;next.worldTime=new Date(Date.parse(next.worldTime)+hours*3600000).toISOString();return next;
}
function calculateCityPriceImpact(state,city){
 const fx=state.fxRates.find(x=>x.currencyId===city.currencyId),country=state.countries.find(x=>x.id===city.countryId),trade=state.tradeAccounts.find(x=>x.countryId===city.countryId);
 const energy=state.markets.find(x=>x.id==="market_energy"),freight=state.markets.find(x=>x.id==="market_freight"),raw=state.markets.find(x=>x.id==="market_raw_materials");
 const energyDelta=energy?(energy.currentPriceGcu/energy.basePriceGcu)-1:0,freightDelta=freight?(freight.currentPriceGcu/freight.basePriceGcu)-1:0,rawDelta=raw?(raw.currentPriceGcu/raw.basePriceGcu)-1:0;
 const depreciation=fx?(fx.baseRateToGcu/fx.rateToGcu)-1:0,tariffExposure=country?(trade?.lastTariffRevenueGcuBillion??0)/country.gdpGcuBillion*1000:0;
 const drivers=[
  {sourceId:"market_energy",sourceType:"global_market",label:"能源价格",baseline:energy?.basePriceGcu??null,current:energy?.currentPriceGcu??null,deltaPct:energyDelta,exposure:city.energyIntensity,coefficient:.22,impactPctPoints:energyDelta*city.energyIntensity*.22*100},
  {sourceId:"market_freight",sourceType:"global_market",label:"国际物流",baseline:freight?.basePriceGcu??null,current:freight?.currentPriceGcu??null,deltaPct:freightDelta,exposure:city.importShare,coefficient:.18,impactPctPoints:freightDelta*city.importShare*.18*100},
  {sourceId:"market_raw_materials",sourceType:"global_market",label:"工业原料",baseline:raw?.basePriceGcu??null,current:raw?.currentPriceGcu??null,deltaPct:rawDelta,exposure:city.importShare,coefficient:.16,impactPctPoints:rawDelta*city.importShare*.16*100},
  {sourceId:"fx:"+city.currencyId,sourceType:"foreign_exchange",label:"本币汇率",baseline:fx?.baseRateToGcu??null,current:fx?.rateToGcu??null,deltaPct:depreciation,exposure:city.importShare,coefficient:.24,impactPctPoints:depreciation*city.importShare*.24*100},
  {sourceId:"trade_tariffs:"+city.countryId,sourceType:"trade_policy",label:"进口关税",baseline:0,current:trade?.lastTariffRevenueGcuBillion??0,deltaPct:tariffExposure,exposure:1,coefficient:.002,impactPctPoints:tariffExposure*.002*100}
 ];
 const totalImpactPctPoints=drivers.reduce((sum,driver)=>sum+driver.impactPctPoints,0),unclampedPriceIndex=100+totalImpactPctPoints;
 return {localPriceIndex:clamp(unclampedPriceIndex,50,300),unclampedPriceIndex,totalImpactPctPoints,drivers};
}
export function calculateCityEconomicImpact(state,cityId){
 const city=state.cities.find(c=>c.id===cityId);if(!city)throw new Error("unknown city "+cityId);
 const fx=state.fxRates.find(x=>x.currencyId===city.currencyId),country=state.countries.find(x=>x.id===city.countryId),trade=state.tradeAccounts.find(x=>x.countryId===city.countryId),authority=state.monetaryAuthorities.find(x=>x.countryId===city.countryId),fiscal=state.fiscalAccounts.find(x=>x.countryId===city.countryId),coalition=state.politicalCoalitions.find(x=>x.id===country.government.rulingCoalitionId),priceImpact=calculateCityPriceImpact(state,city);
 const freight=state.markets.find(x=>x.id==="market_freight");
 const routes=state.tradeFlows.filter(flow=>flow.exporterCountryId===city.countryId||flow.importerCountryId===city.countryId).map(flow=>{
  const market=state.markets.find(x=>x.id===flow.commodityMarketId),isImport=flow.importerCountryId===city.countryId,partnerCountryId=isImport?flow.exporterCountryId:flow.importerCountryId,partnerCountry=state.countries.find(x=>x.id===partnerCountryId),settlementCurrency=state.currencies.find(x=>x.id===flow.settlementCurrencyId);
  const tradeValueGcu=flow.quantityUnits*(market?.currentPriceGcu??0);
  return {flowId:flow.id,direction:isImport?"import":"export",partnerCountryId,partnerCountryName:partnerCountry?.name??partnerCountryId,commodityMarketId:flow.commodityMarketId,commodityName:market?.name??flow.commodityMarketId,quantityUnits:flow.quantityUnits,marketPriceGcu:market?.currentPriceGcu??null,tradeValueGcu,tariffBps:flow.tariffBps,tariffPayerCountryId:flow.importerCountryId,estimatedTariffGcu:isImport?tradeValueGcu*flow.tariffBps/10000:0,freightIndex:flow.freightIndex,estimatedFreightCostGcu:flow.quantityUnits*(freight?.currentPriceGcu??0)*flow.freightIndex,settlementCurrencyId:flow.settlementCurrencyId,settlementCurrencyCode:settlementCurrency?.code??null};
 });
 const components=priceImpact.drivers.slice(0,3).map(driver=>({...driver,sourceName:state.markets.find(x=>x.id===driver.sourceId)?.name??driver.label}));
 return {worldId:state.worldId,worldTick:state.worldTick,cityId:city.id,cityName:city.name,countryId:city.countryId,currencyId:city.currencyId,fxRateToGcu:fx?.rateToGcu??null,localPriceIndex:Number(city.localPriceIndex.toFixed(4)),macro:{growthPct:country.macro.growthPct,inflationPct:country.macro.inflationPct,unemploymentPct:country.macro.unemploymentPct,policyRatePct:authority?.policyRatePct??country.macro.policyRatePct,debtToGdpPct:country.macro.debtToGdpPct},fiscal:{treasuryCashGcuBillion:fiscal?.treasuryCashGcuBillion??null,debtGcuBillion:fiscal?.debtGcuBillion??null},politics:{governmentConfidenceIndex:coalition?.confidenceIndex??country.government.confidenceIndex},trade:{exportsGcuBillion:trade?.lastExportsGcuBillion??0,importsGcuBillion:trade?.lastImportsGcuBillion??0,tariffRevenueGcuBillion:trade?.lastTariffRevenueGcuBillion??0,routes},supplyChain:{importRouteCount:routes.filter(x=>x.direction==="import").length,exportRouteCount:routes.filter(x=>x.direction==="export").length,routes},impactBreakdown:{unclampedPriceIndex:Number(priceImpact.unclampedPriceIndex.toFixed(6)),localPriceIndex:Number(priceImpact.localPriceIndex.toFixed(4)),totalImpactPctPoints:Number(priceImpact.totalImpactPctPoints.toFixed(6)),drivers:priceImpact.drivers.map(x=>({...x,impactPctPoints:Number(x.impactPctPoints.toFixed(6))}))},components,explanation:"城市生活成本指数由能源、国际物流、工业原料、本币汇率和实际贸易关税五类驱动共同计算；贸易路线列出城市所属国家的真实进出口伙伴、商品数量、估算货值、关税和运输成本。"};
}
export function getGlobalMarketSnapshot(state){return state.markets.map(m=>({marketId:m.id,type:m.type,name:m.name,unit:m.unit,basePriceGcu:m.basePriceGcu,currentPriceGcu:Number(m.currentPriceGcu.toFixed(4)),supplyUnits:Math.round(m.supplyUnits),demandUnits:Math.round(m.demandUnits),inventoryUnits:Math.round(m.inventoryUnits),worldTick:state.worldTick}));}
