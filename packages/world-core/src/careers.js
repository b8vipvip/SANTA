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
export const EMPLOYERS=Object.freeze([
 {id:"employer_retail_network",name:"岭海城市零售集团",payrollReserveGcuMinor:120000000},
 {id:"employer_food_group",name:"环球餐饮服务集团",payrollReserveGcuMinor:100000000},
 {id:"employer_logistics",name:"远洋物流与仓储集团",payrollReserveGcuMinor:180000000},
 {id:"employer_finance",name:"多城财务服务公司",payrollReserveGcuMinor:80000000},
 {id:"employer_software",name:"星桥数字科技",payrollReserveGcuMinor:100000000},
 {id:"employer_hospitality",name:"棕榈与岚港酒店集团",payrollReserveGcuMinor:90000000},
 {id:"employer_facilities",name:"城市设施维护公司",payrollReserveGcuMinor:80000000}
]);
const ALL=["city_guangfu","city_lanport","city_vesta","city_new_palm","city_southstar"];
export const JOBS=Object.freeze([
 {id:"job_retail_associate",employerId:"employer_retail_network",title:"零售店员",cityIds:ALL,wageGcuPerHour:2.8,openings:30,minEducation:"secondary",requiredSkills:{customer_service:5},requiredCertificates:[]},
 {id:"job_food_service",employerId:"employer_food_group",title:"餐饮服务员",cityIds:ALL,wageGcuPerHour:2.6,openings:24,minEducation:"secondary",requiredSkills:{food_safety:20,customer_service:5},requiredCertificates:["cert_food_safety"]},
 {id:"job_warehouse_assistant",employerId:"employer_logistics",title:"仓储物流助理",cityIds:["city_guangfu","city_new_palm","city_southstar"],wageGcuPerHour:3.4,openings:16,minEducation:"secondary",requiredSkills:{logistics:24},requiredCertificates:["cert_warehouse_safety"]},
 {id:"job_junior_bookkeeper",employerId:"employer_finance",title:"初级簿记员",cityIds:["city_guangfu","city_lanport","city_vesta"],wageGcuPerHour:5.2,openings:8,minEducation:"vocational",requiredSkills:{accounting:30,computer_literacy:8},requiredCertificates:["cert_basic_bookkeeping"]},
 {id:"job_junior_web_developer",employerId:"employer_software",title:"初级 Web 开发员",cityIds:ALL,wageGcuPerHour:7.8,openings:6,minEducation:"secondary",requiredSkills:{programming:34,problem_solving:8},requiredCertificates:["cert_web_development"]},
 {id:"job_hotel_front_desk",employerId:"employer_hospitality",title:"酒店前台",cityIds:["city_lanport","city_vesta","city_new_palm","city_southstar"],wageGcuPerHour:3.8,openings:10,minEducation:"secondary",requiredSkills:{customer_service:18,language:12},requiredCertificates:[]},
 {id:"job_electrical_assistant",employerId:"employer_facilities",title:"电气维护助理",cityIds:["city_guangfu","city_vesta","city_southstar"],wageGcuPerHour:5.4,openings:5,minEducation:"vocational",requiredSkills:{electrical:30,safety:8},requiredCertificates:["cert_electrical_assistant"]},
 {id:"job_logistics_dispatcher",employerId:"employer_logistics",title:"物流调度员",cityIds:["city_guangfu","city_lanport","city_new_palm"],wageGcuPerHour:4.9,openings:7,minEducation:"vocational",requiredSkills:{logistics:24,computer_literacy:12},requiredCertificates:["cert_warehouse_safety"]}
]);
const EXAMS=Object.freeze({
 cert_food_safety:[
  {id:"food_1",prompt:"生熟食品应如何处理？",options:[{id:"a",text:"共用砧板"},{id:"b",text:"分开存放和加工"},{id:"c",text:"只在营业结束后清洗"}],answer:"b"},
  {id:"food_2",prompt:"冷藏易腐食品应如何保存？",options:[{id:"a",text:"保持在安全冷藏温度并监测"},{id:"b",text:"室温放置一夜"},{id:"c",text:"只依靠气味判断"}],answer:"a"},
  {id:"food_3",prompt:"处理食品前最重要的基础措施是什么？",options:[{id:"a",text:"佩戴首饰"},{id:"b",text:"只擦拭围裙"},{id:"c",text:"正确洗手"}],answer:"c"},
  {id:"food_4",prompt:"发现食品存在污染风险时应如何处理？",options:[{id:"a",text:"继续销售"},{id:"b",text:"隔离并按规定处置"},{id:"c",text:"混入新批次"}],answer:"b"},
  {id:"food_5",prompt:"食品过敏原信息应如何管理？",options:[{id:"a",text:"清晰标示并防止交叉接触"},{id:"b",text:"无需告知顾客"},{id:"c",text:"只口头随意说明"}],answer:"a"}
 ],
 cert_warehouse_safety:[
  {id:"warehouse_1",prompt:"货架超载时应如何处理？",options:[{id:"a",text:"继续堆放"},{id:"b",text:"转移货物并遵守额定载荷"},{id:"c",text:"只在顶部加固"}],answer:"b"},
  {id:"warehouse_2",prompt:"叉车作业区域应如何管理？",options:[{id:"a",text:"人车分流并设置警示"},{id:"b",text:"允许行人随意穿行"},{id:"c",text:"关闭所有照明"}],answer:"a"},
  {id:"warehouse_3",prompt:"发现破损包装和泄漏物时应如何处理？",options:[{id:"a",text:"徒手搬运"},{id:"b",text:"隐藏破损"},{id:"c",text:"隔离现场并按流程报告处理"}],answer:"c"},
  {id:"warehouse_4",prompt:"搬运重物时应优先采用什么方式？",options:[{id:"a",text:"扭腰快速提起"},{id:"b",text:"正确姿势并使用适当辅助设备"},{id:"c",text:"单人搬运所有重量"}],answer:"b"},
  {id:"warehouse_5",prompt:"消防通道应保持什么状态？",options:[{id:"a",text:"畅通无阻"},{id:"b",text:"用于临时堆货"},{id:"c",text:"上锁存放工具"}],answer:"a"}
 ],
 cert_basic_bookkeeping:[
  {id:"book_1",prompt:"复式记账的基本要求是什么？",options:[{id:"a",text:"只记录现金收入"},{id:"b",text:"每笔业务借贷平衡"},{id:"c",text:"月底估算即可"}],answer:"b"},
  {id:"book_2",prompt:"资产通常列示在哪类报表中？",options:[{id:"a",text:"资产负债表"},{id:"b",text:"员工排班表"},{id:"c",text:"营销日历"}],answer:"a"},
  {id:"book_3",prompt:"发票和原始凭证主要用于什么？",options:[{id:"a",text:"替代银行账户"},{id:"b",text:"预测天气"},{id:"c",text:"证明和追溯经济业务"}],answer:"c"},
  {id:"book_4",prompt:"发现账实不符时应如何处理？",options:[{id:"a",text:"直接删除差异"},{id:"b",text:"核对凭证并记录调整原因"},{id:"c",text:"忽略差异"}],answer:"b"},
  {id:"book_5",prompt:"收入确认应遵循什么原则？",options:[{id:"a",text:"依据实际业务和适用确认规则"},{id:"b",text:"收到广告后立即确认全部收入"},{id:"c",text:"按个人猜测确认"}],answer:"a"}
 ],
 cert_web_development:[
  {id:"web_1",prompt:"HTTP 404 通常表示什么？",options:[{id:"a",text:"请求资源不存在"},{id:"b",text:"服务器已永久关闭"},{id:"c",text:"认证成功"}],answer:"a"},
  {id:"web_2",prompt:"服务端应如何处理用户输入？",options:[{id:"a",text:"完全信任浏览器"},{id:"b",text:"验证、规范化并按上下文安全处理"},{id:"c",text:"直接拼接 SQL"}],answer:"b"},
  {id:"web_3",prompt:"数据库事务的核心价值是什么？",options:[{id:"a",text:"自动生成 UI"},{id:"b",text:"提高图片分辨率"},{id:"c",text:"保证一组数据操作的原子性和一致性"}],answer:"c"},
  {id:"web_4",prompt:"密码应如何保存？",options:[{id:"a",text:"明文保存"},{id:"b",text:"使用专门的密码哈希算法和盐"},{id:"c",text:"写入 URL"}],answer:"b"},
  {id:"web_5",prompt:"前端校验能否替代服务端校验？",options:[{id:"a",text:"不能，服务端必须独立校验"},{id:"b",text:"可以"},{id:"c",text:"仅在移动端可以"}],answer:"a"}
 ],
 cert_electrical_assistant:[
  {id:"electrical_1",prompt:"检修电气设备前应首先做什么？",options:[{id:"a",text:"直接拆开外壳"},{id:"b",text:"断电、验电并执行安全隔离流程"},{id:"c",text:"只戴普通手套"}],answer:"b"},
  {id:"electrical_2",prompt:"发现导线绝缘层破损应如何处理？",options:[{id:"a",text:"停止使用并按规范维修或更换"},{id:"b",text:"用手触摸确认"},{id:"c",text:"继续满负荷运行"}],answer:"a"},
  {id:"electrical_3",prompt:"潮湿环境中的电气作业应注意什么？",options:[{id:"a",text:"忽略接地"},{id:"b",text:"使用破损工具"},{id:"c",text:"采用适用防护、接地和隔离措施"}],answer:"c"},
  {id:"electrical_4",prompt:"电气保护装置频繁动作意味着什么？",options:[{id:"a",text:"可以直接旁路"},{id:"b",text:"需要查明故障，不得擅自旁路"},{id:"c",text:"无需检查"}],answer:"b"},
  {id:"electrical_5",prompt:"超出授权范围的电气作业应如何处理？",options:[{id:"a",text:"停止并交由具备资格人员处理"},{id:"b",text:"自行尝试"},{id:"c",text:"让顾客决定"}],answer:"a"}
 ]
});
function localMinor(gcu,character,world){
 const fx=world.fxRates.find(x=>x.currencyId===character.wallet.currencyId);
 if(!fx)throw new Error("character currency unavailable");
 return Math.round(gcu/fx.rateToGcu*100);
}
export function listCourses(){return structuredClone(COURSES);}
export function listJobsForCity(cityId){return JOBS.filter(j=>j.cityIds.includes(cityId)).map(j=>structuredClone(j));}
export function getCertificateExamQuestions(certificateId){
 const questions=EXAMS[certificateId];if(!questions)throw new Error("unknown certificate exam");
 return questions.map(({id,prompt,options})=>({id,prompt,options:structuredClone(options)}));
}
export function enrollCourse(character,courseId,world){
 const course=COURSES.find(x=>x.id===courseId);if(!course)throw new Error("unknown course");
 const existing=character.courseEnrollments??[];
 if(existing.some(x=>x.courseId===courseId&&x.status!=="cancelled"))throw new Error("course already enrolled");
 const fee=localMinor(course.feeGcu,character,world);if(character.wallet.balanceMinor<fee)throw new Error("insufficient funds for course");
 const attempt=existing.filter(x=>x.courseId===courseId).length+1;
 const updated=structuredClone(character);updated.wallet.balanceMinor-=fee;updated.courseEnrollments??=[];
 const enrollment={enrollmentId:"enrollment_"+character.characterId+"_"+courseId+"_"+attempt,courseId,status:"enrolled",paidMinor:fee,currencyId:character.wallet.currencyId,enrolledAtWorldTick:world.worldTick,completedHours:0,studyHoursAtTick:0,studyWorldTick:world.worldTick};
 updated.courseEnrollments.push(enrollment);return {character:updated,enrollment:structuredClone(enrollment)};
}
export function cancelCourse(character,courseId,world){
 const updated=structuredClone(character),enrollment=updated.courseEnrollments?.find(x=>x.courseId===courseId&&x.status==="enrolled");
 if(!enrollment)throw new Error("active course enrollment not found");
 enrollment.status="cancelled";enrollment.cancelledAtWorldTick=world.worldTick;
 return {character:updated,enrollment:structuredClone(enrollment),refundedMinor:0};
}
export function studyCourse(character,courseId,hours,world){
 const course=COURSES.find(x=>x.id===courseId);if(!course)throw new Error("unknown course");
 if(!Number.isFinite(hours)||hours<=0||hours>4)throw new RangeError("study session must be greater than 0 and at most 4 hours");
 const updated=structuredClone(character),enrollment=updated.courseEnrollments.find(x=>x.courseId===courseId&&x.status==="enrolled");
 if(!enrollment)throw new Error("active course enrollment not found");
 if(enrollment.studyWorldTick!==world.worldTick){enrollment.studyWorldTick=world.worldTick;enrollment.studyHoursAtTick=0;}
 if(enrollment.studyHoursAtTick+hours>8)throw new RangeError("daily study limit is 8 hours per world tick");
 enrollment.studyHoursAtTick=Number((enrollment.studyHoursAtTick+hours).toFixed(2));
 enrollment.completedHours=Number((enrollment.completedHours+hours).toFixed(2));
 enrollment.lastStudiedAtWorldTick=world.worldTick;
 return {character:updated,enrollment:structuredClone(enrollment),remainingHours:Math.max(0,course.durationHours-enrollment.completedHours)};
}
export function completeCourse(character,courseId,world){
 const course=COURSES.find(x=>x.id===courseId);if(!course)throw new Error("unknown course");
 const updated=structuredClone(character),enrollment=updated.courseEnrollments.find(x=>x.courseId===courseId&&x.status==="enrolled");
 if(!enrollment)throw new Error("active course enrollment not found");
 if(enrollment.completedHours<course.durationHours)throw new Error("course duration requirements not met");
 for(const [skill,reward] of Object.entries(course.skillRewards)){const level=updated.skills[skill]?.level??0;updated.skills[skill]={level:Math.min(100,level+reward),xp:0};}
 enrollment.status="completed";enrollment.completedAtWorldTick=world.worldTick;return updated;
}
export function attemptCertificateExam(character,certificateId,world,answers){
 const cert=CERTIFICATES.find(x=>x.id===certificateId);if(!cert)throw new Error("unknown certificate");
 if((character.certificates??[]).some(x=>x.certificateId===certificateId&&x.status==="valid"))throw new Error("certificate already held");
 const course=COURSES.find(x=>x.certificateId===certificateId);
 if(course&&!character.courseEnrollments.some(x=>x.courseId===course.id&&x.status==="completed"))throw new Error("required course not completed");
 const levels=Object.entries(cert.requiredSkills).map(([skill,min])=>({level:character.skills[skill]?.level??0,min}));
 if(levels.some(x=>x.level<x.min))throw new Error("certificate skill requirements not met");
 const questions=EXAMS[certificateId];if(!questions)throw new Error("certificate exam is not configured");
 if(!answers||typeof answers!=="object"||Array.isArray(answers))throw new Error("exam answers are required");
 const expected=new Set(questions.map(x=>x.id)),provided=Object.keys(answers);
 if(provided.length!==questions.length||provided.some(id=>!expected.has(id)))throw new Error("all exam questions must be answered exactly once");
 const correct=questions.reduce((n,q)=>n+(answers[q.id]===q.answer?1:0),0),score=Math.round(correct/questions.length*100),passed=score>=cert.passScore;
 const updated=structuredClone(character);updated.examAttempts??=[];updated.certificates??=[];
 updated.examAttempts.push({certificateId,score,passed,attemptedAtWorldTick:world.worldTick});
 if(!passed)return {passed:false,score,character:updated};
 const credentialAttempt=updated.certificates.filter(x=>x.certificateId===certificateId).length+1;
 updated.certificates.push({credentialId:"credential_"+character.characterId+"_"+certificateId+"_"+credentialAttempt,certificateId,name:cert.name,issuerId:"authority_"+character.currentCountryId,issuedAtWorldTick:world.worldTick,examScore:score,recognizedCountryIds:cert.recognizedInAllCountries?"all":cert.recognizedCountryIds,status:"valid"});
 return {passed:true,score,character:updated};
}
export function evaluateJobApplication(character,jobId,world){
 const job=JOBS.find(x=>x.id===jobId);if(!job)throw new Error("unknown job");
 const reasons=[],city=world.cities.find(x=>x.id===character.currentCityId),openings=world.jobOpenings?.[job.id]??job.openings;
 if(!city||!job.cityIds.includes(city.id))reasons.push("岗位不在角色当前所在城市");
 if(city&&!character.workAuthorizationCountryIds.includes(city.countryId))reasons.push("缺少该国家的工作许可");
 if((EDUCATION_RANK[character.educationLevel]??-1)<(EDUCATION_RANK[job.minEducation]??0))reasons.push("学历或教育经历未达到岗位要求");
 for(const [skill,min] of Object.entries(job.requiredSkills))if((character.skills[skill]?.level??0)<min)reasons.push("技能不足："+skill);
 for(const id of job.requiredCertificates){
  const credential=character.certificates.find(x=>x.certificateId===id&&x.status==="valid");
  if(!credential)reasons.push("缺少职业证书："+id);
  else if(credential.recognizedCountryIds!=="all"&&city&&!credential.recognizedCountryIds.includes(city.countryId))reasons.push("职业证书未被当前国家认可："+id);
 }
 if(openings<=0)reasons.push("该岗位当前没有空缺");
 const wageGcuPerHour=city?job.wageGcuPerHour*city.wageIndex/100:job.wageGcuPerHour;
 return {eligible:reasons.length===0,jobId:job.id,jobTitle:job.title,employerId:job.employerId,cityId:city?.id??null,currencyId:city?.currencyId??null,wageGcuPerHour:Number(wageGcuPerHour.toFixed(4)),openings,reasons};
}
export function acceptJobOffer(character,jobId,world){
 const evaluation=evaluateJobApplication(character,jobId,world);if(!evaluation.eligible)throw new Error("job application rejected: "+evaluation.reasons.join("; "));
 const existingContracts=character.employmentContracts??[];
 if(existingContracts.some(x=>x.status==="active"||x.status==="suspended"))throw new Error("character already has an active employment contract");
 const nextWorld=structuredClone(world),employer=nextWorld.employers?.find(x=>x.id===evaluation.employerId);if(!employer)throw new Error("employer payroll account is unavailable");
 const job=JOBS.find(x=>x.id===jobId),updated=structuredClone(character);
 const contractAttempt=existingContracts.filter(x=>x.jobId===jobId).length+1;
 const contract={contractId:"employment_"+character.characterId+"_"+jobId+"_"+contractAttempt,jobId,employerId:job.employerId,cityId:evaluation.cityId,currencyId:evaluation.currencyId,wageGcuMinorPerHour:Math.round(evaluation.wageGcuPerHour*100),status:"active",acceptedAtWorldTick:world.worldTick,paidWorldTick:world.worldTick,paidHoursAtTick:0};
 updated.employmentContracts??=[];updated.employmentContracts.push(contract);
 nextWorld.jobOpenings[jobId]=Math.max(0,(nextWorld.jobOpenings[jobId]??job.openings)-1);
 return {character:updated,contract:structuredClone(contract),world:nextWorld,worldEvent:{eventId:"employment_contract_accepted:"+contract.contractId,eventType:"employment_contract_accepted",payload:{characterId:character.characterId,contractId:contract.contractId,jobId,employerId:job.employerId,cityId:evaluation.cityId}}};
}
export function endEmploymentContract(character,contractId,world){
 const updated=structuredClone(character),nextWorld=structuredClone(world);
 const contract=updated.employmentContracts?.find(x=>x.contractId===contractId&&(x.status==="active"||x.status==="suspended"));
 if(!contract)throw new Error("active employment contract not found");
 const job=JOBS.find(x=>x.id===contract.jobId);if(!job)throw new Error("employment job definition is unavailable");
 contract.status="ended";contract.endedAtWorldTick=world.worldTick;contract.endReason="resigned";
 nextWorld.jobOpenings??={};
 const openings=nextWorld.jobOpenings[job.id]??job.openings;
 nextWorld.jobOpenings[job.id]=Math.min(job.openings,openings+1);
 return {character:updated,contract:structuredClone(contract),world:nextWorld,worldEvent:{eventId:"employment_contract_ended:"+contractId+":"+world.worldTick,eventType:"employment_contract_ended",payload:{characterId:character.characterId,contractId,jobId:job.id,employerId:contract.employerId,cityId:contract.cityId,reason:"resigned"}}};
}
export function settleEmploymentShift(character,contractId,hours,world){
 if(!Number.isInteger(hours)||hours<1||hours>12)throw new RangeError("work shift must be between 1 and 12 whole hours");
 const updated=structuredClone(character),nextWorld=structuredClone(world),contract=updated.employmentContracts?.find(x=>x.contractId===contractId&&x.status==="active");
 if(!contract)throw new Error("active employment contract not found");
 if(contract.paidWorldTick!==world.worldTick){contract.paidWorldTick=world.worldTick;contract.paidHoursAtTick=0;}
 if(contract.paidHoursAtTick+hours>12)throw new RangeError("daily work limit is 12 hours per world tick");
 const employer=nextWorld.employers?.find(x=>x.id===contract.employerId);if(!employer)throw new Error("employer payroll account is unavailable");
 const payrollGcuMinor=contract.wageGcuMinorPerHour*hours;
 if(employer.payrollReserveGcuMinor<payrollGcuMinor)throw new Error("employer payroll reserve is insufficient");
 const fx=nextWorld.fxRates.find(x=>x.currencyId===contract.currencyId);if(!fx)throw new Error("employment currency FX unavailable");
 const paidLocalMinor=Math.round(payrollGcuMinor/fx.rateToGcu);
 employer.payrollReserveGcuMinor-=payrollGcuMinor;updated.wallet.balanceMinor+=paidLocalMinor;
 contract.paidHoursAtTick+=hours;contract.lastPaidAtWorldTick=world.worldTick;
 const receipt={contractId,employerId:employer.id,hoursWorked:hours,payrollGcuMinor,paidLocalMinor,currencyId:contract.currencyId,fxRateToGcu:fx.rateToGcu,worldTick:world.worldTick,remainingEmployerPayrollGcuMinor:employer.payrollReserveGcuMinor};
 return {character:updated,receipt,world:nextWorld,worldEvent:{eventId:"employment_payroll:"+contractId+":"+world.worldTick+":"+contract.paidHoursAtTick,eventType:"employment_payroll_settled",payload:{characterId:character.characterId,contractId,employerId:employer.id,hoursWorked:hours,payrollGcuMinor,paidLocalMinor,currencyId:contract.currencyId,fxRateToGcu:fx.rateToGcu}}};
}
