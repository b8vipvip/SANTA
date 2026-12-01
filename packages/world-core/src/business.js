const TYPES=Object.freeze({
 market_stall:{id:"market_stall",name:"社区零售摊位",licenseId:"license_micro_trade",licenseFeeGcu:15,capitalGcu:160,initialInventoryGcu:80,initialInventoryUnits:60,dailySalesLimitUnits:30,markupBps:16667},
 cafe:{id:"cafe",name:"咖啡与简餐店",licenseId:"license_food_service",licenseFeeGcu:35,capitalGcu:850,initialInventoryGcu:260,initialInventoryUnits:120,dailySalesLimitUnits:60,markupBps:18500},
 repair_shop:{id:"repair_shop",name:"维修服务店",licenseId:"license_service_business",licenseFeeGcu:25,capitalGcu:520,initialInventoryGcu:110,initialInventoryUnits:20,dailySalesLimitUnits:8,markupBps:22000},
 software_studio:{id:"software_studio",name:"软件工作室",licenseId:"license_professional_business",licenseFeeGcu:20,capitalGcu:420,initialInventoryGcu:30,initialInventoryUnits:10,dailySalesLimitUnits:5,markupBps:30000},
 logistics_micro:{id:"logistics_micro",name:"小型物流服务商",licenseId:"license_transport",licenseFeeGcu:50,capitalGcu:1200,initialInventoryGcu:180,initialInventoryUnits:25,dailySalesLimitUnits:12,markupBps:17500}
});
function localMinor(gcu,currencyId,world){const fx=world.fxRates.find(x=>x.currencyId===currencyId);if(!fx)throw new Error("currency FX not found");return Math.round(gcu/fx.rateToGcu*100);}
export function listBusinessTypes(){return Object.values(TYPES).map(x=>structuredClone(x));}
export function estimateBusinessLaunch(character,cityId,businessTypeId,world){
 const type=TYPES[businessTypeId],city=world.cities.find(x=>x.id===cityId);if(!type||!city)throw new Error("unknown business type or city");
 const multiplier=city.localCostIndex/100,capitalGcu=Math.ceil(type.capitalGcu*multiplier),inventoryGcu=Math.ceil(type.initialInventoryGcu*multiplier),licenseFeeGcu=type.licenseFeeGcu,totalGcu=capitalGcu+inventoryGcu+licenseFeeGcu;
 const licenseAlreadyPaid=character.businessLicenses.some(x=>x.licenseId===type.licenseId&&x.status==="valid"&&x.countryId===city.countryId);
 const remainingGcu=capitalGcu+inventoryGcu,requiredLocalMinor=localMinor(remainingGcu,city.currencyId,world),totalLocalMinor=localMinor(totalGcu,city.currencyId,world),fundsRequiredLocalMinor=licenseAlreadyPaid?requiredLocalMinor:totalLocalMinor;
 return {businessTypeId,cityId,currencyId:city.currencyId,licenseFeeGcu,capitalGcu,initialInventoryGcu:inventoryGcu,initialInventoryUnits:type.initialInventoryUnits,totalGcu,remainingGcu,licenseAlreadyPaid,totalLocalMinor,remainingLocalMinor:requiredLocalMinor,fundsRequiredLocalMinor,ownerHasEnoughFunds:character.currentCityId===cityId&&character.wallet.currencyId===city.currencyId&&character.wallet.balanceMinor>=fundsRequiredLocalMinor};
}
export function obtainBusinessLicense(character,businessTypeId,world){
 const type=TYPES[businessTypeId];if(!type)throw new Error("unknown business type");
 if(character.businessLicenses.some(x=>x.licenseId===type.licenseId&&x.status==="valid"&&x.countryId===character.currentCountryId))throw new Error("business license already held");
 const fee=localMinor(type.licenseFeeGcu,character.wallet.currencyId,world);if(character.wallet.balanceMinor<fee)throw new Error("insufficient funds for business license");
 const updated=structuredClone(character);updated.wallet.balanceMinor-=fee;
 updated.businessLicenses.push({licenseId:type.licenseId,businessTypeId,countryId:character.currentCountryId,issuedAtWorldTick:world.worldTick,status:"valid",feePaidMinor:fee,currencyId:character.wallet.currencyId});return updated;
}
export function createBusiness(character,cityId,businessTypeId,world,businessId){
 const type=TYPES[businessTypeId],city=world.cities.find(x=>x.id===cityId);if(!type||!city)throw new Error("unknown business type or city");
 if(character.currentCityId!==cityId)throw new Error("business must be registered in current city");
 if(!character.businessLicenses.some(x=>x.licenseId===type.licenseId&&x.status==="valid"&&x.countryId===city.countryId))throw new Error("required business license is missing");
 const multiplier=city.localCostIndex/100,capitalGcu=Math.ceil(type.capitalGcu*multiplier),inventoryGcu=Math.ceil(type.initialInventoryGcu*multiplier),startupGcu=capitalGcu+inventoryGcu;
 const startupLocalMinor=localMinor(startupGcu,city.currencyId,world);
 if(character.wallet.currencyId!==city.currencyId||character.wallet.balanceMinor<startupLocalMinor)throw new Error("insufficient local-currency capital and inventory funds");
 const updated=structuredClone(character);updated.wallet.balanceMinor-=startupLocalMinor;
 const unitCostGcuMinor=Math.ceil(inventoryGcu*100/type.initialInventoryUnits),unitPriceGcuMinor=Math.ceil(unitCostGcuMinor*type.markupBps/10000);
 return {character:updated,business:{businessId:businessId||("business_"+character.characterId+"_"+businessTypeId),ownerCharacterId:character.characterId,businessTypeId,cityId,countryId:city.countryId,currencyId:city.currencyId,paidInCapitalGcuMinor:capitalGcu*100,cashBalanceGcuMinor:capitalGcu*100,inventoryUnits:type.initialInventoryUnits,inventoryValueGcuMinor:inventoryGcu*100,unitCostGcuMinor,unitPriceGcuMinor,dailySalesLimitUnits:type.dailySalesLimitUnits,soldUnitsAtWorldTick:0,salesWorldTick:world.worldTick,status:"active",createdAtWorldTick:world.worldTick,ledgerEntries:[{entryId:"business_"+(businessId||character.characterId)+"_startup",type:"startup_capital_and_inventory",capitalGcuMinor:capitalGcu*100,inventoryGcuMinor:inventoryGcu*100,worldTick:world.worldTick}],dataVersion:2}};
}
export function sellBusinessGoods(business,units,world){
 if(business.status!=="active")throw new Error("business is not active");
 if(!Number.isInteger(units)||units<1||units>1000)throw new RangeError("sale units must be between 1 and 1000");
 const updated=structuredClone(business);
 if(updated.salesWorldTick!==world.worldTick){updated.salesWorldTick=world.worldTick;updated.soldUnitsAtWorldTick=0;}
 const capacity=Math.max(0,updated.dailySalesLimitUnits-updated.soldUnitsAtWorldTick),sold=Math.min(units,updated.inventoryUnits,capacity);
 if(sold<=0)throw new Error("no inventory or daily sales capacity remains");
 const revenue=sold*updated.unitPriceGcuMinor,cost=sold*updated.unitCostGcuMinor,profit=revenue-cost;
 updated.inventoryUnits-=sold;updated.inventoryValueGcuMinor=Math.max(0,updated.inventoryValueGcuMinor-cost);updated.cashBalanceGcuMinor+=revenue;updated.soldUnitsAtWorldTick+=sold;
 const receipt={businessId:updated.businessId,unitsSold:sold,grossRevenueGcuMinor:revenue,costOfGoodsGcuMinor:cost,grossProfitGcuMinor:profit,currencyId:"GCU",worldTick:world.worldTick};
 updated.ledgerEntries.push({entryId:"sale_"+updated.businessId+"_"+world.worldTick+"_"+updated.ledgerEntries.length,type:"retail_sale",...receipt});
 return {business:updated,receipt};
}
export function restockBusinessInventory(business,units,world){
 if(business.status!=="active")throw new Error("business is not active");
 if(!Number.isInteger(units)||units<1||units>10000)throw new RangeError("restock units must be between 1 and 10000");
 const updated=structuredClone(business),cost=units*updated.unitCostGcuMinor;
 if(updated.cashBalanceGcuMinor<cost)throw new Error("insufficient business cash for inventory restock");
 updated.cashBalanceGcuMinor-=cost;updated.inventoryUnits+=units;updated.inventoryValueGcuMinor+=cost;
 const receipt={businessId:updated.businessId,unitsRestocked:units,costGcuMinor:cost,worldTick:world.worldTick};
 updated.ledgerEntries.push({entryId:"restock_"+updated.businessId+"_"+world.worldTick+"_"+updated.ledgerEntries.length,type:"inventory_purchase",...receipt});
 return {business:updated,receipt};
}
export function settleBusinessDay(business,input){
 for(const field of ["grossRevenueGcuMinor","costOfGoodsGcuMinor","payrollGcuMinor","operatingCostGcuMinor"])if(!Number.isSafeInteger(input[field])||input[field]<0)throw new RangeError("invalid "+field);
 const rate=input.taxRateBps??1200;if(!Number.isInteger(rate)||rate<0||rate>5000)throw new RangeError("invalid tax rate");
 const profit=input.grossRevenueGcuMinor-input.costOfGoodsGcuMinor-input.payrollGcuMinor-input.operatingCostGcuMinor,tax=profit>0?Math.floor(profit*rate/10000):0,net=profit-tax;
 const updated=structuredClone(business);updated.cashBalanceGcuMinor+=net;updated.status=updated.cashBalanceGcuMinor<0?"cash_stressed":"active";
 const settlement={operatingProfitGcuMinor:profit,taxGcuMinor:tax,netProfitGcuMinor:net,closingCashBalanceGcuMinor:updated.cashBalanceGcuMinor};
 updated.ledgerEntries??=[];updated.ledgerEntries.push({entryId:"settlement_"+updated.businessId+"_"+(input.worldTick??updated.ledgerEntries.length),type:"daily_settlement",...settlement});
 return {business:updated,settlement};
}
