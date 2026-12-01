import {readFileSync} from "node:fs";
import {getWorldSeed} from "./catalog.js";
const worldMap=JSON.parse(readFileSync(new URL("../../../data/world/v1/world-map.json",import.meta.url),"utf8"));
const cityBlockouts=JSON.parse(readFileSync(new URL("../../../data/world/v1/city-blockouts.json",import.meta.url),"utf8"));
export function getWorldMap(){return structuredClone(worldMap);}
export function getAllCityBlockouts(){return structuredClone(cityBlockouts.blockouts);}
export function getCityBlockout(cityId){const value=cityBlockouts.blockouts.find(x=>x.cityId===cityId);if(!value)throw new Error("city blockout not found: "+cityId);return structuredClone(value);}
export function validateMapAssets(){
 const errors=[],seed=getWorldSeed(),countryIds=new Set(seed.countries.map(x=>x.id)),regionIds=new Set(seed.regions.map(x=>x.id)),cityIds=new Set(seed.cities.map(x=>x.id));
 const countryFeatures=worldMap.features.filter(x=>x.featureType==="country"),regionFeatures=worldMap.features.filter(x=>x.featureType==="region"),cityFeatures=worldMap.features.filter(x=>x.featureType==="city");
 if(worldMap.coordinateSystem!=="SANTA_ATLAS_GRID_V1"||worldMap.coordinateReferenceSystem!=="SANTA_ATLAS_GRID_V1")errors.push("unexpected atlas coordinate reference system");
 if(countryFeatures.length!==seed.countries.length)errors.push("country boundary count mismatch");
 if(regionFeatures.length!==seed.regions.length)errors.push("region boundary count mismatch");
 if(cityFeatures.length!==seed.cities.length)errors.push("city map node count mismatch");
 for(const f of worldMap.features){
  if(f.featureType==="city"){
   if(f.geometry?.type!=="Point"||!Array.isArray(f.geometry.coordinates)||f.geometry.coordinates.length!==2||f.geometry.coordinates.some(x=>!Number.isFinite(x)))errors.push("invalid city point geometry "+f.featureId);
  }else{
   const ring=f.geometry?.coordinates?.[0];
   if(f.geometry?.type!=="Polygon"||!Array.isArray(ring)||ring.length<4||JSON.stringify(ring[0])!==JSON.stringify(ring[ring.length-1])||ring.some(p=>!Array.isArray(p)||p.length!==2||p.some(x=>!Number.isFinite(x))))errors.push("invalid polygon geometry "+f.featureId);
  }
 }
 for(const f of countryFeatures)if(!countryIds.has(f.countryId)||!seed.continents.some(x=>x.id===f.parentFeatureId))errors.push("unknown country boundary parent "+f.featureId);
 for(const f of regionFeatures)if(!regionIds.has(f.regionId)||!countryIds.has(f.countryId)||f.parentFeatureId!==f.countryId)errors.push("unknown region boundary "+f.featureId);
 for(const f of cityFeatures)if(!cityIds.has(f.cityId)||!regionIds.has(f.regionId)||f.parentFeatureId!==f.regionId)errors.push("unknown city map node "+f.featureId);
 const playable=seed.cities.filter(x=>x.playable),blockoutIds=new Set(cityBlockouts.blockouts.map(x=>x.cityId));
 if(cityBlockouts.blockouts.length!==5)errors.push("exactly five city blockouts are required");
 for(const city of playable)if(!blockoutIds.has(city.id))errors.push("missing playable city blockout "+city.id);
 for(const b of cityBlockouts.blockouts){
  if(!playable.some(x=>x.id===b.cityId))errors.push("blockout references non-playable city "+b.cityId);
  if(b.status!=="greybox_seed")errors.push("unexpected blockout release status "+b.cityId);
  if(!b.parcels.length||!b.roads.length||!b.pois.length)errors.push("incomplete city blockout "+b.cityId);
  const nodes=new Set(b.roadNodes.map(x=>x.nodeId));
  if(b.roadNodes.length!==36||b.roads.length!==60)errors.push("city road grid size mismatch "+b.cityId);
  for(const road of b.roads)if(!nodes.has(road.fromNodeId)||!nodes.has(road.toNodeId)||road.lengthMeters<=0)errors.push("broken road graph edge "+road.roadId);
  for(const poi of b.pois)if(!Array.isArray(poi.position)||poi.position.length!==2||poi.position.some(x=>!Number.isFinite(x)||x<0||x>2000))errors.push("invalid city POI "+poi.poiId);
 }
 return {valid:errors.length===0,errors,counts:{continents:worldMap.features.filter(x=>x.featureType==="continent").length,countries:countryFeatures.length,regions:regionFeatures.length,cityNodes:cityFeatures.length,playableCityBlockouts:cityBlockouts.blockouts.length,parcels:cityBlockouts.blockouts.reduce((n,x)=>n+x.parcels.length,0),roadNodes:cityBlockouts.blockouts.reduce((n,x)=>n+x.roadNodes.length,0),roadSegments:cityBlockouts.blockouts.reduce((n,x)=>n+x.roads.length,0)}};
}
