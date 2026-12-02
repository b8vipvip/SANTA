import {readFileSync} from "node:fs";
const seed=JSON.parse(readFileSync(new URL("../../../data/world/v1/seed.json",import.meta.url),"utf8"));
const finite=v=>typeof v==="number"&&Number.isFinite(v);
function unique(items,label,errors){const ids=items.map(x=>x.id);if(new Set(ids).size!==ids.length)errors.push("duplicate "+label+" id");}
export function getWorldSeed(){return structuredClone(seed);}
export function validateWorldSeed(input=seed){
 const errors=[],countries=input.countries??[],continents=input.continents??[],currencies=input.currencies??[],regions=input.regions??[],cities=input.cities??[],markets=input.markets??[],flows=input.tradeFlows??[];
 const ids={country:new Set(countries.map(x=>x.id)),continent:new Set(continents.map(x=>x.id)),currency:new Set(currencies.map(x=>x.id)),region:new Set(regions.map(x=>x.id)),city:new Set(cities.map(x=>x.id)),market:new Set(markets.map(x=>x.id))};
 for(const [arr,label] of [[continents,"continent"],[countries,"country"],[currencies,"currency"],[regions,"region"],[cities,"city"],[markets,"market"],[flows,"trade flow"],[input.politicalLeaders??[],"political leader"],[input.politicalCoalitions??[],"political coalition"],[input.politicalParties??[],"political party"],[input.monetaryAuthorities??[],"monetary authority"],[input.fiscalAccounts??[],"fiscal account"],[input.electionSchedules??[],"election schedule"]])unique(arr,label,errors);
 const leaders=input.politicalLeaders??[],coalitions=input.politicalCoalitions??[],parties=input.politicalParties??[],authorities=input.monetaryAuthorities??[],treasuries=input.fiscalAccounts??[],elections=input.electionSchedules??[];
 const refs={leader:new Set(leaders.map(x=>x.id)),coalition:new Set(coalitions.map(x=>x.id)),party:new Set(parties.map(x=>x.id)),authority:new Set(authorities.map(x=>x.id)),treasury:new Set(treasuries.map(x=>x.id)),election:new Set(elections.map(x=>x.id))};
 if(!input.worldId||!input.worldName||!Number.isFinite(Date.parse(input.initialWorldTime)))errors.push("invalid world identity or initial time");
 for(const c of countries){
  if(!ids.continent.has(c.continentId)||!ids.currency.has(c.currencyId))errors.push("country continent/currency reference mismatch "+c.id);
  const rids=regions.filter(x=>x.countryId===c.id).map(x=>x.id),cids=cities.filter(x=>x.countryId===c.id).map(x=>x.id);
  if(c.regionIds?.length!==3||c.regionIds.some(x=>!rids.includes(x)))errors.push("country region directory mismatch "+c.id);
  if(!Array.isArray(c.cityIds)||c.cityIds.some(x=>!cids.includes(x)))errors.push("country city directory mismatch "+c.id);
  const g=c.government??{};
  if(!g.type||!refs.leader.has(g.headOfStateNpcId)||!refs.coalition.has(g.rulingCoalitionId)||!refs.authority.has(g.monetaryAuthorityId)||!refs.treasury.has(g.treasuryId)||!refs.election.has(g.electionScheduleId))errors.push("incomplete government records "+c.id);
  if(!c.macro||!["growthPct","inflationPct","unemploymentPct","policyRatePct","debtToGdpPct","tradeBalanceGcuBillion","foreignReservesGcuBillion","riskIndex","energyImportShare","importShare"].every(k=>finite(c.macro[k])))errors.push("incomplete macro data "+c.id);
  if(!finite(c.population)||c.population<=0||!finite(c.gdpGcuBillion)||c.gdpGcuBillion<=0)errors.push("invalid country population/GDP "+c.id);
 }
 for(const x of currencies){
  const c=countries.find(y=>y.id===x.countryId);
  if(!c||!refs.authority.has(x.monetaryAuthorityId)||c.currencyId!==x.id||c.government.monetaryAuthorityId!==x.monetaryAuthorityId)errors.push("currency/central-bank binding mismatch "+x.id);
  if(x.code?.length!==3||!finite(x.fxToGcu)||x.fxToGcu<=0||!Number.isInteger(x.minorUnit)||x.minorUnit<=0)errors.push("invalid currency "+x.id);
 }
 for(const x of regions)if(!ids.country.has(x.countryId)||!finite(x.population)||x.population<=0||!finite(x.regionalGdpGcuBillion)||x.regionalGdpGcuBillion<=0)errors.push("invalid region "+x.id);
 for(const x of cities){
  const c=countries.find(y=>y.id===x.countryId),r=regions.find(y=>y.id===x.regionId);
  if(!c||!r||r.countryId!==x.countryId||x.currencyId!==c.currencyId)errors.push("city country/region/currency binding mismatch "+x.id);
  if(!finite(x.population)||x.population<=0||!finite(x.gdpGcuBillion)||x.gdpGcuBillion<=0||!finite(x.localCostIndex)||x.localCostIndex<=0||!finite(x.wageIndex)||x.wageIndex<=0)errors.push("invalid city economic baseline "+x.id);
  if(x.playable!==x.birthplaceSelectable)errors.push("playable/birthplace selector mismatch "+x.id);
 }
 for(const x of markets)if(!finite(x.basePriceGcu)||x.basePriceGcu<=0||!finite(x.supplyUnits)||x.supplyUnits<=0||!finite(x.demandUnits)||x.demandUnits<0||!finite(x.inventoryUnits)||x.inventoryUnits<0||!finite(x.targetInventoryUnits)||x.targetInventoryUnits<=0||!finite(x.volatility)||x.volatility<0)errors.push("invalid market "+x.id);
 for(const x of flows)if(!ids.country.has(x.exporterCountryId)||!ids.country.has(x.importerCountryId)||x.exporterCountryId===x.importerCountryId||!ids.market.has(x.commodityMarketId)||!ids.currency.has(x.settlementCurrencyId)||!finite(x.quantityUnits)||x.quantityUnits<=0||!Number.isInteger(x.tariffBps)||x.tariffBps<0||x.tariffBps>10000||!finite(x.freightIndex)||x.freightIndex<0)errors.push("broken trade flow "+x.id);
 for(const x of leaders)if(!ids.country.has(x.countryId))errors.push("leader country mismatch "+x.id);
 for(const x of parties)if(!ids.country.has(x.countryId)||!finite(x.supportPct)||x.supportPct<0||x.supportPct>100)errors.push("invalid political party "+x.id);
 for(const x of coalitions)if(!ids.country.has(x.countryId)||!x.memberPartyIds?.length||x.memberPartyIds.some(id=>!refs.party.has(id))||!finite(x.confidenceIndex)||x.confidenceIndex<0||x.confidenceIndex>100)errors.push("invalid political coalition "+x.id);
 for(const x of authorities)if(!ids.country.has(x.countryId)||!finite(x.policyRatePct)||!finite(x.inflationTargetPct)||!finite(x.foreignReservesGcuBillion)||x.foreignReservesGcuBillion<0||!["free_float","managed_float","currency_band","fixed_peg"].includes(x.fxRegime))errors.push("invalid monetary authority "+x.id);
 for(const x of treasuries)if(!ids.country.has(x.countryId)||!finite(x.annualRevenueGcuBillion)||x.annualRevenueGcuBillion<0||!finite(x.annualSpendingGcuBillion)||x.annualSpendingGcuBillion<0||!finite(x.debtGcuBillion)||x.debtGcuBillion<0||!finite(x.treasuryCashGcuBillion))errors.push("invalid fiscal account "+x.id);
 for(const x of elections)if(!ids.country.has(x.countryId)||!Number.isFinite(Date.parse(x.nextElectionAt))||!Number.isInteger(x.electionCycleYears)||x.electionCycleYears<3||x.electionCycleYears>7)errors.push("invalid election schedule "+x.id);
 if(countries.length!==24)errors.push("expected 24 fictional countries");
 if(regions.length!==72)errors.push("expected 72 first-level regions");
 if(cities.length!==24)errors.push("expected 24 capital/economic city nodes");
 if(currencies.length!==countries.length)errors.push("each country must have its own currency");
 if(cities.filter(x=>x.playable&&x.birthplaceSelectable).length!==5)errors.push("exactly five playable birthplaces are required");
 if(authorities.length!==countries.length||treasuries.length!==countries.length||elections.length!==countries.length)errors.push("each country needs one monetary authority, treasury and election schedule");
 if(parties.length!==countries.length*3)errors.push("each country needs three political parties");
 return {valid:errors.length===0,errors,counts:{continents:continents.length,countries:countries.length,regions:regions.length,cities:cities.length,playableCities:cities.filter(x=>x.playable).length,currencies:currencies.length,markets:markets.length,tradeFlows:flows.length,monetaryAuthorities:authorities.length,fiscalAccounts:treasuries.length,politicalParties:parties.length,politicalCoalitions:coalitions.length,politicalLeaders:leaders.length,electionSchedules:elections.length}};
}
export function getBirthplaceCatalog(input=seed){
 return input.cities.filter(c=>c.birthplaceSelectable).map(city=>{
  const country=input.countries.find(x=>x.id===city.countryId),currency=input.currencies.find(x=>x.id===city.currencyId),continent=input.continents.find(x=>x.id===country.continentId),region=input.regions.find(x=>x.id===city.regionId);
  return {cityId:city.id,cityName:city.name,countryId:country.id,countryName:country.name,regionId:region.id,regionName:region.name,continentId:country.continentId,continentName:continent.name,currencyId:currency.id,currencyName:currency.name,currencyCode:currency.code,languages:city.languages,industries:city.industries,cityArchetype:city.cityArchetype,localCostIndex:city.localCostIndex,wageIndex:city.wageIndex};
 });
}
