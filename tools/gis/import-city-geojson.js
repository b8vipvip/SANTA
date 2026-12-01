import {readFileSync,writeFileSync,renameSync,mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {getWorldSeed} from "../../packages/world-core/src/catalog.js";

const A=6378137,F=1/298.257223563,K0=0.9996,E2=F*(2-F),EP2=E2/(1-E2);
const finite=Number.isFinite;
function requireValue(condition,message){if(!condition)throw new Error(message);}
function utmZone(longitude){return Math.floor((longitude+180)/6)+1;}
export function validateSourceManifest(manifest){
 requireValue(manifest&&typeof manifest==="object","source manifest is required");
 const city=getWorldSeed().cities.find(x=>x.id===manifest.cityId&&x.playable);
 requireValue(city,"cityId must reference one of the five playable cities");
 requireValue(manifest.coordinateSystem==="EPSG:4326","only WGS84 EPSG:4326 input is supported");
 const origin=manifest.origin;
 requireValue(origin&&finite(origin.longitude)&&finite(origin.latitude),"origin longitude and latitude are required");
 requireValue(origin.longitude>=-180&&origin.longitude<=180&&origin.latitude>=-80&&origin.latitude<=84,"origin is outside UTM-supported WGS84 bounds");
 const source=manifest.source;
 requireValue(source&&typeof source.name==="string"&&source.name.trim(),"source name is required");
 requireValue(typeof source.url==="string"&&new URL(source.url).protocol==="https:","source URL must use HTTPS");
 requireValue(typeof source.licenseId==="string"&&source.licenseId.trim(),"source licenseId is required");
 requireValue(source.commercialUseAllowed===true,"source license does not explicitly allow commercial use");
 requireValue(typeof source.attribution==="string"&&source.attribution.trim(),"source attribution is required");
 requireValue(typeof source.shareAlikeRequired==="boolean","shareAlikeRequired must be explicitly declared");
 return {city,zone:utmZone(origin.longitude)};
}
export function wgs84ToUtm(longitude,latitude,zone=utmZone(longitude)){
 requireValue(finite(longitude)&&finite(latitude)&&longitude>=-180&&longitude<=180&&latitude>=-80&&latitude<=84,"invalid WGS84 coordinate");
 const lat=latitude*Math.PI/180,lon=longitude*Math.PI/180,centralMeridian=((zone-1)*6-180+3)*Math.PI/180;
 const sin=Math.sin(lat),cos=Math.cos(lat),tan=Math.tan(lat),n=A/Math.sqrt(1-E2*sin*sin),t=tan*tan,c=EP2*cos*cos,a=cos*(lon-centralMeridian);
 const e4=E2*E2,e6=e4*E2;
 const meridian=A*((1-E2/4-3*e4/64-5*e6/256)*lat-(3*E2/8+3*e4/32+45*e6/1024)*Math.sin(2*lat)+(15*e4/256+45*e6/1024)*Math.sin(4*lat)-(35*e6/3072)*Math.sin(6*lat));
 const easting=K0*n*(a+(1-t+c)*Math.pow(a,3)/6+(5-18*t+t*t+72*c-58*EP2)*Math.pow(a,5)/120)+500000;
 let northing=K0*(meridian+n*tan*(a*a/2+(5-t+9*c+4*c*c)*Math.pow(a,4)/24+(61-58*t+t*t+600*c-330*EP2)*Math.pow(a,6)/720));
 if(latitude<0)northing+=10000000;
 return [easting,northing];
}
function transformPoint(point,manifest,zone,originProjected){
 requireValue(Array.isArray(point)&&point.length>=2&&finite(point[0])&&finite(point[1]),"invalid coordinate pair");
 const [lon,lat]=point;
 requireValue(Math.abs(lon-manifest.origin.longitude)<=0.5&&Math.abs(lat-manifest.origin.latitude)<=0.5,"feature is outside the supported city import radius");
 const projected=wgs84ToUtm(lon,lat,zone);
 const result=[Number((projected[0]-originProjected[0]).toFixed(3)),Number((projected[1]-originProjected[1]).toFixed(3))];
 if(point.length>2&&finite(point[2]))result.push(point[2]);
 return result;
}
function transformGeometry(geometry,manifest,zone,originProjected){
 requireValue(geometry&&typeof geometry.type==="string","feature geometry is required");
 const point=p=>transformPoint(p,manifest,zone,originProjected);
 const line=points=>{requireValue(Array.isArray(points)&&points.length>=2,"line must contain at least two coordinates");return points.map(point);};
 const ring=points=>{requireValue(Array.isArray(points)&&points.length>=4,"polygon ring must contain at least four coordinates");const result=points.map(point);requireValue(JSON.stringify(result[0])===JSON.stringify(result[result.length-1]),"polygon ring must be closed");return result;};
 switch(geometry.type){
  case "Point":return {type:"Point",coordinates:point(geometry.coordinates)};
  case "MultiPoint":requireValue(Array.isArray(geometry.coordinates),"invalid multipoint");return {type:"MultiPoint",coordinates:geometry.coordinates.map(point)};
  case "LineString":return {type:"LineString",coordinates:line(geometry.coordinates)};
  case "MultiLineString":requireValue(Array.isArray(geometry.coordinates)&&geometry.coordinates.length>0,"invalid multilinestring");return {type:"MultiLineString",coordinates:geometry.coordinates.map(line)};
  case "Polygon":requireValue(Array.isArray(geometry.coordinates)&&geometry.coordinates.length>0,"invalid polygon");return {type:"Polygon",coordinates:geometry.coordinates.map(ring)};
  case "MultiPolygon":requireValue(Array.isArray(geometry.coordinates)&&geometry.coordinates.length>0,"invalid multipolygon");return {type:"MultiPolygon",coordinates:geometry.coordinates.map(poly=>poly.map(ring))};
  case "GeometryCollection":requireValue(Array.isArray(geometry.geometries),"invalid geometry collection");return {type:"GeometryCollection",geometries:geometry.geometries.map(g=>transformGeometry(g,manifest,zone,originProjected))};
  default:throw new Error("unsupported GeoJSON geometry type: "+geometry.type);
 }
}
function inferLayer(properties={}){
 return properties.layer||properties.highway&&"road"||properties.building&&"building"||properties.landuse&&"landuse"||properties.amenity&&"poi"||properties.waterway&&"waterway"||properties.natural&&"natural"||"unclassified";
}
export function convertGeoJson(input,manifest){
 const {city,zone}=validateSourceManifest(manifest);
 requireValue(input?.type==="FeatureCollection"&&Array.isArray(input.features),"input must be a GeoJSON FeatureCollection");
 requireValue(input.features.length>0,"input FeatureCollection contains no features");
 const originProjected=wgs84ToUtm(manifest.origin.longitude,manifest.origin.latitude,zone),seen=new Set();
 const features=input.features.map((feature,index)=>{
  requireValue(feature?.type==="Feature","invalid GeoJSON feature at index "+index);
  const featureId=String(feature.id??feature.properties?.id??(city.id+"_feature_"+index));
  requireValue(!seen.has(featureId),"duplicate feature id "+featureId);seen.add(featureId);
  const properties=feature.properties&&typeof feature.properties==="object"?structuredClone(feature.properties):{};
  return {type:"Feature",id:featureId,properties:{...properties,sourceLayer:inferLayer(properties),sourceFeatureId:feature.id??null},geometry:transformGeometry(feature.geometry,manifest,zone,originProjected)};
 });
 return {
  type:"FeatureCollection",schemaVersion:1,worldId:getWorldSeed().worldId,cityId:city.id,
  coordinateSystem:"CITY_LOCAL_METERS_V1",
  projection:{name:"UTM",zone,hemisphere:manifest.origin.latitude>=0?"north":"south",units:"meters",datum:"WGS84"},
  originWgs84:{longitude:manifest.origin.longitude,latitude:manifest.origin.latitude},
  originProjectedMeters:{easting:Number(originProjected[0].toFixed(3)),northing:Number(originProjected[1].toFixed(3))},
  source:{...structuredClone(manifest.source),inputCoordinateSystem:manifest.coordinateSystem},
  features
 };
}
function parseArgs(argv){
 const args={};for(let i=0;i<argv.length;i++){const key=argv[i];if(!key.startsWith("--"))throw new Error("unexpected argument "+key);const name=key.slice(2);const value=argv[++i];if(!value||value.startsWith("--"))throw new Error("missing value for "+key);args[name]=value;}
 requireValue(args.input&&args.manifest&&args.output,"usage: node tools/gis/import-city-geojson.js --input source.geojson --manifest source-manifest.json --output city-local.geojson");
 return args;
}
function atomicWrite(path,content){
 mkdirSync(dirname(path),{recursive:true});const temp=path+".tmp";writeFileSync(temp,content,"utf8");renameSync(temp,path);
}
export function runImport(args){
 const input=JSON.parse(readFileSync(args.input,"utf8")),manifest=JSON.parse(readFileSync(args.manifest,"utf8")),converted=convertGeoJson(input,manifest);
 const output=resolve(args.output),provenance={cityId:converted.cityId,coordinateSystem:converted.coordinateSystem,projection:converted.projection,originWgs84:converted.originWgs84,source:converted.source,featureCount:converted.features.length};
 atomicWrite(output,JSON.stringify(converted,null,2)+"\n");
 atomicWrite(output+".provenance.json",JSON.stringify(provenance,null,2)+"\n");
 return {output,featureCount:converted.features.length,cityId:converted.cityId,licenseId:converted.source.licenseId};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{console.log(JSON.stringify(runImport(parseArgs(process.argv.slice(2))),null,2));}
 catch(error){console.error("[GIS import rejected] "+(error instanceof Error?error.message:String(error)));process.exitCode=1;}
}
