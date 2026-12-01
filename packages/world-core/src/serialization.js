import {createHash} from "node:crypto";

export function canonicalJson(value){
 if(value===null)return "null";
 if(value===undefined)return "null";
 if(typeof value!=="object")return JSON.stringify(value);
 if(Array.isArray(value))return "["+value.map(item=>canonicalJson(item)).join(",")+"]";
 const keys=Object.keys(value).filter(key=>value[key]!==undefined).sort();
 return "{"+keys.map(key=>JSON.stringify(key)+":"+canonicalJson(value[key])).join(",")+"}";
}
export function hashWorldSnapshot(snapshot){
 return createHash("sha256").update(canonicalJson(snapshot)).digest("hex");
}
