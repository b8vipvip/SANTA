import {randomUUID} from "node:crypto";
export const ADULT_MIN_AGE=18,ADULT_MAX_AGE=75;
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
 return {characterId:input.characterId||("character_"+randomUUID()),displayName:input.displayName||"新居民",ageAtCreation:age,birthplaceCityId:city.id,birthplaceCountryId:country.id,citizenshipCountryId:country.id,currentCityId:city.id,currentCountryId:country.id,workAuthorizationCountryIds:[country.id],nativeLanguageIds:[...city.languages],educationLevel:background.educationLevel,educationRecords:[],skills:Object.fromEntries(Object.entries(background.skills).map(([id,level])=>[id,{level,xp:0}])),certificates:[],businessLicenses:[],courseEnrollments:[],wallet:{currencyId:city.currencyId,balanceMinor:Math.round(starterGcu/fx.rateToGcu*100)},createdAtWorldTick:world.worldTick,dataVersion:1};
}
