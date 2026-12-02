import {randomUUID} from "node:crypto";
export const ADULT_MIN_AGE=18,ADULT_MAX_AGE=75;
export const DEFAULT_CHARACTER_APPEARANCE=Object.freeze({
 gender:"male",skinTone:"medium",faceShape:"oval",eyeShape:"almond",eyeColor:"brown",
 hairStyle:"short",hairColor:"black",browShape:"natural",mouthShape:"neutral",
 topStyle:"shirt",topColor:"blue",bottomStyle:"trousers",bottomColor:"charcoal",accessory:"none"
});
const APPEARANCE_OPTIONS=Object.freeze({
 gender:["male","female"],skinTone:["light","fair","medium","tan","dark"],faceShape:["oval","round","square","heart"],
 eyeShape:["almond","round","narrow"],eyeColor:["brown","blue","green","gray","hazel"],
 hairStyle:["short","long","ponytail","bun","shaved","wavy"],hairColor:["black","dark_brown","brown","auburn","blonde","gray"],
 browShape:["natural","straight","arched"],mouthShape:["neutral","smile","wide"],
 topStyle:["shirt","tunic","jacket","blouse"],topColor:["blue","red","green","black","white","brown","yellow"],
 bottomStyle:["trousers","skirt","shorts"],bottomColor:["charcoal","black","navy","brown","gray","khaki"],
 accessory:["none","glasses","headband"]
});
export function normalizeCharacterAppearance(input={},base=DEFAULT_CHARACTER_APPEARANCE){
 if(input===null)input={};
 if(typeof input!=="object"||Array.isArray(input))throw new TypeError("character appearance must be an object");
 for(const key of Object.keys(input))if(!Object.prototype.hasOwnProperty.call(APPEARANCE_OPTIONS,key))throw new Error("unknown character appearance field "+key);
 const result={};
 for(const [field,allowed] of Object.entries(APPEARANCE_OPTIONS)){
  const value=input[field]??base[field]??DEFAULT_CHARACTER_APPEARANCE[field];
  if(!allowed.includes(value))throw new Error("invalid character appearance "+field);
  result[field]=value;
 }
 return result;
}
export function updateCharacterAppearance(character,input={}){
 if(!character||typeof character!=="object"||typeof character.characterId!=="string")throw new TypeError("valid character is required");
 if(!input||typeof input!=="object"||Array.isArray(input))throw new TypeError("appearance update must be an object");
 const currentVersion=Number.isInteger(character.appearanceVersion)&&character.appearanceVersion>0?character.appearanceVersion:1;
 if(input.expectedVersion!==undefined){
  if(!Number.isInteger(input.expectedVersion)||input.expectedVersion<1)throw new RangeError("expected appearance version must be a positive integer");
  if(input.expectedVersion!==currentVersion)throw Object.assign(new Error("appearance version conflict"),{statusCode:409});
 }
 const appearance=normalizeCharacterAppearance(input.appearance??{},character.appearance??DEFAULT_CHARACTER_APPEARANCE);
 return {...character,appearance,appearanceVersion:currentVersion+1};
}
export const BACKGROUNDS=Object.freeze({
 secondary_graduate:{educationLevel:"secondary",skills:{customer_service:8,language:8,computer_literacy:5}},
 vocational_graduate:{educationLevel:"vocational",skills:{customer_service:8,logistics:12,computer_literacy:10,technical_basics:12}},
 university_graduate:{educationLevel:"bachelor",skills:{computer_literacy:18,communication:12,analytical_thinking:15,language:12}},
 self_taught:{educationLevel:"secondary",skills:{computer_literacy:12,communication:10,problem_solving:12}}
});
export function createCharacter(input,world){
 const city=world.cities.find(c=>c.id===input.birthplaceCityId&&c.birthplaceSelectable);if(!city)throw new Error("birthplace is not available");
 const age=input.age??ADULT_MIN_AGE;if(!Number.isInteger(age)||age<ADULT_MIN_AGE||age>ADULT_MAX_AGE)throw new RangeError("character must start as an adult aged 18 to 75");
 const background=BACKGROUNDS[input.backgroundId||"secondary_graduate"];if(!background)throw new Error("unknown background");
 const country=world.countries.find(c=>c.id===city.countryId),fx=world.fxRates.find(x=>x.currencyId===city.currencyId);if(!country||!fx)throw new Error("birthplace economy is not initialized");
 const starterGcu=world.rules?.starterFundsGcu??300;
 const mode=input.mode==="singleplayer"?"singleplayer":"multiplayer";
 const saveId=mode==="singleplayer"?input.saveId:null;
 if(mode==="singleplayer"&&(typeof saveId!=="string"||!/^[A-Za-z0-9_-]{8,64}$/.test(saveId)))throw new Error("valid singleplayer saveId is required");
 const worldId=mode==="singleplayer"?"singleplayer_"+saveId:(input.worldId||world.worldId||"santa-world-v1");
 return {characterId:input.characterId||("character_"+randomUUID()),mode,saveId,worldId,displayName:input.displayName||"新居民",ageAtCreation:age,birthplaceCityId:city.id,birthplaceCountryId:country.id,citizenshipCountryId:country.id,currentCityId:city.id,currentCountryId:country.id,workAuthorizationCountryIds:[country.id],nativeLanguageIds:[...city.languages],educationLevel:background.educationLevel,educationRecords:[],skills:Object.fromEntries(Object.entries(background.skills).map(([id,level])=>[id,{level,xp:0}])),certificates:[],businessLicenses:[],courseEnrollments:[],wallet:{currencyId:city.currencyId,balanceMinor:Math.round(starterGcu/fx.rateToGcu*100)},appearance:normalizeCharacterAppearance(input.appearance??{}),appearanceVersion:1,createdAtWorldTick:mode==="singleplayer"?0:world.worldTick,dataVersion:1};
}
