const EDUCATION_RANK={secondary:0,vocational:1,bachelor:2,postgraduate:3};
export const COURSES=Object.freeze([
 {id:"course_food_safety",name:"食品安全基础",feeGcu:20,durationHours:8,skillRewards:{food_safety:32},certificateId:"cert_food_safety"},
 {id:"course_warehouse_safety",name:"仓储与物流安全",feeGcu:42,durationHours:20,skillRewards:{logistics:34,safety:12},certificateId:"cert_warehouse_safety"},
 {id:"course_bookkeeping",name:"基础会计与簿记",feeGcu:65,durationHours:36,skillRewards:{accounting:38,computer_literacy:8},certificateId:"cert_basic_bookkeeping"},
 {id:"course_web_development",name:"Web 开发基础",feeGcu:110,durationHours:90,skillRewards:{programming:42,problem_solving:12},certificateId:"cert_web_development"},
 {id:"course_electrical_basics",name:"电气安全与基础维护",feeGcu:78,durationHours:64,skillRewards:{electrical:38,safety:15},certificateId:"cert_electrical_assistant"},
 {id:"course_customer_service",name:"客户服务与沟通",feeGcu:24,durationHours:12,skillRewards:{customer_service:28,communication:12},certificateId:null}
]);
export const CERTIFICATES=Object.freeze([
 {id:"cert_food_safety",name:"食品安全操作证",requiredSkills:{food_safety:25},passScore:70,recognizedInAllCountries:true},
 {id:"cert_warehouse_safety",name:"仓储安全操作证",requiredSkills:{logistics:28,safety:8},passScore:70,recognizedInAllCountries:true},
 {id:"cert_basic_bookkeeping",name:"基础簿记证书",requiredSkills:{accounting:32},passScore:70,recognizedInAllCountries:true},
 {id:"cert_web_development",name:"Web 开发基础证书",requiredSkills:{programming:35},passScore:70,recognizedInAllCountries:true},
 {id:"cert_electrical_assistant",name:"电气维护助理证",requiredSkills:{electrical:32,safety:10},passScore:70,recognizedInAllCountries:false,recognizedCountryIds:["country_linghai","country_vesta","country_southstar"]}
]);
const ALL=["city_guangfu","city_lanport","city_vesta","city_new_palm","city_southstar"];
export const JOBS=Object.freeze([
 {id:"job_retail_associate",title:"零售店员",cityIds:ALL,wageGcuPerHour:2.8,openings:30,minEducation:"secondary",requiredSkills:{customer_service:5},requiredCertificates:[]},
 {id:"job_food_service",title:"餐饮服务员",cityIds:ALL,wageGcuPerHour:2.6,openings:24,minEducation:"secondary",requiredSkills:{food_safety:20,customer_service:5},requiredCertificates:["cert_food_safety"]},
 {id:"job_warehouse_assistant",title:"仓储物流助理",cityIds:["city_guangfu","city_new_palm","city_southstar"],wageGcuPerHour:3.4,openings:16,minEducation:"secondary",requiredSkills:{logistics:24},requiredCertificates:["cert_warehouse_safety"]},
 {id:"job_junior_bookkeeper",title:"初级簿记员",cityIds:["city_guangfu","city_lanport","city_vesta"],wageGcuPerHour:5.2,openings:8,minEducation:"vocational",requiredSkills:{accounting:30,computer_literacy:8},requiredCertificates:["cert_basic_bookkeeping"]},
 {id:"job_junior_web_developer",title:"初级 Web 开发员",cityIds:ALL,wageGcuPerHour:7.8,openings:6,minEducation:"secondary",requiredSkills:{programming:34,problem_solving:8},requiredCertificates:["cert_web_development"]},
 {id:"job_hotel_front_desk",title:"酒店前台",cityIds:["city_lanport","city_vesta","city_new_palm","city_southstar"],wageGcuPerHour:3.8,openings:10,minEducation:"secondary",requiredSkills:{customer_service:18,language:12},requiredCertificates:[]},
 {id:"job_electrical_assistant",title:"电气维护助理",cityIds:["city_guangfu","city_vesta","city_southstar"],wageGcuPerHour:5.4,openings:5,minEducation:"vocational",requiredSkills:{electrical:30,safety:8},requiredCertificates:["cert_electrical_assistant"]},
 {id:"job_logistics_dispatcher",title:"物流调度员",cityIds:["city_guangfu","city_lanport","city_new_palm"],wageGcuPerHour:4.9,openings:7,minEducation:"vocational",requiredSkills:{logistics:24,computer_literacy:12},requiredCertificates:["cert_warehouse_safety"]}
]);
function localMinor(gcu,character,world){const fx=world.fxRates.find(x=>x.currencyId===character.wallet.currencyId);if(!fx)throw new Error("character currency unavailable");return Math.round(gcu/fx.rateToGcu*100);}
export function listCourses(){return structuredClone(COURSES);}
export function listJobsForCity(cityId){return JOBS.filter(j=>j.cityIds.includes(cityId)).map(j=>structuredClone(j));}
export function enrollCourse(character,courseId,world){
 const course=COURSES.find(x=>x.id===courseId);if(!course)throw new Error("unknown course");
 if(character.courseEnrollments.some(x=>x.courseId===courseId&&x.status!=="cancelled"))throw new Error("course already enrolled");
 const fee=localMinor(course.feeGcu,character,world);if(character.wallet.balanceMinor<fee)throw new Error("insufficient funds for course");
 const updated=structuredClone(character);updated.wallet.balanceMinor-=fee;
 const enrollment={enrollmentId:"enrollment_"+character.characterId+"_"+courseId,courseId,status:"enrolled",paidMinor:fee,currencyId:character.wallet.currencyId,enrolledAtWorldTick:world.worldTick};
 updated.courseEnrollments.push(enrollment);return {character:updated,enrollment:structuredClone(enrollment)};
}
export function completeCourse(character,courseId,completedHours,world){
 const course=COURSES.find(x=>x.id===courseId);if(!course)throw new Error("unknown course");
 if(!Number.isFinite(completedHours)||completedHours<course.durationHours)throw new Error("course duration requirements not met");
 const updated=structuredClone(character),enrollment=updated.courseEnrollments.find(x=>x.courseId===courseId&&x.status==="enrolled");
 if(!enrollment)throw new Error("active course enrollment not found");
 for(const [skill,reward] of Object.entries(course.skillRewards)){const level=updated.skills[skill]?.level??0;updated.skills[skill]={level:Math.min(100,level+reward),xp:0};}
 enrollment.status="completed";enrollment.completedAtWorldTick=world.worldTick;enrollment.completedHours=completedHours;return updated;
}
export function attemptCertificateExam(character,certificateId,world){
 const cert=CERTIFICATES.find(x=>x.id===certificateId);if(!cert)throw new Error("unknown certificate");
 if(character.certificates.some(x=>x.certificateId===certificateId&&x.status==="valid"))throw new Error("certificate already held");
 const course=COURSES.find(x=>x.certificateId===certificateId);
 if(course&&!character.courseEnrollments.some(x=>x.courseId===course.id&&x.status==="completed"))throw new Error("required course not completed");
 const levels=Object.entries(cert.requiredSkills).map(([skill,min])=>({level:character.skills[skill]?.level??0,min}));
 if(levels.some(x=>x.level<x.min))return {passed:false,score:0};
 const average=levels.reduce((sum,x)=>sum+x.level,0)/levels.length,score=Math.min(100,Math.round(55+average*.65));
 if(score<cert.passScore)return {passed:false,score};
 const updated=structuredClone(character);
 updated.certificates.push({credentialId:"credential_"+character.characterId+"_"+certificateId,certificateId,name:cert.name,issuerId:"authority_"+character.currentCountryId,issuedAtWorldTick:world.worldTick,recognizedCountryIds:cert.recognizedInAllCountries?"all":cert.recognizedCountryIds,status:"valid"});
 return {passed:true,score,character:updated};
}
export function evaluateJobApplication(character,jobId,world){
 const job=JOBS.find(x=>x.id===jobId);if(!job)throw new Error("unknown job");
 const reasons=[],city=world.cities.find(x=>x.id===character.currentCityId);
 if(!city||!job.cityIds.includes(city.id))reasons.push("岗位不在角色当前所在城市");
 if(city&&!character.workAuthorizationCountryIds.includes(city.countryId))reasons.push("缺少该国家的工作许可");
 if((EDUCATION_RANK[character.educationLevel]??-1)<(EDUCATION_RANK[job.minEducation]??0))reasons.push("学历或教育经历未达到岗位要求");
 for(const [skill,min] of Object.entries(job.requiredSkills))if((character.skills[skill]?.level??0)<min)reasons.push("技能不足："+skill);
 for(const id of job.requiredCertificates){
  const credential=character.certificates.find(x=>x.certificateId===id&&x.status==="valid");
  if(!credential)reasons.push("缺少职业证书："+id);
  else if(credential.recognizedCountryIds!=="all"&&city&&!credential.recognizedCountryIds.includes(city.countryId))reasons.push("职业证书未被当前国家认可："+id);
 }
 if(job.openings<=0)reasons.push("该岗位当前没有空缺");
 return {eligible:reasons.length===0,jobId:job.id,jobTitle:job.title,cityId:city?.id??null,wageGcuPerHour:job.wageGcuPerHour,openings:job.openings,reasons};
}
