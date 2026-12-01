import {readFileSync} from "node:fs";
const seed=JSON.parse(readFileSync(new URL("../../../data/world/v1/seed.json",import.meta.url),"utf8"));
export function getWorldSeed(){return structuredClone(seed);}
export function validateWorldSeed(input=seed){
 const errors=[],countryIds=new Set(input.countries.map(x=>x.id)),currencyIds=new Set(input.currencies.map(x=>x.id)),regionIds=new Set(input.regions.map(x=>x.id)),cityIds=new Set(input.cities.map(x=>x.id));
 const playable=input.cities.filter(x=>x.playable),birthplaces=input.cities.filter(x=>x.birthplaceSelectable);
 if(countryIds.size!==input.countries.length)errors.push("duplicate country id");
 if(currencyIds.size!==input.currencies.length)errors.push("duplicate currency id");
 if(regionIds.size!==input.regions.length)errors.push("duplicate region id");
 if(cityIds.size!==input.cities.length)errors.push("duplicate city id");
 for(const c of input.countries){if(!currencyIds.has(c.currencyId))errors.push("missing currency "+c.id);if(!c.regionIds.every(id=>regionIds.has(id)))errors.push("missing region "+c.id);}
 for(const c of input.currencies)if(c.code.length!==3||c.fxToGcu<=0)errors.push("invalid currency "+c.id);
 for(const r of input.regions)if(!countryIds.has(r.countryId))errors.push("unknown country "+r.id);
 for(const c of input.cities)if(!countryIds.has(c.countryId)||!regionIds.has(c.regionId)||!currencyIds.has(c.currencyId))errors.push("broken city reference "+c.id);
 for(const t of input.tradeFlows)if(!countryIds.has(t.exporterCountryId)||!countryIds.has(t.importerCountryId)||!input.markets.some(m=>m.id===t.commodityMarketId))errors.push("broken trade flow "+t.id);
 if(input.countries.length<20)errors.push("expected at least 20 countries");
 if(input.regions.length<input.countries.length*3)errors.push("each country needs three regions");
 if(input.currencies.length!==input.countries.length)errors.push("each country must have its own currency");
 if(playable.length!==5||birthplaces.length!==5)errors.push("exactly five playable birthplaces are required");
 return {valid:errors.length===0,errors,counts:{countries:input.countries.length,regions:input.regions.length,cities:input.cities.length,playableCities:playable.length,currencies:input.currencies.length,markets:input.markets.length,tradeFlows:input.tradeFlows.length}};
}
export function getBirthplaceCatalog(input=seed){
 return input.cities.filter(c=>c.birthplaceSelectable).map(city=>{
  const country=input.countries.find(x=>x.id===city.countryId),currency=input.currencies.find(x=>x.id===city.currencyId);
  return {cityId:city.id,cityName:city.name,countryId:country.id,countryName:country.name,continentId:country.continentId,currencyId:currency.id,currencyName:currency.name,languages:city.languages,industries:city.industries,cityArchetype:city.cityArchetype};
 });
}
