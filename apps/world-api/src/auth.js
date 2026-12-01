import {createHash,randomBytes,scrypt as scryptCallback,timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
const scrypt=promisify(scryptCallback);
export function hashSessionToken(token){return createHash("sha256").update(String(token)).digest("hex");}
export function createSessionToken(){return randomBytes(32).toString("base64url");}
export function sessionExpiry(days=30){return new Date(Date.now()+days*24*60*60*1000).toISOString();}
export async function hashPassword(password){
 if(typeof password!=="string"||password.length<12||password.length>128)throw Object.assign(new Error("password must be between 12 and 128 characters"),{statusCode:400});
 const salt=randomBytes(16),derived=await scrypt(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
 return "scrypt$"+salt.toString("base64url")+"$"+Buffer.from(derived).toString("base64url");
}
export async function verifyPassword(password,encoded){
 if(typeof password!=="string"||typeof encoded!=="string")return false;
 const parts=encoded.split("$");if(parts.length!==3||parts[0]!=="scrypt")return false;
 try{
  const salt=Buffer.from(parts[1],"base64url"),expected=Buffer.from(parts[2],"base64url");
  if(salt.length!==16||expected.length!==64)return false;
  const actual=Buffer.from(await scrypt(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024}));
  return timingSafeEqual(actual,expected);
 }catch{return false;}
}
export function validateEmail(email){
 if(typeof email!=="string"||email.length>254)return false;
 const value=email.trim();return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
