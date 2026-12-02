import {readFileSync} from "node:fs";
import {getWorldSeed} from "./catalog.js";
const worldMap=JSON.parse(readFileSync(new URL("../../../data/world/v1/world-map.json",import.meta.url),"utf8"));
const cityBlockouts=JSON.parse(readFileSync(new URL("../../../data/world/v1/city-blockouts.json",import.meta.url),"utf8"));
const EPS=1e-8;
const isPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const samePoint=(a,b)=>isPoint(a)&&isPoint(b)&&Math.abs(a[0]-b[0])<=EPS&&Math.abs(a[1]-b[1])<=EPS;
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function onSegment(p,a,b){
 return Math.abs(cross(a,b,p))<=EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
}
function segmentsIntersect(a,b,c,d){
 const abC=cross(a,b,c),abD=cross(a,b,d),cdA=cross(c,d,a),cdB=cross(c,d,b);
 if(((abC>EPS&&abD< -EPS)||(abC< -EPS&&abD>EPS))&&((cdA>EPS&&cdB< -EPS)||(cdA< -EPS&&cdB>EPS)))return true;
 return (Math.abs(abC)<=EPS&&onSegment(c,a,b))||(Math.abs(abD)<=EPS&&onSegment(d,a,b))||(Math.abs(cdA)<=EPS&&onSegment(a,c,d))||(Math.abs(cdB)<=EPS&&onSegment(b,c,d));
}
function ringArea(ring){
 let area=0;for(let i=0;i<ring.length-1;i++)area+=ring[i][0]*ring[i+1][1]-ring[i+1][0]*ring[i][1];
 return Math.abs(area/2);
}
function pointInRing(point,ring,includeBoundary=true){
 if(!isPoint(point)||!Array.isArray(ring)||ring.length<4)return false;
 let inside=false;
 for(let i=0,j=ring.length-2;i<ring.length-1;j=i++){
  const a=ring[j],b=ring[i];if(onSegment(point,a,b))return includeBoundary;
  if((a[1]>point[1])!==(b[1]>point[1])){
   const x=(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0];
   if(point[0]<x)inside=!inside;
  }
 }
 return inside;
}
function validRing(ring){
 if(!Array.isArray(ring)||ring.length<4||!ring.every(isPoint)||!samePoint(ring[0],ring[ring.length-1])||ringArea(ring)<=EPS)return false;
 const segmentCount=ring.length-1;
 for(let i=0;i<segmentCount;i++){
  if(samePoint(ring[i],ring[i+1]))return false;
  for(let j=i+1;j<segmentCount;j++){
   if(j===i+1||(i===0&&j===segmentCount-1))continue;
   if(segmentsIntersect(ring[i],ring[i+1],ring[j],ring[j+1]))return false;
  }
 }
 return true;
}
function polygonContains(parent,child){
 if(!Array.isArray(parent)||!Array.isArray(child))return false;
 for(let i=0;i<child.length-1;i++){
  const a=child[i],b=child[i+1],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  if(!pointInRing(a,parent,true)||!pointInRing(mid,parent,true))return false;
  for(let j=0;j<parent.length-1;j++)if(segmentsIntersect(a,b,parent[j],parent[j+1])){
   const childEndpointTouchesBoundary=onSegment(a,parent[j],parent[j+1])||onSegment(b,parent[j],parent[j+1]);
   const collinear=Math.abs(cross(a,b,parent[j]))<=EPS&&Math.abs(cross(a,b,parent[j+1]))<=EPS;
   if(!childEndpointTouchesBoundary&&!collinear)return false;
  }
 }
 return true;
}
function interiorPoint(ring){
 const points=ring.slice(0,-1),candidate=[points.reduce((n,p)=>n+p[0],0)/points.length,points.reduce((n,p)=>n+p[1],0)/points.length];
 if(pointInRing(candidate,ring,false))return candidate;
 const a=ring[0],b=ring[1],c=ring[2],fallback=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];
 return pointInRing(fallback,ring,false)?fallback:null;
}
function polygonsOverlap(a,b){
 for(const p of a.slice(0,-1))if(pointInRing(p,b,false))return true;
 for(const p of b.slice(0,-1))if(pointInRing(p,a,false))return true;
 const ca=interiorPoint(a),cb=interiorPoint(b);
 if((ca&&pointInRing(ca,b,false))||(cb&&pointInRing(cb,a,false)))return true;
 for(let i=0;i<a.length-1;i++)for(let j=0;j<b.length-1;j++)if(
  ((cross(a[i],a[i+1],b[j])>EPS&&cross(a[i],a[i+1],b[j+1])< -EPS)||(cross(a[i],a[i+1],b[j])< -EPS&&cross(a[i],a[i+1],b[j+1])>EPS))&&
  ((cross(b[j],b[j+1],a[i])>EPS&&cross(b[j],b[j+1],a[i+1])< -EPS)||(cross(b[j],b[j+1],a[i])< -EPS&&cross(b[j],b[j+1],a[i+1])>EPS))
 )return true;
 return false;
}
function featureRing(feature){
 return feature?.geometry?.type==="Polygon"&&Array.isArray(feature.geometry.coordinates)&&feature.geometry.coordinates.length===1
  ?feature.geometry.coordinates[0]:null;
}
function validatePolygonFeature(feature,errors){
 const ring=featureRing(feature);
 if(!validRing(ring)){errors.push("invalid or self-intersecting polygon geometry "+feature?.featureId);return null;}
 if(!Array.isArray(feature.polygon)||feature.polygon.length!==ring.length||feature.polygon.some((p,i)=>!samePoint(p,ring[i])))errors.push("polygon alias differs from authoritative geometry "+feature.featureId);
 return ring;
}
function validateDistrictRing(ring,bounds,label,errors){
 if(!validRing(ring)){errors.push("invalid district polygon "+label);return null;}
 if(ring.some(p=>p[0]<-EPS||p[0]>bounds.width+EPS||p[1]<-EPS||p[1]>bounds.height+EPS))errors.push("district polygon outside city bounds "+label);
 return ring;
}
export function getWorldMap(){return structuredClone(worldMap);}
export function getAllCityBlockouts(){return structuredClone(cityBlockouts.blockouts);}
export function getCityBlockout(cityId){const value=cityBlockouts.blockouts.find(x=>x.cityId===cityId);if(!value)throw new Error("city blockout not found: "+cityId);return structuredClone(value);}
export function validateMapData({map=worldMap,blockouts=cityBlockouts.blockouts,seed=getWorldSeed()}={}){
 const errors=[],features=Array.isArray(map?.features)?map.features:[],blocks=Array.isArray(blockouts)?blockouts:[],featureById=new Map(),rings=new Map();
 const countries=seed.countries??[],continents=seed.continents??[],regions=seed.regions??[],cities=seed.cities??[];
 const countryFeatures=features.filter(x=>x.featureType==="country"),regionFeatures=features.filter(x=>x.featureType==="region"),cityFeatures=features.filter(x=>x.featureType==="city"),continentFeatures=features.filter(x=>x.featureType==="continent");
 if(map?.coordinateSystem!=="SANTA_ATLAS_GRID_V1"||map?.coordinateReferenceSystem!=="SANTA_ATLAS_GRID_V1")errors.push("unexpected atlas coordinate reference system");
 for(const feature of features){
  if(!feature?.featureId||featureById.has(feature.featureId))errors.push("missing or duplicate map feature id "+(feature?.featureId??""));
  else featureById.set(feature.featureId,feature);
  if(["continent","country","region"].includes(feature?.featureType))rings.set(feature.featureId,validatePolygonFeature(feature,errors));
  else if(feature?.featureType==="city"){
   const point=feature.geometry?.type==="Point"?feature.geometry.coordinates:null;
   if(!isPoint(point)||!samePoint(feature.point,point))errors.push("invalid city point geometry or point alias "+feature.featureId);
  }else errors.push("unknown map feature type "+feature?.featureType);
 }
 if(continentFeatures.length!==continents.length)errors.push("continent boundary count mismatch");
 if(countryFeatures.length!==countries.length)errors.push("country boundary count mismatch");
 if(regionFeatures.length!==regions.length)errors.push("region boundary count mismatch");
 if(cityFeatures.length!==cities.length)errors.push("city map node count mismatch");
 for(const continent of continents){
  const feature=featureById.get(continent.id),ring=rings.get(continent.id);
  if(!feature||feature.featureType!=="continent"||feature.label!==continent.name||!ring)errors.push("missing or mismatched continent boundary "+continent.id);
 }
 for(const country of countries){
  const feature=countryFeatures.find(x=>x.countryId===country.id),ring=feature&&rings.get(feature.featureId),parent=feature&&featureById.get(feature.parentFeatureId),parentRing=parent&&rings.get(parent.featureId);
  if(!feature||feature.featureId!==country.id||feature.label!==country.name||feature.parentFeatureId!==country.continentId||parent?.featureType!=="continent")errors.push("unknown or mismatched country boundary parent "+country.id);
  else if(ring&&parentRing&&!polygonContains(parentRing,ring))errors.push("country boundary outside continent "+country.id);
 }
 for(const region of regions){
  const feature=regionFeatures.find(x=>x.regionId===region.id),ring=feature&&rings.get(feature.featureId),country=feature&&featureById.get(feature.parentFeatureId),countryRing=country&&rings.get(country.featureId);
  if(!feature||feature.featureId!==region.id||feature.label!==region.name||feature.countryId!==region.countryId||feature.parentFeatureId!==region.countryId||country?.featureType!=="country")errors.push("unknown or mismatched region boundary "+region.id);
  else if(ring&&countryRing&&!polygonContains(countryRing,ring))errors.push("region boundary outside country "+region.id);
 }
 for(const city of cities){
  const feature=cityFeatures.find(x=>x.cityId===city.id),region=feature&&featureById.get(feature.parentFeatureId),point=feature?.geometry?.coordinates;
  if(!feature||feature.featureId!==city.id||feature.label!==city.name||feature.countryId!==city.countryId||feature.regionId!==city.regionId||feature.parentFeatureId!==city.regionId||region?.featureType!=="region")errors.push("unknown or mismatched city map node "+city.id);
  else if(isPoint(point)&&!pointInRing(point,rings.get(region.featureId),true))errors.push("city point outside parent region "+city.id);
 }
 for(const continent of continents){
  const members=countryFeatures.filter(f=>f.parentFeatureId===continent.id);
  for(let i=0;i<members.length;i++)for(let j=i+1;j<members.length;j++){
   const a=rings.get(members[i].featureId),b=rings.get(members[j].featureId);
   if(a&&b&&polygonsOverlap(a,b))errors.push("country boundaries overlap "+members[i].countryId+" / "+members[j].countryId);
  }
 }
 for(const country of countries){
  const parent=countryFeatures.find(f=>f.countryId===country.id),parentRing=parent&&rings.get(parent.featureId),members=regionFeatures.filter(f=>f.countryId===country.id);
  for(let i=0;i<members.length;i++)for(let j=i+1;j<members.length;j++){
   const a=rings.get(members[i].featureId),b=rings.get(members[j].featureId);
   if(a&&b&&polygonsOverlap(a,b))errors.push("region boundaries overlap "+members[i].regionId+" / "+members[j].regionId);
  }
  if(parentRing&&members.length===3&&members.every(f=>rings.get(f.featureId))){
   const area=ringArea(parentRing),sum=members.reduce((n,f)=>n+ringArea(rings.get(f.featureId)),0);
   if(Math.abs(area-sum)>Math.max(EPS,area*1e-7))errors.push("regions do not fully cover country boundary "+country.id);
  }else if(members.length!==3)errors.push("country must have exactly three mapped first-level regions "+country.id);
 }
 const playable=cities.filter(x=>x.playable&&x.birthplaceSelectable),blockoutIds=new Set();
 if(blocks.length!==5)errors.push("exactly five city blockouts are required");
 for(const b of blocks){
  if(!b?.cityId||blockoutIds.has(b.cityId))errors.push("missing or duplicate city blockout id "+(b?.cityId??""));
  blockoutIds.add(b?.cityId);
  const city=cities.find(x=>x.id===b.cityId),bounds=b?.boundsMeters;
  if(!city||!city.playable||!city.birthplaceSelectable)errors.push("blockout references non-playable city "+b?.cityId);
  if(city&&(b.cityName!==city.name||b.countryId!==city.countryId||b.regionId!==city.regionId))errors.push("city blockout country/region/name binding mismatch "+b.cityId);
  if(b.status!=="greybox_seed")errors.push("unexpected blockout release status "+b.cityId);
  if(b.coordinateSystem!=="CITY_LOCAL_METERS_V1"||b.units!=="meters"||!Number.isFinite(bounds?.width)||!Number.isFinite(bounds?.height)||bounds.width<=0||bounds.height<=0)errors.push("invalid city blockout coordinate system or bounds "+b.cityId);
  if(!b.parcels?.length||!b.roads?.length||!b.pois?.length)errors.push("incomplete city blockout "+b.cityId);
  if(!bounds||!Number.isFinite(bounds.width)||!Number.isFinite(bounds.height)||bounds.width<=0||bounds.height<=0)continue;
  const districts=b.districts??[],districtById=new Map(),districtRings=[];
  for(const district of districts){
   if(!district?.districtId||districtById.has(district.districtId))errors.push("missing or duplicate district id "+b.cityId);
   else districtById.set(district.districtId,district);
   const ring=validateDistrictRing(district.polygon,bounds,district.districtId,errors);
   if(ring)districtRings.push({district,ring});
  }
  for(let i=0;i<districtRings.length;i++)for(let j=i+1;j<districtRings.length;j++)if(polygonsOverlap(districtRings[i].ring,districtRings[j].ring))errors.push("city districts overlap "+b.cityId);
  const districtArea=districtRings.reduce((n,x)=>n+ringArea(x.ring),0),cityArea=bounds.width*bounds.height;
  if(!districts.length||Math.abs(districtArea-cityArea)>Math.max(EPS,cityArea*1e-7))errors.push("city districts do not cover the full city bounds "+b.cityId);
  const nodeById=new Map();
  for(const node of b.roadNodes??[]){
   if(!node?.nodeId||nodeById.has(node.nodeId))errors.push("missing or duplicate road node "+b.cityId);
   if(!isPoint(node.position)||node.position[0]<0||node.position[0]>bounds.width||node.position[1]<0||node.position[1]>bounds.height)errors.push("road node outside city bounds "+node?.nodeId);
   else nodeById.set(node.nodeId,node);
  }
  if(b.roadNodes?.length!==36||b.roads?.length!==60)errors.push("city road grid size mismatch "+b.cityId);
  if(b.roadNetwork?.nodeCount!==b.roadNodes?.length||b.roadNetwork?.edgeCount!==b.roads?.length||b.roadNetwork?.coordinateSystem!=="CITY_LOCAL_METERS_V1")errors.push("road network metadata mismatch "+b.cityId);
  const adjacency=new Map([...nodeById.keys()].map(id=>[id,new Set()]));
  for(const road of b.roads??[]){
   const from=nodeById.get(road.fromNodeId),to=nodeById.get(road.toNodeId),start=road.start,end=road.end;
   if(!from||!to||road.fromNodeId===road.toNodeId){errors.push("broken road graph edge "+road.roadId);continue;}
   if(!isPoint(start)||!isPoint(end)||!samePoint(start,from.position)||!samePoint(end,to.position))errors.push("road endpoint differs from graph node "+road.roadId);
   if(!Number.isFinite(road.lengthMeters)||road.lengthMeters<=0||!Number.isFinite(road.widthMeters)||road.widthMeters<=0||!Number.isInteger(road.lanes)||road.lanes<1||!Number.isFinite(road.speedLimitKph)||road.speedLimitKph<=0)errors.push("invalid road dimensions or traffic rules "+road.roadId);
   if(isPoint(start)&&isPoint(end)&&Number.isFinite(road.lengthMeters)&&Math.abs(Math.hypot(end[0]-start[0],end[1]-start[1])-road.lengthMeters)>Math.max(0.05,road.lengthMeters*0.001))errors.push("road length differs from endpoint geometry "+road.roadId);
   adjacency.get(road.fromNodeId).add(road.toNodeId);adjacency.get(road.toNodeId).add(road.fromNodeId);
  }
  if(adjacency.size){
   const visited=new Set(),queue=[adjacency.keys().next().value];
   while(queue.length){const id=queue.shift();if(visited.has(id))continue;visited.add(id);for(const next of adjacency.get(id)??[])if(!visited.has(next))queue.push(next);}
   if(visited.size!==adjacency.size||b.roadNetwork?.connected!==true)errors.push("road graph is not fully connected "+b.cityId);
  }
  for(const parcel of b.parcels??[]){
   if(!Array.isArray(parcel.center)||parcel.center.length!==2||parcel.center.some(x=>!Number.isFinite(x))||!Array.isArray(parcel.footprintMeters)||parcel.footprintMeters.length!==2||parcel.footprintMeters.some(x=>!Number.isFinite(x)||x<=0)||!Number.isInteger(parcel.floors)||parcel.floors<1){errors.push("invalid city parcel "+parcel.parcelId);continue;}
   const [x,z]=parcel.center,[width,depth]=parcel.footprintMeters,district=districtById.get(parcel.districtId),districtRing=district&&districtRings.find(item=>item.district.districtId===parcel.districtId)?.ring;
   const corners=[[x-width/2,z-depth/2],[x+width/2,z-depth/2],[x+width/2,z+depth/2],[x-width/2,z+depth/2]];
   if(corners.some(p=>p[0]<0||p[0]>bounds.width||p[1]<0||p[1]>bounds.height))errors.push("parcel outside city bounds "+parcel.parcelId);
   if(!district||!districtRing||parcel.landUse!==district.landUse||corners.some(p=>!pointInRing(p,districtRing,true)))errors.push("parcel outside or inconsistent with its district "+parcel.parcelId);
  }
  for(const poi of b.pois??[])if(!isPoint(poi.position)||poi.position[0]<0||poi.position[0]>bounds.width||poi.position[1]<0||poi.position[1]>bounds.height)errors.push("invalid city POI "+poi.poiId);
 }
 for(const city of playable)if(!blockoutIds.has(city.id))errors.push("missing playable city blockout "+city.id);
 return {valid:errors.length===0,errors,counts:{continents:continentFeatures.length,countries:countryFeatures.length,regions:regionFeatures.length,cityNodes:cityFeatures.length,playableCityBlockouts:blocks.length,parcels:blocks.reduce((n,x)=>n+(x.parcels?.length??0),0),roadNodes:blocks.reduce((n,x)=>n+(x.roadNodes?.length??0),0),roadSegments:blocks.reduce((n,x)=>n+(x.roads?.length??0),0)}};
}
export function validateMapAssets(){return validateMapData({map:worldMap,blockouts:cityBlockouts.blockouts,seed:getWorldSeed()});}
