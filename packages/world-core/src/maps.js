import {readFileSync} from "node:fs";
import {getWorldSeed} from "./catalog.js";
const worldMap=JSON.parse(readFileSync(new URL("../../../data/world/v1/world-map.json",import.meta.url),"utf8"));
const cityBlockouts=JSON.parse(readFileSync(new URL("../../../data/world/v1/city-blockouts.json",import.meta.url),"utf8"));
export function getWorldMap(){return structuredClone(worldMap);}
export function getAllCityBlockouts(){return structuredClone(cityBlockouts.blockouts);}
export function getCityBlockout(cityId){
 const blockout=cityBlockouts.blockouts.find(x=>x.cityId===cityId);
 if(!blockout)throw new Error("city blockout not found: "+cityId);
 return structuredClone(blockout);
}
export function validateMapAssets(){
 const errors=[],seed=getWorldSeed(),countryIds=new Set(seed.countries.map(x=>x.id)),regionIds=new Set(seed.regions.map(x=>x.id)),cityIds=new Set(seed.cities.map(x=>x.id));
 const countryFeatures=worldMap.features.filter(x=>x.featureType==="country"),regionFeatures=worldMap.features.filter(x=>x.featureType==="region"),cityFeatures=worldMap.features.filter(x=>x.featureType==="city");
 if(worldMap.coordinateSystem!=="SANTA_ATLAS_GRID_V1")errors.push("unexpected atlas coordinate system");
 if(countryFeatures.length!==seed.countries.length)errors.push("country boundary count mismatch");
 if(regionFeatures.length!==seed.regions.length)errors.push("region boundary count mismatch");
 if(cityFeatures.length!==seed.cities.length)errors.push("city map node count mismatch");
 for(const f of countryFeatures)if(!countryIds.has(f.countryId))errors.push("unknown country boundary "+f.featureId);
 for(const f of regionFeatures)if(!regionIds.has(f.regionId)||!countryIds.has(f.countryId))errors.push("unknown region boundary "+f.featureId);
 for(const f of cityFeatures)if(!cityIds.has(f.cityId)||!regionIds.has(f.regionId))errors.push("unknown city map node "+f.featureId);
 const playable=seed.cities.filter(x=>x.playable),blockoutIds=new Set(cityBlockouts.blockouts.map(x=>x.cityId));
 if(cityBlockouts.blockouts.length!==5)errors.push("exactly five city blockouts are required");
 for(const city of playable)if(!blockoutIds.has(city.id))errors.push("missing playable city blockout "+city.id);
 for(const blockout of cityBlockouts.blockouts){
  if(!playable.some(x=>x.id===blockout.cityId))errors.push("blockout references non-playable city "+blockout.cityId);
  if(blockout.status!=="greybox_seed")errors.push("unexpected blockout release status "+blockout.cityId);
  if(blockout.parcels.length===0||blockout.roads.length===0||blockout.pois.length===0)errors.push("incomplete city blockout "+blockout.cityId);
 }
 return {valid:errors.length===0,errors,counts:{continents:worldMap.features.filter(x=>x.featureType==="continent").length,countries:countryFeatures.length,regions:regionFeatures.length,cityNodes:cityFeatures.length,playableCityBlockouts:cityBlockouts.blockouts.length,parcels:cityBlockouts.blockouts.reduce((n,x)=>n+x.parcels.length,0)}};
}
