import test from "node:test";
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {PostgresRepository} from "../../../storage/postgres/repository.js";
import {createCharacter,getWorldSeed,initializeWorld,acceptJobOffer,settleEmploymentShift,hashWorldSnapshot,advanceWorldTick} from "../../../packages/world-core/src/index.js";
import {advanceOneWorldTick} from "../../world-worker/src/worker.js";

const sha=value=>createHash("sha256").update(value).digest("hex");
const requestHash=value=>sha(JSON.stringify(value));

test("PostgreSQL persists accounts, sessions, career projections, payroll and recoverable world ticks",{
 skip:process.env.SANTA_RUN_POSTGRES_INTEGRATION!=="1"
},async()=>{
 const repository=await PostgresRepository.connect({connectionString:process.env.DATABASE_URL});
 const suffix=randomUUID().replace(/-/g,""),accountId=randomUUID(),otherAccountId=randomUUID();
 const worldId="integration-world-"+suffix;
 try{
  await repository.migrate();
  await repository.migrate();
  const account=await repository.createAccount({accountId,email:"integration-"+suffix+"@example.test",passwordHash:"scrypt$integration-test-password-hash"});
  const other=await repository.createAccount({accountId:otherAccountId,email:"other-"+suffix+"@example.test",passwordHash:"scrypt$integration-test-password-hash"});
  const expiresAt=new Date(Date.now()+60*60*1000).toISOString();
  const oldTokenHash=sha("old-token-"+suffix),takenTokenHash=sha("taken-token-"+suffix),newTokenHash=sha("new-token-"+suffix);
  const oldSession=await repository.createSession({accountId,tokenHash:oldTokenHash,expiresAt});
  await repository.createSession({accountId,tokenHash:takenTokenHash,expiresAt});
  await assert.rejects(()=>repository.rotateSession({sessionId:oldSession.session_id,accountId,tokenHash:takenTokenHash,expiresAt}),error=>error.code==="23505");
  assert.ok(await repository.findActiveSession(oldTokenHash),"failed refresh rotation must leave the old token active");
  const rotated=await repository.rotateSession({sessionId:oldSession.session_id,accountId,tokenHash:newTokenHash,expiresAt});
  assert.ok(rotated);
  assert.equal(await repository.findActiveSession(oldTokenHash),null);
  assert.ok(await repository.findActiveSession(newTokenHash));

  let world=initializeWorld(getWorldSeed());world.worldId=worldId;
  const leaseOwner="seed-"+suffix,lease=await repository.acquireWorldLease(worldId,leaseOwner,30);
  const initialHash=hashWorldSnapshot(world);
  await repository.initializeWorldSnapshot({snapshot:world,snapshotHash:initialHash,ownerId:leaseOwner,fencingToken:Number(lease.fencing_token)});
  await repository.releaseWorldLease(worldId,leaseOwner,Number(lease.fencing_token));

  const characterId="it_"+suffix.slice(0,20);
  const character=createCharacter({characterId,birthplaceCityId:"city_guangfu",age:18,backgroundId:"secondary_graduate"},world);
  const created=await repository.createCharacter({accountId,character:{...character,worldId},idempotencyKey:"character-create-"+suffix.slice(0,12),scope:"integration:character:create",requestHash:requestHash({characterId}),status:201});
  assert.equal(created.response.character.characterId,characterId);
  assert.equal(await repository.getCharacter(other.account_id,characterId),null,"another account must not read this character");
  const firstPresence=await repository.updateCharacterPresence({
   accountId,sessionId:rotated.session_id,worldId,characterId,cityId:character.currentCityId,x:10,z:20,heading:0,sequence:1
  });
  assert.equal(firstPresence.accepted,true);
  assert.equal((await repository.listCityPresence({worldId,cityId:character.currentCityId})).items.length,1);
  const presenceRotated=await repository.rotateSession({
   sessionId:rotated.session_id,accountId,tokenHash:sha("presence-rotated-"+suffix),expiresAt
  });
  assert.ok(presenceRotated,"session refresh must retain the active presence lease");
  const secondPresence=await repository.updateCharacterPresence({
   accountId,sessionId:presenceRotated.session_id,worldId,characterId,cityId:character.currentCityId,x:11,z:20,heading:0,sequence:2
  });
  assert.equal(secondPresence.accepted,true);
  assert.equal((await repository.listCityPresence({worldId,cityId:character.currentCityId})).items.length,1);
  const presenceEvents=await repository.pool.query("SELECT event_type FROM character_presence_events WHERE world_id=$1 AND character_id=$2 ORDER BY created_at",[worldId,characterId]);
  assert.deepEqual(presenceEvents.rows.map(row=>row.event_type),["entered_city"],"position heartbeats must not append durable lifecycle events");
  await repository.revokeSession(presenceRotated.session_id,accountId);
  assert.equal((await repository.listCityPresence({worldId,cityId:character.currentCityId})).items.length,0);
  const endedEvents=await repository.pool.query("SELECT event_type FROM character_presence_events WHERE world_id=$1 AND character_id=$2 ORDER BY created_at",[worldId,characterId]);
  assert.deepEqual(endedEvents.rows.map(row=>row.event_type),["entered_city","session_ended"]);
  await assert.rejects(()=>repository.updateCharacterPresence({accountId,sessionId:presenceRotated.session_id,worldId,characterId,cityId:character.currentCityId,x:12,z:20,heading:0,sequence:3}),error=>error.statusCode===401);

  const currentCountry=world.cities.find(city=>city.id==="city_guangfu").countryId;
  const enrollment={enrollmentId:"enroll_"+characterId+"_food",courseId:"course_food_safety",status:"completed",completedHours:8,enrolledAtWorldTick:0,completedAtWorldTick:0,studyWorldTick:0,studyHoursAtTick:8};
  const retryEnrollment={...enrollment,enrollmentId:"enroll_"+characterId+"_food_retry",status:"cancelled",completedHours:0,cancelledAtWorldTick:0};
  const credential={credentialId:"credential_"+characterId+"_food",certificateId:"cert_food_safety",name:"食品安全操作证",issuerId:"authority_"+currentCountry,issuedAtWorldTick:0,examScore:100,recognizedCountryIds:"all",status:"valid"};
  const profileBody={characterId,educationLevel:"bachelor",courseId:enrollment.courseId,certificateId:credential.certificateId};
  await repository.executeCharacterCommand({
   accountId,characterId,idempotencyKey:"profile-projection-"+suffix.slice(0,12),scope:"integration:profile",requestHash:requestHash(profileBody)
  },previous=>({character:{
   ...previous,educationLevel:"bachelor",
   skills:{...previous.skills,food_safety:{level:100,xp:0},customer_service:{level:100,xp:0}},
   workAuthorizationCountryIds:[...new Set([...(previous.workAuthorizationCountryIds??[]),currentCountry])],
   courseEnrollments:[...(previous.courseEnrollments??[]),enrollment,retryEnrollment],
   certificates:[...(previous.certificates??[]),credential]
  }}));
  const courseRows=await repository.pool.query("SELECT status,completed_hours FROM course_enrollments WHERE account_id=$1 AND character_id=$2",[accountId,characterId]);
  const credentialRows=await repository.pool.query("SELECT status FROM certificate_credentials WHERE account_id=$1 AND character_id=$2",[accountId,characterId]);
  assert.equal(courseRows.rowCount,2);const completedProjection=courseRows.rows.find(row=>row.status==="completed");
  assert.ok(completedProjection);assert.equal(Number(completedProjection.completed_hours),8);assert.equal(credentialRows.rowCount,1);
  await repository.pool.query("UPDATE course_enrollments SET status='enrolled' WHERE enrollment_id=$1",[retryEnrollment.enrollmentId]);
  const drift=await repository.auditCharacterProjections(accountId,characterId);
  assert.equal(drift.consistent,false);assert.ok(drift.drift.some(x=>x.kind==="course_enrollment"&&x.issue==="state_mismatch"));
  const rebuilt=await repository.rebuildCharacterProjections(accountId,characterId,{pruneOrphans:true});
  assert.equal(rebuilt.charactersRebuilt,1);
  const repaired=await repository.auditCharacterProjections(accountId,characterId);
  assert.equal(repaired.consistent,true,JSON.stringify(repaired.drift));
  const removeBody={enrollmentId:retryEnrollment.enrollmentId};
  await repository.executeCharacterCommand({
   accountId,characterId,idempotencyKey:"projection-prune-"+suffix.slice(0,12),scope:"integration:projection:prune",requestHash:requestHash(removeBody)
  },previous=>({character:{...previous,courseEnrollments:previous.courseEnrollments.filter(x=>x.enrollmentId!==retryEnrollment.enrollmentId)}}));
  const remainingCourses=await repository.pool.query("SELECT enrollment_id FROM course_enrollments WHERE account_id=$1 AND character_id=$2",[accountId,characterId]);
  assert.equal(remainingCourses.rowCount,1);
  const prunedAudit=await repository.auditCharacterProjections(accountId,characterId);
  assert.equal(prunedAudit.consistent,true,JSON.stringify(prunedAudit.drift));

  const hireBody={jobId:"job_food_service"};
  const hired=await repository.executeCharacterWorldCommand({
   accountId,characterId,worldId,idempotencyKey:"hire-"+suffix.slice(0,12),scope:"integration:job:accept",requestHash:requestHash(hireBody),status:201
  },(c,w)=>acceptJobOffer(c,hireBody.jobId,w),hashWorldSnapshot);
  const contractId=hired.response.contract.contractId;
  assert.equal(hired.world.jobOpenings.job_food_service,23);
  const contractRows=await repository.pool.query("SELECT status FROM employment_contracts WHERE account_id=$1 AND character_id=$2 AND contract_id=$3",[accountId,characterId,contractId]);
  assert.equal(contractRows.rowCount,1);assert.equal(contractRows.rows[0].status,"active");

  const staleWorld=advanceWorldTick(world,{hours:24}),staleOwner="stale-"+suffix;
  const staleLease=await repository.acquireWorldLease(worldId,staleOwner,30);
  await assert.rejects(()=>repository.commitWorldTick({
   snapshot:staleWorld,snapshotHash:hashWorldSnapshot(staleWorld),ownerId:staleOwner,
   fencingToken:Number(staleLease.fencing_token),expectedPreviousTick:0,expectedPreviousHash:initialHash,events:[]
  }),error=>error.statusCode===409);
  await repository.releaseWorldLease(worldId,staleOwner,Number(staleLease.fencing_token));

  const payrollBody={hours:8},payrollKey="payroll-"+suffix.slice(0,12);
  const payroll=await repository.executeCharacterWorldCommand({
   accountId,characterId,worldId,idempotencyKey:payrollKey,scope:"integration:employment:payroll",requestHash:requestHash(payrollBody)
  },(c,w)=>settleEmploymentShift(c,contractId,payrollBody.hours,w),hashWorldSnapshot);
  let callbackCalled=false;
  const replay=await repository.executeCharacterWorldCommand({
   accountId,characterId,worldId,idempotencyKey:payrollKey,scope:"integration:employment:payroll",requestHash:requestHash(payrollBody)
  },()=>{callbackCalled=true;throw new Error("idempotent replay must not execute mutation");},hashWorldSnapshot);
  assert.equal(callbackCalled,false);assert.deepEqual(replay.response,payroll.response);
  const walletRows=await repository.pool.query("SELECT balance_minor FROM wallet_accounts WHERE account_id=$1 AND character_id=$2",[accountId,characterId]);
  const ledgerRows=await repository.pool.query("SELECT direction,amount_minor,source_type FROM wallet_ledger WHERE account_id=$1 AND character_id=$2",[accountId,characterId]);
  assert.equal(ledgerRows.rowCount,1);assert.equal(ledgerRows.rows[0].direction,"credit");
  assert.equal(ledgerRows.rows[0].source_type,"employment_payroll_settled");
  assert.equal(Number(walletRows.rows[0].balance_minor),payroll.response.character.wallet.balanceMinor);
  const payrollEvents=await repository.pool.query("SELECT event_type FROM world_events WHERE world_id=$1 AND event_type='employment_payroll_settled'",[worldId]);
  assert.equal(payrollEvents.rowCount,1);
  const payrollAccount=await repository.pool.query("SELECT opening_reserve_gcu_minor,reserve_gcu_minor FROM employer_payroll_accounts WHERE world_id=$1 AND employer_id=$2",[worldId,payroll.response.receipt.employerId]);
  const payrollLedger=await repository.pool.query("SELECT direction,amount_gcu_minor,paid_local_minor,currency_id,fx_rate_to_gcu FROM employer_payroll_ledger WHERE world_id=$1 AND employer_id=$2",[worldId,payroll.response.receipt.employerId]);
  assert.equal(payrollAccount.rowCount,1);
  assert.equal(BigInt(payrollAccount.rows[0].reserve_gcu_minor),BigInt(payroll.world.employers.find(x=>x.id===payroll.response.receipt.employerId).payrollReserveGcuMinor));
  assert.equal(payrollLedger.rowCount,1);assert.equal(payrollLedger.rows[0].direction,"debit");
  assert.equal(BigInt(payrollLedger.rows[0].amount_gcu_minor),BigInt(payroll.response.receipt.payrollGcuMinor));
  assert.equal(BigInt(payrollLedger.rows[0].paid_local_minor),BigInt(payroll.response.receipt.paidLocalMinor));
  assert.equal(Number(payrollLedger.rows[0].fx_rate_to_gcu),payroll.response.receipt.fxRateToGcu);
  const payrollAudit=await repository.auditEmployerPayrollProjection(worldId);
  assert.equal(payrollAudit.consistent,true,JSON.stringify(payrollAudit.drift));
  await repository.pool.query("UPDATE employer_payroll_accounts SET reserve_gcu_minor=0 WHERE world_id=$1 AND employer_id=$2",[worldId,payroll.response.receipt.employerId]);
  assert.equal((await repository.auditEmployerPayrollProjection(worldId)).consistent,false);
  await repository.rebuildEmployerPayrollProjection(worldId);
  assert.equal((await repository.auditEmployerPayrollProjection(worldId)).consistent,true);

  const next=await advanceOneWorldTick({repository,worldId,ownerId:"worker-"+suffix,leaseSeconds:30,hours:24});
  assert.equal(next.snapshot.worldTick,1);
  assert.equal(next.snapshot.jobOpenings.job_food_service,23);
  assert.equal(next.snapshot.employers.find(x=>x.id==="employer_food_group").payrollReserveGcuMinor,payroll.world.employers.find(x=>x.id==="employer_food_group").payrollReserveGcuMinor);
  const saved=await repository.getWorldSnapshot(worldId);
  assert.equal(saved.snapshot_hash,hashWorldSnapshot(saved.snapshot));
  const currentWorldRecord=await repository.getWorldSnapshot(worldId);
  await repository.pool.query("UPDATE world_snapshots SET snapshot_hash=$2 WHERE world_id=$1",[worldId,"0".repeat(64)]);
  await assert.rejects(()=>repository.executeCharacterWorldCommand({
   accountId,characterId,worldId,idempotencyKey:"corrupt-world-"+suffix.slice(0,12),scope:"integration:corrupt-world",requestHash:requestHash({}) 
  },(c,w)=>({character:c,world:w,worldEvent:{eventId:"corrupt-test:"+suffix,eventType:"test",payload:{}}}),hashWorldSnapshot),error=>error.statusCode===503);
  await repository.pool.query("UPDATE world_snapshots SET snapshot_hash=$2 WHERE world_id=$1",[worldId,currentWorldRecord.snapshot_hash]);
  const licensed=await repository.executeCharacterWorldCommand({
   accountId,characterId,worldId,idempotencyKey:"business-license-"+suffix.slice(0,12),scope:"integration:business:license",requestHash:requestHash({businessTypeId:"market_stall"})
  },(c,w)=>{
   const updated={...c,businessLicenses:[...(c.businessLicenses??[]),{licenseId:"license_micro_trade",businessTypeId:"market_stall",countryId:c.currentCountryId,issuedAtWorldTick:w.worldTick,status:"valid",feePaidMinor:1,currencyId:c.wallet.currencyId}],wallet:{...c.wallet,balanceMinor:c.wallet.balanceMinor-1}};
   return {character:updated,world:w,worldEvent:{eventId:"business_license_test:"+characterId,eventType:"business_license_issued",payload:{characterId}}};
  },hashWorldSnapshot);
  assert.equal(licensed.response.character.businessLicenses.at(-1).status,"valid");
  const licenseRows=await repository.pool.query("SELECT status,fee_paid_minor FROM business_licenses WHERE account_id=$1 AND character_id=$2",[accountId,characterId]);
  assert.equal(licenseRows.rowCount,1);assert.equal(licenseRows.rows[0].status,"valid");assert.equal(Number(licenseRows.rows[0].fee_paid_minor),1);
  const licenseAudit=await repository.auditCharacterProjections(accountId,characterId);
  assert.equal(licenseAudit.consistent,true,JSON.stringify(licenseAudit.drift));
  const businessBody={businessTypeId:"market_stall"};
  const createdBusiness=await repository.createBusinessAtomic({
   accountId,characterId,worldId,idempotencyKey:"business-create-"+suffix.slice(0,12),scope:"integration:business:create",requestHash:requestHash(businessBody),status:201
  },(c,w)=>{
   const business={businessId:"business_"+characterId+"_test",ownerCharacterId:characterId,businessTypeId:"market_stall",cityId:c.currentCityId,countryId:c.currentCountryId,currencyId:c.wallet.currencyId,status:"active",inventoryUnits:60,unitCostGcuMinor:100,unitPriceGcuMinor:150,dailySalesLimitUnits:30,soldUnitsAtWorldTick:0,salesWorldTick:w.worldTick,ledgerEntries:[]};
   return {character:{...c,wallet:{...c.wallet,balanceMinor:c.wallet.balanceMinor-1000}},business};
  },world);
  const businessId=createdBusiness.response.business.businessId;
  const sale=await repository.executeBusinessWorldCommand({
   accountId,businessId,worldId,idempotencyKey:"business-sale-"+suffix.slice(0,12),scope:"integration:business:sale",eventType:"business_goods_sold",requestHash:requestHash({units:30})
  },(b,w)=>{const sold={...b,inventoryUnits:b.inventoryUnits-30,soldUnitsAtWorldTick:30,salesWorldTick:w.worldTick,ledgerEntries:[...(b.ledgerEntries??[]),{entryId:"sale_test_1",type:"retail_sale",grossRevenueGcuMinor:4500}]};return {business:sold,receipt:{unitsSold:30,worldTick:w.worldTick}};},world);
  assert.equal(sale.response.receipt.worldTick,1);
  const businessSaved=await repository.getBusiness(accountId,businessId);
  assert.equal(businessSaved.soldUnitsAtWorldTick,30);
 }finally{await repository.close();}
});


test("PostgreSQL world leases serialize workers, fence stale owners and recover after simulated process loss",{
 skip:process.env.SANTA_RUN_POSTGRES_INTEGRATION!=="1"
},async()=>{
 const repository=await PostgresRepository.connect({connectionString:process.env.DATABASE_URL});
 const suffix=randomUUID().replace(/-/g,""),worldId="lease-recovery-"+suffix;
 const firstOwner="worker-first-"+suffix,secondOwner="worker-second-"+suffix;
 try{
  await repository.migrate();
  const world=initializeWorld(getWorldSeed());world.worldId=worldId;
  const initialHash=hashWorldSnapshot(world);
  const firstLease=await repository.acquireWorldLease(worldId,firstOwner,5);
  const firstToken=Number(firstLease.fencing_token);
  await repository.initializeWorldSnapshot({snapshot:world,snapshotHash:initialHash,ownerId:firstOwner,fencingToken:firstToken});
  await assert.rejects(()=>repository.acquireWorldLease(worldId,secondOwner,5),error=>error.statusCode===409);
  await repository.pool.query("UPDATE world_leases SET lease_until=NOW()-INTERVAL '1 second' WHERE world_id=$1",[worldId]);
  const secondLease=await repository.acquireWorldLease(worldId,secondOwner,5);
  const secondToken=Number(secondLease.fencing_token);
  assert.ok(secondToken>firstToken,"lease takeover must advance the fencing token");
  await assert.rejects(()=>repository.renewWorldLease(worldId,firstOwner,firstToken,5),error=>error.statusCode===409);
  const staleSnapshot=advanceWorldTick(world,{hours:24});
  await assert.rejects(()=>repository.commitWorldTick({
   snapshot:staleSnapshot,snapshotHash:hashWorldSnapshot(staleSnapshot),ownerId:firstOwner,
   fencingToken:firstToken,expectedPreviousTick:0,expectedPreviousHash:initialHash,events:[]
  }),error=>error.statusCode===409);
  assert.equal(await repository.releaseWorldLease(worldId,firstOwner,firstToken),false,"a stale worker cannot release the successor's lease");
  await repository.renewWorldLease(worldId,secondOwner,secondToken,5);
  const recovered=await advanceOneWorldTick({repository,worldId,ownerId:secondOwner,leaseSeconds:5,hours:24});
  assert.equal(recovered.snapshot.worldTick,1);
  const saved=await repository.getWorldSnapshot(worldId);
  assert.equal(saved.snapshot.worldTick,1);
  assert.equal(saved.snapshot_hash,hashWorldSnapshot(saved.snapshot));
 }finally{await repository.close();}
});
