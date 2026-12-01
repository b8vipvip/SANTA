const TYPES=Object.freeze({
 market_stall:{id:"market_stall",name:"社区零售摊位",licenseId:"license_micro_trade",licenseFeeGcu:15,capitalGcu:180,initialInventoryGcu:90},
 cafe:{id:"cafe",name:"咖啡与简餐店",licenseId:"license_food_service",licenseFeeGcu:35,capitalGcu:850,initialInventoryGcu:260},
 repair_shop:{id:"repair_shop",name:"维修服务店",licenseId:"license_service_business",licenseFeeGcu:25,capitalGcu:520,initialInventoryGcu:110},
 software_studio:{id:"software_studio",name:"软件工作室",licenseId:"license_professional_business",licenseFeeGcu:20,capitalGcu:420,initialInventoryGcu:30},
 logistics_micro:{id:"logistics_micro",name:"小型物流服务商",licenseId:"license_transport",licenseFeeGcu:50,capitalGcu:1200,initialInventoryGcu:180}
});
function localMinor(gcu,currencyId,world){const fx=world.fxRates.find(x=>x.currencyId===currencyId);if(!fx)throw new Error("currency FX not found");return Math.round(gcu/fx.rateToGcu*100);}
export function listBusinessTypes(){return Object.values(TYPES).map(x=>structuredClone(x));}
export function estimateBusinessLaunch(character,cityId,businessTypeId,world){
 const type=TYPES[businessTypeId],city=world.cities.find(x=>x.id===cityId);if(!type||!city)throw new Error("unknown business type or city");
 const multiplier=city.localCostIndex/100,capital=Math.ceil(type.capitalGcu*multiplier),total=capital+type.licenseFeeGcu,required=localMinor(total,city.currencyId,world);
 return {businessTypeId,cityId,currencyId:city.currencyId,licenseFeeGcu:type.licenseFeeGcu,capitalGcu:capital,initialInventoryGcu:Math.ceil(type.initialInventoryGcu*multiplier),totalGcu:total,totalLocalMinor:required,ownerHasEnoughFunds:character.currentCityId===cityId&&character.wallet.currencyId===city.currencyId&&character.wallet.balanceMinor>=required};
}
export function obtainBusinessLicense(character,businessTypeId,world){
 const type=TYPES[businessTypeId];if(!type)throw new Error("unknown business type");
 if(character.businessLicenses.some(x=>x.licenseId===type.licenseId&&x.status==="valid"))throw new Error("business license already held");
 const fee=localMinor(type.licenseFeeGcu,character.wallet.currencyId,world);if(character.wallet.balanceMinor<fee)throw new Error("insufficient funds for business license");
 const updated=structuredClone(character);updated.wallet.balanceMinor-=fee;
 updated.businessLicenses.push({licenseId:type.licenseId,businessTypeId,countryId:character.currentCountryId,issuedAtWorldTick:world.worldTick,status:"valid"});return updated;
}
export function createBusiness(character,cityId,businessTypeId,world,businessId){
 const type=TYPES[businessTypeId],city=world.cities.find(x=>x.id===cityId);if(!type||!city)throw new Error("unknown business type or city");
 if(character.currentCityId!==cityId)throw new Error("business must be registered in current city");
 if(!character.businessLicenses.some(x=>x.licenseId===type.licenseId&&x.status==="valid"&&x.countryId===city.countryId))throw new Error("required business license is missing");
 const capital=Math.ceil(type.capitalGcu*city.localCostIndex/100),cost=localMinor(capital,city.currencyId,world);
 if(character.wallet.currencyId!==city.currencyId||character.wallet.balanceMinor<cost)throw new Error("insufficient local-currency capital");
 const updated=structuredClone(character);updated.wallet.balanceMinor-=cost;
 return {character:updated,business:{businessId:businessId||("business_"+character.characterId+"_"+businessTypeId),ownerCharacterId:character.characterId,businessTypeId,cityId,countryId:city.countryId,currencyId:city.currencyId,paidInCapitalGcuMinor:capital*100,cashBalanceGcuMinor:capital*100,initialInventoryGcuMinor:Math.ceil(type.initialInventoryGcu*city.localCostIndex),status:"active",createdAtWorldTick:world.worldTick,dataVersion:1}};
}
export function settleBusinessDay(business,input){
 for(const field of ["grossRevenueGcuMinor","costOfGoodsGcuMinor","payrollGcuMinor","operatingCostGcuMinor"])if(!Number.isSafeInteger(input[field])||input[field]<0)throw new RangeError("invalid "+field);
 const rate=input.taxRateBps??1200;if(!Number.isInteger(rate)||rate<0||rate>5000)throw new RangeError("invalid tax rate");
 const profit=input.grossRevenueGcuMinor-input.costOfGoodsGcuMinor-input.payrollGcuMinor-input.operatingCostGcuMinor,tax=profit>0?Math.floor(profit*rate/10000):0,net=profit-tax;
 const updated=structuredClone(business);updated.cashBalanceGcuMinor+=net;updated.status=updated.cashBalanceGcuMinor<0?"cash_stressed":"active";
 return {business:updated,settlement:{operatingProfitGcuMinor:profit,taxGcuMinor:tax,netProfitGcuMinor:net,closingCashBalanceGcuMinor:updated.cashBalanceGcuMinor}};
}
