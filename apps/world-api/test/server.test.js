import test from "node:test";
import assert from "node:assert/strict";
import {createApiServer,validateWorldSnapshotRecord} from "../src/server.js";
import {initializeWorld,hashWorldSnapshot} from "../../../packages/world-core/src/index.js";

async function withServer(run){
 const server=createApiServer();
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const address=server.address(),base="http://127.0.0.1:"+address.port;
 try{await run(base);}
 finally{const closed=new Promise(resolve=>server.close(resolve));server.closeAllConnections?.();await closed;}
}
async function call(base,path,{method="GET",body,token,key}={}){
 const headers={};if(body!==undefined)headers["content-type"]="application/json";
 if(token)headers.authorization="Bearer "+token;if(key)headers["idempotency-key"]=key;
 const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:response.status,data:await response.json()};
}
async function register(base,email="player@example.test"){
 const r=await call(base,"/v1/auth/register",{method:"POST",body:{email,password:"a-very-long-test-password-2026"}});
 assert.equal(r.status,201,JSON.stringify(r.data));return r.data;
}
function characterBody(name="First Character",age=18){
 return {birthplaceCityId:"city_guangfu",age,displayName:name,backgroundId:"secondary_graduate"};
}
test("account sessions, role ownership and idempotent character creation",async()=>{
 await withServer(async base=>{
  assert.equal((await call(base,"/v1/characters")).status,401);
  const first=await register(base),token=first.session.token;
  assert.equal((await call(base,"/v1/auth/me",{token})).status,200);
  const input=characterBody();
  const created=await call(base,"/v1/characters",{method:"POST",token,key:"character-create-0001",body:input});
  assert.equal(created.status,201,JSON.stringify(created.data));
  const characterId=created.data.character.characterId;
  const replay=await call(base,"/v1/characters",{method:"POST",token,key:"character-create-0001",body:input});
  assert.equal(replay.status,201);assert.equal(replay.data.character.characterId,characterId);
  const conflict=await call(base,"/v1/characters",{method:"POST",token,key:"character-create-0001",body:characterBody("Changed")});
  assert.equal(conflict.status,409);
  assert.equal((await call(base,"/v1/characters/"+characterId,{token})).data.character.characterId,characterId);
  const second=await register(base,"second-player@example.test");
  assert.equal((await call(base,"/v1/characters/"+characterId,{token:second.session.token})).status,404);
  const refresh=await call(base,"/v1/auth/refresh",{method:"POST",token});
  assert.equal(refresh.status,200);
  assert.equal((await call(base,"/v1/auth/me",{token})).status,401);
  assert.equal((await call(base,"/v1/auth/me",{token:refresh.data.session.token})).status,200);
  assert.equal((await call(base,"/v1/auth/logout",{method:"POST",token:refresh.data.session.token})).status,200);
  assert.equal((await call(base,"/v1/auth/me",{token:refresh.data.session.token})).status,401);
 });
});
test("character appearance is account-scoped, validated, versioned and idempotent",async()=>{
 await withServer(async base=>{
  const owner=await register(base,"appearance-owner@example.test"),token=owner.session.token;
  const input=characterBody("Appearance Player");input.appearance={gender:"female",hairStyle:"long",hairColor:"auburn",topColor:"red"};
  const created=await call(base,"/v1/characters",{method:"POST",token,key:"appearance-create-0001",body:input});
  assert.equal(created.status,201,JSON.stringify(created.data));const characterId=created.data.character.characterId;
  assert.equal(created.data.character.appearance.hairStyle,"long");
  const invalid=await call(base,"/v1/characters/"+characterId+"/appearance",{method:"POST",token,key:"appearance-invalid-0001",body:{expectedVersion:1,appearance:{skinTone:"neon"}}});
  assert.equal(invalid.status,400);
  const updateBody={expectedVersion:1,appearance:{hairStyle:"ponytail",eyeColor:"green",topStyle:"jacket",topColor:"black"}};
  const updated=await call(base,"/v1/characters/"+characterId+"/appearance",{method:"POST",token,key:"appearance-update-0001",body:updateBody});
  assert.equal(updated.status,200,JSON.stringify(updated.data));assert.equal(updated.data.character.appearanceVersion,2);
  assert.equal(updated.data.character.appearance.gender,"female");assert.equal(updated.data.character.appearance.hairColor,"auburn");assert.equal(updated.data.character.appearance.eyeColor,"green");
  const replay=await call(base,"/v1/characters/"+characterId+"/appearance",{method:"POST",token,key:"appearance-update-0001",body:updateBody});
  assert.equal(replay.status,200);assert.equal(replay.data.character.appearanceVersion,2);
  const stale=await call(base,"/v1/characters/"+characterId+"/appearance",{method:"POST",token,key:"appearance-stale-0001",body:{expectedVersion:1,appearance:{hairStyle:"short"}}});
  assert.equal(stale.status,409);
  const listed=await call(base,"/v1/characters",{token});assert.equal(listed.data.items[0].appearance.hairStyle,"ponytail");
  const stranger=await register(base,"appearance-stranger@example.test");
  assert.equal((await call(base,"/v1/characters/"+characterId+"/appearance",{method:"POST",token:stranger.session.token,key:"appearance-stranger-01",body:updateBody})).status,404);
 });
});
test("singleplayer characters reserve account slots but stay out of multiplayer roster",async()=>{
 await withServer(async base=>{
  const account=await register(base,"singleplayer-slots@example.test"),token=account.session.token;
  const body=characterBody("Local Character");body.mode="singleplayer";body.saveId="save_local_0001";
  const created=await call(base,"/v1/characters",{method:"POST",token,key:"singleplayer-create-01",body});
  assert.equal(created.status,201,JSON.stringify(created.data));
  assert.equal(created.data.character.mode,"singleplayer");
  assert.equal(created.data.character.worldId,"singleplayer_save_local_0001");
  assert.equal((await call(base,"/v1/characters?mode=multiplayer",{token})).data.items.length,0);
  assert.equal((await call(base,"/v1/characters?mode=singleplayer",{token})).data.items.length,1);
  const invalid=characterBody("Bad Save");invalid.mode="singleplayer";invalid.saveId="../escape";
  assert.equal((await call(base,"/v1/characters",{method:"POST",token,key:"singleplayer-invalid-01",body:invalid})).status,400);
  for(let i=2;i<=5;i++){
   const next=characterBody("Local "+i);next.mode="singleplayer";next.saveId="save_local_"+String(i).padStart(4,"0");
   const response=await call(base,"/v1/characters",{method:"POST",token,key:"singleplayer-create-"+String(i).padStart(2,"0"),body:next});
   assert.equal(response.status,201,JSON.stringify(response.data));
  }
  const sixth=characterBody("Local 6");sixth.mode="singleplayer";sixth.saveId="save_local_0006";
  assert.equal((await call(base,"/v1/characters",{method:"POST",token,key:"singleplayer-create-06",body:sixth})).status,409);
 });
});
test("adult-only characters and five permanent character slots",async()=>{
 await withServer(async base=>{
  const account=await register(base,"slots@example.test"),token=account.session.token;
  const minor=await call(base,"/v1/characters/preview",{method:"POST",body:characterBody("Minor",17)});
  assert.equal(minor.status,400);
  for(let i=1;i<=5;i++){
   const created=await call(base,"/v1/characters",{method:"POST",token,key:"slot-create-"+String(i).padStart(4,"0"),body:characterBody("Slot "+i)});
   assert.equal(created.status,201,JSON.stringify(created.data));
  }
  const sixth=await call(base,"/v1/characters",{method:"POST",token,key:"slot-create-0006",body:characterBody("Slot 6")});
  assert.equal(sixth.status,409);
  assert.equal((await call(base,"/v1/characters",{token})).data.items.length,5);
 });
});
test("business license, startup capital, inventory and sales are account-scoped",async()=>{
 await withServer(async base=>{
  const account=await register(base,"business-owner@example.test"),token=account.session.token;
  const created=await call(base,"/v1/characters",{method:"POST",token,key:"business-char-0001",body:characterBody("Shop Owner")});
  assert.equal(created.status,201);
  const characterId=created.data.character.characterId;
  const license=await call(base,"/v1/characters/"+characterId+"/businesses/license",{method:"POST",token,key:"business-license-01",body:{businessTypeId:"market_stall"}});
  assert.equal(license.status,200,JSON.stringify(license.data));
  const launched=await call(base,"/v1/characters/"+characterId+"/businesses",{method:"POST",token,key:"business-launch-001",body:{cityId:"city_guangfu",businessTypeId:"market_stall",businessId:"business_test_market"}});
  assert.equal(launched.status,201,JSON.stringify(launched.data));
  const sold=await call(base,"/v1/businesses/business_test_market/sell",{method:"POST",token,key:"business-sale-0001",body:{units:5}});
  assert.equal(sold.status,200,JSON.stringify(sold.data));
  const stored=await call(base,"/v1/businesses/business_test_market",{token});
  assert.equal(stored.status,200);assert.equal(stored.data.business.inventoryUnits,55);
  const other=await register(base,"other-owner@example.test");
  assert.equal((await call(base,"/v1/businesses/business_test_market",{token:other.session.token})).status,404);
 });
});

test("employment contract acceptance and payroll update shared world state atomically",async()=>{
 await withServer(async base=>{
  const account=await register(base,"employment-owner@example.test"),token=account.session.token;
  const created=await call(base,"/v1/characters",{method:"POST",token,key:"employment-char-0001",body:characterBody("Worker")});
  assert.equal(created.status,201,JSON.stringify(created.data));
  const characterId=created.data.character.characterId;
  const optionalEnroll=await call(base,"/v1/characters/"+characterId+"/courses/enroll",{method:"POST",token,key:"employment-optional-enroll",body:{courseId:"course_customer_service"}});
  assert.equal(optionalEnroll.status,200,JSON.stringify(optionalEnroll.data));
  const optionalCancel=await call(base,"/v1/characters/"+characterId+"/courses/cancel",{method:"POST",token,key:"employment-optional-cancel",body:{courseId:"course_customer_service"}});
  assert.equal(optionalCancel.status,200);assert.equal(optionalCancel.data.enrollment.status,"cancelled");
  const optionalRetry=await call(base,"/v1/characters/"+characterId+"/courses/enroll",{method:"POST",token,key:"employment-optional-retry",body:{courseId:"course_customer_service"}});
  assert.equal(optionalRetry.status,200);assert.notEqual(optionalRetry.data.enrollment.enrollmentId,optionalEnroll.data.enrollment.enrollmentId);
  const enroll=await call(base,"/v1/characters/"+characterId+"/courses/enroll",{method:"POST",token,key:"employment-enroll-001",body:{courseId:"course_food_safety"}});
  assert.equal(enroll.status,200,JSON.stringify(enroll.data));
  for(let i=1;i<=2;i++){
   const study=await call(base,"/v1/characters/"+characterId+"/courses/study",{method:"POST",token,key:"employment-study-00"+i,body:{courseId:"course_food_safety",hours:4}});
   assert.equal(study.status,200,JSON.stringify(study.data));
  }
  const complete=await call(base,"/v1/characters/"+characterId+"/courses/complete",{method:"POST",token,key:"employment-complete-01",body:{courseId:"course_food_safety"}});
  assert.equal(complete.status,200,JSON.stringify(complete.data));
  const exam=await call(base,"/v1/characters/"+characterId+"/certificates/cert_food_safety/exam",{method:"POST",token,key:"employment-exam-001",body:{answers:{food_1:"b",food_2:"a",food_3:"c",food_4:"b",food_5:"a"}}});
  assert.equal(exam.status,200,JSON.stringify(exam.data));assert.equal(exam.data.passed,true);
  const hired=await call(base,"/v1/characters/"+characterId+"/jobs/job_food_service/accept",{method:"POST",token,key:"employment-accept-01",body:{}});
  assert.equal(hired.status,201,JSON.stringify(hired.data));
  const contractId=hired.data.contract.contractId;
  const application=await call(base,"/v1/characters/"+characterId+"/jobs/job_food_service/apply",{method:"POST",token,body:{}});
  assert.equal(application.status,200);assert.equal(application.data.openings,23);
  const shift=await call(base,"/v1/characters/"+characterId+"/employment/"+contractId+"/settle",{method:"POST",token,key:"employment-payroll-001",body:{hours:8}});
  assert.equal(shift.status,200,JSON.stringify(shift.data));
  const replay=await call(base,"/v1/characters/"+characterId+"/employment/"+contractId+"/settle",{method:"POST",token,key:"employment-payroll-001",body:{hours:8}});
  assert.deepEqual(replay.data,shift.data);
  const nextShift=await call(base,"/v1/characters/"+characterId+"/employment/"+contractId+"/settle",{method:"POST",token,key:"employment-payroll-002",body:{hours:4}});
  assert.equal(nextShift.status,200,JSON.stringify(nextShift.data));
  assert.ok(nextShift.data.receipt.remainingEmployerPayrollGcuMinor<shift.data.receipt.remainingEmployerPayrollGcuMinor);
  const ended=await call(base,"/v1/characters/"+characterId+"/employment/"+contractId+"/end",{method:"POST",token,key:"employment-end-0001",body:{}});
  assert.equal(ended.status,200,JSON.stringify(ended.data));assert.equal(ended.data.contract.status,"ended");
  const reopened=await call(base,"/v1/characters/"+characterId+"/jobs/job_food_service/apply",{method:"POST",token,body:{}});
  assert.equal(reopened.data.openings,24);
  const rehired=await call(base,"/v1/characters/"+characterId+"/jobs/job_food_service/accept",{method:"POST",token,key:"employment-rehire-01",body:{}});
  assert.equal(rehired.status,201,JSON.stringify(rehired.data));assert.notEqual(rehired.data.contract.contractId,contractId);
  const afterRehire=await call(base,"/v1/characters/"+characterId+"/jobs/job_food_service/apply",{method:"POST",token,body:{}});
  assert.equal(afterRehire.data.openings,23);
 });
});

test("persisted world snapshots are verified before API reads or startup",()=>{
 const world=initializeWorld(),record={world_id:world.worldId,world_version:world.worldVersion,world_tick:world.worldTick,world_time:world.worldTime,snapshot:world,snapshot_hash:hashWorldSnapshot(world)};
 assert.equal(validateWorldSnapshotRecord(record,world.worldId),world);
 assert.throws(()=>validateWorldSnapshotRecord({...record,snapshot_hash:"0".repeat(64)},world.worldId),/integrity check failed/);
 assert.throws(()=>validateWorldSnapshotRecord({...record,world_tick:world.worldTick+1},world.worldId),/integrity check failed/);
 assert.throws(()=>validateWorldSnapshotRecord(record,"another-world"),/integrity check failed/);
});


test("character presence is bounded, speed-checked, session-leased and expires on logout",async()=>{
 await withServer(async base=>{
  const owner=await register(base,"presence-owner@example.test"),observer=await register(base,"presence-observer@example.test");
  const created=await call(base,"/v1/characters",{method:"POST",token:owner.session.token,key:"presence-create-0001",body:characterBody("Presence Player")});
  assert.equal(created.status,201,JSON.stringify(created.data));
  const characterId=created.data.character.characterId,cityId=created.data.character.currentCityId;
  const blockout=await call(base,"/v1/worlds/santa-world-v1/cities/"+cityId+"/blockout");
  assert.equal(blockout.status,200);
  const x=blockout.data.boundsMeters.width/2,z=blockout.data.boundsMeters.height/2;
  const first=await call(base,"/v1/characters/"+characterId+"/presence",{method:"POST",token:owner.session.token,body:{cityId,x,z,heading:0,sequence:1}});
  assert.equal(first.status,200,JSON.stringify(first.data));assert.equal(first.data.accepted,true);
  const stale=await call(base,"/v1/characters/"+characterId+"/presence",{method:"POST",token:owner.session.token,body:{cityId,x:x+1,z,heading:0,sequence:1}});
  assert.equal(stale.status,200);assert.equal(stale.data.stale,true);
  const moved=await call(base,"/v1/characters/"+characterId+"/presence",{method:"POST",token:owner.session.token,body:{cityId,x:x+1,z,heading:0,sequence:2}});
  assert.equal(moved.status,200,JSON.stringify(moved.data));assert.equal(moved.data.accepted,true);
  const secondSession=await call(base,"/v1/auth/login",{method:"POST",body:{email:"presence-owner@example.test",password:"a-very-long-test-password-2026"}});
  assert.equal(secondSession.status,200);
  const sessionConflict=await call(base,"/v1/characters/"+characterId+"/presence",{method:"POST",token:secondSession.data.session.token,body:{cityId,x:x+2,z,heading:0,sequence:1}});
  assert.equal(sessionConflict.status,409,"a second device cannot silently take over a live character lease");
  const teleport=await call(base,"/v1/characters/"+characterId+"/presence",{method:"POST",token:owner.session.token,body:{cityId,x:x+100,z,heading:0,sequence:3}});
  assert.equal(teleport.status,409);
  const outside=await call(base,"/v1/characters/"+characterId+"/presence",{method:"POST",token:owner.session.token,body:{cityId,x:blockout.data.boundsMeters.width+1,z,heading:0,sequence:4}});
  assert.equal(outside.status,400);
  const visible=await call(base,"/v1/worlds/santa-world-v1/cities/"+cityId+"/presence",{token:observer.session.token});
  assert.equal(visible.status,200);assert.equal(visible.data.items.length,1);assert.equal(visible.data.items[0].characterId,characterId);
  assert.equal(visible.data.items[0].appearance.hairStyle,created.data.character.appearance.hairStyle);
  assert.equal(visible.data.items[0].appearanceVersion,1);
  const logout=await call(base,"/v1/auth/logout",{method:"POST",token:owner.session.token});
  assert.equal(logout.status,200);
  const hidden=await call(base,"/v1/worlds/santa-world-v1/cities/"+cityId+"/presence",{token:observer.session.token});
  assert.equal(hidden.data.items.length,0);
 });
});
