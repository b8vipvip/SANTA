import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {canonicalJson,hashWorldSnapshot} from "../../packages/world-core/src/serialization.js";
function fail(message,statusCode=400){return Object.assign(new Error(message),{statusCode});}
function assertAccount(accountId){if(typeof accountId!=="string"||!/^[0-9a-f-]{36}$/i.test(accountId))throw fail("valid accountId is required");}
function assertIdempotency(key,scope,hash){if(typeof key!=="string"||key.length<8||key.length>128||typeof scope!=="string"||!scope||typeof hash!=="string"||!/^[0-9a-f]{64}$/i.test(hash))throw fail("valid idempotency key, scope and SHA-256 request hash are required");}
export class PostgresRepository{
 constructor(pool){this.pool=pool;this.isPersistent=true;}
 static async connect({connectionString=process.env.DATABASE_URL,max=20,applicationName="santa-world"}={}){
  if(!connectionString)throw new Error("DATABASE_URL is required for PostgreSQL storage");
  const {Pool}=await import("pg"),pool=new Pool({connectionString,max,application_name:applicationName,statement_timeout:15000,idle_in_transaction_session_timeout:15000});
  const repo=new PostgresRepository(pool);await repo.ping();return repo;
 }
 async ping(){await this.pool.query("SELECT 1");return true;}
 async close(){await this.pool.end();}
 async migrate(){for(const file of ["001_initial_schema.sql","002_world_leases.sql","003_career_projection_lifecycle.sql","004_business_and_payroll_projections.sql","005_character_presence.sql","006_presence_lifecycle_events.sql"]){const sql=await readFile(new URL("./migrations/"+file,import.meta.url),"utf8");await this.pool.query(sql);}return {version:6,applied:true};}
 async transaction(work){const client=await this.pool.connect();try{await client.query("BEGIN");const result=await work(client);await client.query("COMMIT");return result;}catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}}
 async createAccount({accountId=randomUUID(),email,passwordHash}){if(typeof email!=="string"||!email.includes("@")||typeof passwordHash!=="string"||passwordHash.length<20)throw fail("valid email and password hash are required");const r=await this.pool.query("INSERT INTO accounts(account_id,email_normalized,password_hash) VALUES($1,$2,$3) RETURNING account_id,email_normalized,status,created_at",[accountId,email.trim().toLowerCase(),passwordHash]);return r.rows[0];}
 async findAccountByEmail(email){const r=await this.pool.query("SELECT account_id,email_normalized,password_hash,status,created_at FROM accounts WHERE email_normalized=$1",[String(email).trim().toLowerCase()]);return r.rows[0]??null;}
 async createSession({sessionId=randomUUID(),accountId,tokenHash,expiresAt}){assertAccount(accountId);if(typeof tokenHash!=="string"||!/^[0-9a-f]{64}$/i.test(tokenHash))throw fail("session token hash must be SHA-256 hex");const r=await this.pool.query("INSERT INTO account_sessions(session_id,account_id,token_hash,expires_at) VALUES($1,$2,$3,$4) RETURNING session_id,account_id,expires_at",[sessionId,accountId,tokenHash,expiresAt]);return r.rows[0];}
 async findActiveSession(tokenHash){const r=await this.pool.query("SELECT s.session_id,s.account_id,s.expires_at,a.email_normalized,a.status FROM account_sessions s JOIN accounts a USING(account_id) WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>NOW() AND a.status='active'",[tokenHash]);if(r.rowCount)await this.pool.query("UPDATE account_sessions SET last_seen_at=NOW() WHERE session_id=$1",[r.rows[0].session_id]);return r.rows[0]??null;}
 async revokeSession(sessionId,accountId){return this.transaction(async client=>{
  const revoked=await client.query("UPDATE account_sessions SET revoked_at=NOW() WHERE session_id=$1 AND account_id=$2 AND revoked_at IS NULL RETURNING session_id",[sessionId,accountId]);
  if(!revoked.rowCount)return false;
  const active=await client.query("SELECT world_id,account_id,session_id,character_id,city_id,x,z,heading,movement_sequence FROM character_presence WHERE session_id=$1 FOR UPDATE",[sessionId]);
  for(const p of active.rows)await client.query("INSERT INTO character_presence_events(event_id,world_id,account_id,session_id,character_id,city_id,x,z,heading,movement_sequence,event_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'session_ended')",[randomUUID(),p.world_id,p.account_id,p.session_id,p.character_id,p.city_id,p.x,p.z,p.heading,p.movement_sequence]);
  await client.query("DELETE FROM character_presence WHERE session_id=$1",[sessionId]);
  return true;
 });}
 async rotateSession({sessionId,accountId,tokenHash,expiresAt,newSessionId=randomUUID()}){
  assertAccount(accountId);
  if(typeof tokenHash!=="string"||!/^[0-9a-f]{64}$/i.test(tokenHash))throw fail("session token hash must be SHA-256 hex");
  return this.transaction(async client=>{
   const account=await client.query("SELECT status FROM accounts WHERE account_id=$1 FOR SHARE",[accountId]);
   if(!account.rowCount||account.rows[0].status!=="active")return null;
   const revoked=await client.query("UPDATE account_sessions SET revoked_at=NOW() WHERE session_id=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>NOW() RETURNING session_id",[sessionId,accountId]);
   if(!revoked.rowCount)return null;
   const inserted=await client.query("INSERT INTO account_sessions(session_id,account_id,token_hash,expires_at) VALUES($1,$2,$3,$4) RETURNING session_id,account_id,expires_at",[newSessionId,accountId,tokenHash,expiresAt]);
   await client.query("UPDATE character_presence SET session_id=$2 WHERE session_id=$1",[sessionId,newSessionId]);
    return inserted.rows[0];
  });
 }
 async getWorldSnapshot(worldId){const r=await this.pool.query("SELECT world_id,world_version,world_tick,world_time,snapshot,snapshot_hash,updated_at FROM world_snapshots WHERE world_id=$1",[worldId]);return r.rows[0]??null;}
 async initializeWorldSnapshot({snapshot,snapshotHash,ownerId,fencingToken}){
  if(!snapshot?.worldId||snapshot.worldTick!==0||typeof snapshot.worldTime!=="string")throw fail("initial world snapshot must start at tick zero");
  if(typeof snapshotHash!=="string"||!/^[0-9a-f]{64}$/i.test(snapshotHash)||hashWorldSnapshot(snapshot)!==snapshotHash)throw fail("initial world snapshot hash is invalid");
  return this.transaction(async client=>{
   const lease=await client.query("SELECT owner_id,fencing_token FROM world_leases WHERE world_id=$1 AND lease_until>NOW() FOR UPDATE",[snapshot.worldId]);
   if(!lease.rowCount||lease.rows[0].owner_id!==ownerId||Number(lease.rows[0].fencing_token)!==Number(fencingToken))throw fail("world simulation lease is missing or stale",409);
   const existing=await client.query("SELECT world_tick FROM world_snapshots WHERE world_id=$1 FOR UPDATE",[snapshot.worldId]);
   if(existing.rowCount)return {initialized:false,worldTick:Number(existing.rows[0].world_tick)};
   await client.query("INSERT INTO world_snapshots(world_id,world_version,world_tick,world_time,snapshot,snapshot_hash) VALUES($1,$2,0,$3,$4::jsonb,$5)",[snapshot.worldId,snapshot.worldVersion,snapshot.worldTime,JSON.stringify(snapshot),snapshotHash]);
   for(const employer of snapshot.employers??[]){
    if(!employer.id||!Number.isSafeInteger(employer.payrollReserveGcuMinor)||employer.payrollReserveGcuMinor<0)throw fail("invalid initial employer payroll reserve");
    await client.query("INSERT INTO employer_payroll_accounts(world_id,employer_id,opening_reserve_gcu_minor,reserve_gcu_minor) VALUES($1,$2,$3,$3) ON CONFLICT(world_id,employer_id) DO NOTHING",[snapshot.worldId,employer.id,employer.payrollReserveGcuMinor]);
   }
   return {initialized:true,worldTick:0};
  });
 }
 async saveWorldSnapshot(){throw fail("unfenced world snapshot writes are disabled; use initializeWorldSnapshot or commitWorldTick",403);}
 async appendWorldEvent(){throw fail("standalone world event writes are disabled; append events with the snapshot or player command transaction",403);}
 async readIdempotency(client,{accountId,idempotencyKey,scope,requestHash}){const r=await client.query("SELECT scope,request_hash,http_status,response_json FROM idempotency_records WHERE account_id=$1 AND idempotency_key=$2 FOR UPDATE",[accountId,idempotencyKey]);if(!r.rowCount)return null;const p=r.rows[0];if(p.scope!==scope||p.request_hash!==requestHash)throw fail("idempotency key reused with different scope or request",409);return {replayed:true,status:p.http_status,response:p.response_json};}
 async writeIdempotency(client,{accountId,idempotencyKey,scope,requestHash,status=200,response}){await client.query("INSERT INTO idempotency_records(account_id,idempotency_key,scope,request_hash,http_status,response_json) VALUES($1,$2,$3,$4,$5,$6::jsonb)",[accountId,idempotencyKey,scope,requestHash,status,JSON.stringify(response)]);}
 async listCharacters(accountId){
  assertAccount(accountId);
  const r=await this.pool.query("SELECT state FROM characters WHERE account_id=$1 ORDER BY slot",[accountId]);
  return r.rows.map(x=>x.state);
 }
 async getCharacter(accountId,characterId){
  assertAccount(accountId);
  const r=await this.pool.query("SELECT state FROM characters WHERE account_id=$1 AND character_id=$2",[accountId,characterId]);
  return r.rows[0]?.state??null;
 }
 
 async updateCharacterPresence(input){
  const {accountId,sessionId,worldId,characterId,cityId,x,z,heading,sequence}=input;
  assertAccount(accountId);
  if(typeof sessionId!=="string"||!sessionId)throw fail("valid sessionId is required");
  return this.transaction(async client=>{
   const activeSession=await client.query("SELECT session_id FROM account_sessions WHERE session_id=$1 AND account_id=$2 AND revoked_at IS NULL AND expires_at>NOW() FOR SHARE",[sessionId,accountId]);
   if(!activeSession.rowCount)throw fail("active session is required",401);
   const character=await client.query("SELECT current_city_id,world_id,state FROM characters WHERE account_id=$1 AND character_id=$2 FOR UPDATE",[accountId,characterId]);
   if(!character.rowCount)throw fail("character not found",404);
   if(character.rows[0].world_id!==worldId||character.rows[0].current_city_id!==cityId)throw fail("character is not currently in this city",409);
   const previousResult=await client.query("SELECT session_id,city_id,x,z,heading,movement_sequence,last_seen_at,expires_at>NOW() AS is_active,GREATEST(0,EXTRACT(EPOCH FROM (NOW()-last_seen_at))) AS elapsed_seconds FROM character_presence WHERE world_id=$1 AND character_id=$2 FOR UPDATE",[worldId,characterId]);
   const previous=previousResult.rows[0],previousActive=!!previous&&previous.is_active;
   if(previousActive&&previous.session_id!==sessionId)throw fail("character is active in another session",409);
   if(previous&&previous.session_id===sessionId){
    if(sequence<=Number(previous.movement_sequence))return {accepted:false,stale:true,presence:{characterId,cityId:previous.city_id,x:Number(previous.x),z:Number(previous.z),heading:Number(previous.heading),sequence:Number(previous.movement_sequence),lastSeenAt:new Date(previous.last_seen_at).toISOString()}};
    if(previousActive&&previous.city_id===cityId){
     const elapsed=Math.max(0.1,Number(previous.elapsed_seconds)||0.1);
     if(Math.hypot(x-Number(previous.x),z-Number(previous.z))>2+12*elapsed)throw fail("movement speed limit exceeded",409);
    }
   }
   const isNewLease=!previousActive||previous.session_id!==sessionId||previous.city_id!==cityId;
   const saved=await client.query("INSERT INTO character_presence(world_id,character_id,account_id,session_id,city_id,x,z,heading,movement_sequence,last_seen_at,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW(),NOW()+INTERVAL '15 seconds') ON CONFLICT(world_id,character_id) DO UPDATE SET account_id=EXCLUDED.account_id,session_id=EXCLUDED.session_id,city_id=EXCLUDED.city_id,x=EXCLUDED.x,z=EXCLUDED.z,heading=EXCLUDED.heading,movement_sequence=EXCLUDED.movement_sequence,last_seen_at=EXCLUDED.last_seen_at,expires_at=EXCLUDED.expires_at RETURNING last_seen_at",[worldId,characterId,accountId,sessionId,cityId,x,z,heading,sequence]);
   const lastSeenAt=new Date(saved.rows[0].last_seen_at).toISOString();
   if(isNewLease)await client.query("INSERT INTO character_presence_events(event_id,world_id,account_id,session_id,character_id,city_id,x,z,heading,movement_sequence,event_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'entered_city')",[randomUUID(),worldId,accountId,sessionId,characterId,cityId,x,z,heading,sequence]);
   return {accepted:true,presence:{characterId,displayName:character.rows[0].state?.displayName??"",appearance:character.rows[0].state?.appearance??null,appearanceVersion:character.rows[0].state?.appearanceVersion??1,cityId,x,z,heading,sequence,lastSeenAt}};
  });
 }
 async listCityPresence({worldId,cityId,excludeCharacterId=null,limit=100}){
  const r=await this.pool.query("SELECT p.character_id,p.city_id,p.x,p.z,p.heading,p.movement_sequence,p.last_seen_at,c.state->>'displayName' AS display_name,c.state->'appearance' AS appearance,COALESCE((c.state->>'appearanceVersion')::integer,1) AS appearance_version FROM character_presence p JOIN characters c ON c.account_id=p.account_id AND c.character_id=p.character_id JOIN account_sessions s ON s.session_id=p.session_id AND s.account_id=p.account_id WHERE p.world_id=$1 AND p.city_id=$2 AND p.expires_at>NOW() AND s.revoked_at IS NULL AND s.expires_at>NOW() AND ($3::text IS NULL OR p.character_id<>$3) ORDER BY p.last_seen_at DESC LIMIT $4",[worldId,cityId,excludeCharacterId,Math.max(1,Math.min(100,limit))]);
  return {items:r.rows.map(row=>({characterId:row.character_id,displayName:row.display_name??"",appearance:row.appearance??null,appearanceVersion:Number(row.appearance_version??1),cityId:row.city_id,x:Number(row.x),z:Number(row.z),heading:Number(row.heading),sequence:Number(row.movement_sequence),lastSeenAt:new Date(row.last_seen_at).toISOString()}))};
 }
async createCharacter({accountId,character,idempotencyKey,scope="character:create",requestHash,status=201}){assertAccount(accountId);assertIdempotency(idempotencyKey,scope,requestHash);return this.transaction(async client=>{
  const prior=await this.readIdempotency(client,{accountId,idempotencyKey,scope,requestHash});if(prior)return prior;
  const account=await client.query("SELECT account_id FROM accounts WHERE account_id=$1 AND status='active' FOR UPDATE",[accountId]);if(!account.rowCount)throw fail("account is not active",403);
  const s=await client.query("SELECT COALESCE(MAX(slot),0)+1 AS next_slot FROM characters WHERE account_id=$1",[accountId]),slot=Number(s.rows[0].next_slot);if(slot>5)throw fail("account character limit of five reached",409);
  await client.query("INSERT INTO characters(character_id,account_id,slot,world_id,age_at_creation,birthplace_city_id,birthplace_country_id,current_city_id,current_country_id,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)",[character.characterId,accountId,slot,character.worldId??"santa-world-v1",character.ageAtCreation,character.birthplaceCityId,character.birthplaceCountryId,character.currentCityId,character.currentCountryId,JSON.stringify(character)]);
  await client.query("INSERT INTO wallet_accounts(account_id,character_id,currency_id,balance_minor) VALUES($1,$2,$3,$4)",[accountId,character.characterId,character.wallet.currencyId,character.wallet.balanceMinor]);
  const response={character,slot};await this.writeIdempotency(client,{accountId,idempotencyKey,scope,requestHash,status,response});return {replayed:false,status,response};
 });}
 async syncCharacterProjections(client,accountId,characterId,character,{pruneOrphans=false}={}){
  const courses=character.courseEnrollments??[],certificates=character.certificates??[],contracts=character.employmentContracts??[],licenses=character.businessLicenses??[];
  const validateIds=(items,kind,idProperty)=>{
   if(!Array.isArray(items))throw fail("invalid "+kind+" projection collection",409);
   const seen=new Set();
   for(const item of items){
    if(!item||typeof item!=="object"||Array.isArray(item))throw fail("invalid "+kind+" projection record",409);
    const id=item[idProperty];
    if(typeof id!=="string"||!id.trim())throw fail("invalid "+kind+" projection identifier",409);
    if(seen.has(id))throw fail("duplicate "+kind+" projection identifier",409);
    seen.add(id);
   }
  };
  validateIds(courses,"course enrollment","enrollmentId");
  validateIds(certificates,"certificate credential","credentialId");
  validateIds(contracts,"employment contract","contractId");
  if(!Array.isArray(licenses))throw fail("invalid business license projection collection",409);
  const seenLicenses=new Set();
  for(const license of licenses){
   if(!license||typeof license!=="object"||Array.isArray(license)||typeof license.licenseId!=="string"||!license.licenseId.trim()||typeof license.countryId!=="string"||!license.countryId.trim())throw fail("invalid business license projection record",409);
   const key=license.licenseId+":"+license.countryId;if(seenLicenses.has(key))throw fail("duplicate business license projection",409);seenLicenses.add(key);
   if(!license.businessTypeId||!["valid","expired","revoked"].includes(license.status)||!Number.isInteger(license.issuedAtWorldTick)||license.issuedAtWorldTick<0||!Number.isSafeInteger(license.feePaidMinor)||license.feePaidMinor<0||typeof license.currencyId!=="string")throw fail("invalid business license projection",409);
  }
  for(const enrollment of courses){
   if(!enrollment.courseId||!["enrolled","completed","cancelled"].includes(enrollment.status)||!Number.isFinite(enrollment.completedHours??0)||(enrollment.completedHours??0)<0)throw fail("invalid course enrollment projection",409);
   const saved=await client.query("INSERT INTO course_enrollments(enrollment_id,account_id,character_id,course_id,status,completed_hours,state) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT(enrollment_id) DO UPDATE SET status=EXCLUDED.status,completed_hours=EXCLUDED.completed_hours,state=EXCLUDED.state,updated_at=NOW() WHERE course_enrollments.account_id=EXCLUDED.account_id AND course_enrollments.character_id=EXCLUDED.character_id AND course_enrollments.course_id=EXCLUDED.course_id RETURNING enrollment_id",[enrollment.enrollmentId,accountId,characterId,enrollment.courseId,enrollment.status,enrollment.completedHours??0,JSON.stringify(enrollment)]);
   if(saved.rowCount!==1)throw fail("course enrollment ownership or identity conflict",409);
  }
  for(const credential of certificates){
   if(!credential.certificateId||!["valid","expired","revoked"].includes(credential.status)||!Number.isInteger(credential.issuedAtWorldTick)||credential.issuedAtWorldTick<0)throw fail("invalid certificate credential projection",409);
   const saved=await client.query("INSERT INTO certificate_credentials(credential_id,account_id,character_id,certificate_id,status,issued_at_world_tick,state) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT(credential_id) DO UPDATE SET status=EXCLUDED.status,state=EXCLUDED.state WHERE certificate_credentials.account_id=EXCLUDED.account_id AND certificate_credentials.character_id=EXCLUDED.character_id AND certificate_credentials.certificate_id=EXCLUDED.certificate_id RETURNING credential_id",[credential.credentialId,accountId,characterId,credential.certificateId,credential.status,credential.issuedAtWorldTick,JSON.stringify(credential)]);
   if(saved.rowCount!==1)throw fail("certificate credential ownership or identity conflict",409);
  }
  for(const contract of contracts){
   if(!contract.jobId||!contract.employerId||!contract.cityId||!["active","ended","suspended"].includes(contract.status))throw fail("invalid employment contract projection",409);
   const saved=await client.query("INSERT INTO employment_contracts(contract_id,account_id,character_id,job_id,employer_id,city_id,status,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT(contract_id) DO UPDATE SET status=EXCLUDED.status,state=EXCLUDED.state WHERE employment_contracts.account_id=EXCLUDED.account_id AND employment_contracts.character_id=EXCLUDED.character_id AND employment_contracts.job_id=EXCLUDED.job_id RETURNING contract_id",[contract.contractId,accountId,characterId,contract.jobId,contract.employerId,contract.cityId,contract.status,JSON.stringify(contract)]);
   if(saved.rowCount!==1)throw fail("employment contract ownership or identity conflict",409);
  }
  for(const license of licenses){
   const saved=await client.query("INSERT INTO business_licenses(account_id,character_id,license_id,country_id,business_type_id,status,issued_at_world_tick,fee_paid_minor,currency_id,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) ON CONFLICT(account_id,character_id,license_id,country_id) DO UPDATE SET business_type_id=EXCLUDED.business_type_id,status=EXCLUDED.status,issued_at_world_tick=EXCLUDED.issued_at_world_tick,fee_paid_minor=EXCLUDED.fee_paid_minor,currency_id=EXCLUDED.currency_id,state=EXCLUDED.state,updated_at=NOW() RETURNING license_id",[accountId,characterId,license.licenseId,license.countryId,license.businessTypeId,license.status,license.issuedAtWorldTick,license.feePaidMinor,license.currencyId,JSON.stringify(license)]);
   if(saved.rowCount!==1)throw fail("business license ownership or identity conflict",409);
  }
  let orphansPruned=0;
  if(pruneOrphans){
   for(const [table,column,ids] of [["course_enrollments","enrollment_id",courses.map(x=>x.enrollmentId)],["certificate_credentials","credential_id",certificates.map(x=>x.credentialId)],["employment_contracts","contract_id",contracts.map(x=>x.contractId)]]){
    const removed=await client.query("DELETE FROM "+table+" WHERE account_id=$1 AND character_id=$2 AND NOT ("+column+"=ANY($3::text[]))",[accountId,characterId,ids]);
    orphansPruned+=removed.rowCount;
   }
   const licenseIds=licenses.map(x=>x.licenseId+":"+x.countryId);
   const removed=await client.query("DELETE FROM business_licenses WHERE account_id=$1 AND character_id=$2 AND NOT ((license_id || ':' || country_id)=ANY($3::text[]))",[accountId,characterId,licenseIds]);
   orphansPruned+=removed.rowCount;
  }
  return {orphansPruned};
 }
 async auditCharacterProjections(accountId,characterId=null){
  assertAccount(accountId);
  const characters=await this.pool.query("SELECT character_id,state FROM characters WHERE account_id=$1 AND ($2::text IS NULL OR character_id=$2) ORDER BY slot",[accountId,characterId]);
  const drift=[];
  const definitions=[
   {kind:"course_enrollment",property:"courseEnrollments",idProperty:"enrollmentId",table:"course_enrollments",idColumn:"enrollment_id"},
   {kind:"certificate_credential",property:"certificates",idProperty:"credentialId",table:"certificate_credentials",idColumn:"credential_id"},
   {kind:"employment_contract",property:"employmentContracts",idProperty:"contractId",table:"employment_contracts",idColumn:"contract_id"},
   {kind:"business_license",property:"businessLicenses",idProperty:"licenseId",table:"business_licenses",idColumn:"license_id",itemKey:item=>item.licenseId+":"+item.countryId,rowKey:row=>row.license_id+":"+row.country_id}
  ];
  for(const character of characters.rows){
   for(const definition of definitions){
    const raw=character.state?.[definition.property];
    const expected=raw==null?[]:Array.isArray(raw)?raw:[];
    if(raw!=null&&!Array.isArray(raw))drift.push({characterId:character.character_id,kind:definition.kind,issue:"invalid_source_collection"});
    const selectColumns=definition.kind==="business_license"?"license_id,country_id,status,state":definition.idColumn+",status,state";
    const rows=await this.pool.query("SELECT "+selectColumns+" FROM "+definition.table+" WHERE account_id=$1 AND character_id=$2",[accountId,character.character_id]);
    const normalized=new Map(rows.rows.map(row=>[definition.rowKey?definition.rowKey(row):row[definition.idColumn],row])),seen=new Set();
    for(const item of expected){
     if(!item||typeof item!=="object"||Array.isArray(item)){drift.push({characterId:character.character_id,kind:definition.kind,issue:"invalid_source_record"});continue;}
     const id=definition.itemKey?definition.itemKey(item):item[definition.idProperty];
     if(typeof id!=="string"||!id.trim()){drift.push({characterId:character.character_id,kind:definition.kind,issue:"missing_source_id"});continue;}
     if(seen.has(id)){drift.push({characterId:character.character_id,kind:definition.kind,id,issue:"duplicate_source_id"});continue;}
     seen.add(id);
     const row=normalized.get(id);
     if(!row){drift.push({characterId:character.character_id,kind:definition.kind,id,issue:"missing_projection"});continue;}
     normalized.delete(id);
     if(row.status!==item.status||canonicalJson(row.state)!==canonicalJson(item))drift.push({characterId:character.character_id,kind:definition.kind,id,issue:"state_mismatch"});
    }
    for(const id of normalized.keys())drift.push({characterId:character.character_id,kind:definition.kind,id,issue:"orphan_projection"});
   }
  }
  return {accountId,charactersChecked:characters.rowCount,consistent:drift.length===0,drift};
 }
 async rebuildCharacterProjections(accountId,characterId=null,{pruneOrphans=false}={}){
  assertAccount(accountId);
  return this.transaction(async client=>{
   const characters=await client.query("SELECT character_id,state FROM characters WHERE account_id=$1 AND ($2::text IS NULL OR character_id=$2) ORDER BY slot FOR UPDATE",[accountId,characterId]);
   let projectionsWritten=0,orphansPruned=0;
   for(const character of characters.rows){
    const state=character.state,id=character.character_id;
    const sync=await this.syncCharacterProjections(client,accountId,id,state,{pruneOrphans});
    projectionsWritten+=(state.courseEnrollments??[]).length+(state.certificates??[]).length+(state.employmentContracts??[]).length+(state.businessLicenses??[]).length;
    orphansPruned+=sync.orphansPruned;
   }
   return {accountId,charactersRebuilt:characters.rowCount,projectionsWritten,orphansPruned,prunedOrphans:pruneOrphans};
  });
 }
 async assertEmployerPayrollProjection(client,worldId,snapshot){
  for(const employer of snapshot.employers??[]){
   if(!employer.id||!Number.isSafeInteger(employer.payrollReserveGcuMinor)||employer.payrollReserveGcuMinor<0)throw fail("invalid employer payroll reserve in world snapshot",503);
   const row=await client.query("SELECT reserve_gcu_minor FROM employer_payroll_accounts WHERE world_id=$1 AND employer_id=$2 FOR UPDATE",[worldId,employer.id]);
   if(!row.rowCount||BigInt(row.rows[0].reserve_gcu_minor)!==BigInt(employer.payrollReserveGcuMinor))throw fail("employer payroll projection does not match world snapshot",409);
  }
 }
 async syncEmployerPayrollAccounts(client,worldId,previousWorld,nextWorld,worldEvent,{accountId,characterId,idempotencyKey}){
  const before=new Map((previousWorld.employers??[]).map(x=>[x.id,x])),after=new Map((nextWorld.employers??[]).map(x=>[x.id,x]));
  if(before.size!==after.size||[...before.keys()].some(id=>!after.has(id)))throw fail("world command cannot change employer registry",409);
  await this.assertEmployerPayrollProjection(client,worldId,previousWorld);
  let payrollEventMatched=false;
  for(const [employerId,next] of after){
   const previous=before.get(employerId);
   if(!Number.isSafeInteger(next.payrollReserveGcuMinor)||next.payrollReserveGcuMinor<0)throw fail("invalid employer payroll reserve",409);
   const delta=previous.payrollReserveGcuMinor-next.payrollReserveGcuMinor;
   if(delta===0)continue;
   if(delta<0)throw fail("employer payroll reserve cannot increase without a funding command",409);
   const payload=worldEvent?.payload??{};
   if(worldEvent?.eventType!=="employment_payroll_settled"||payload.employerId!==employerId||payload.characterId!==characterId||!payload.contractId||payload.payrollGcuMinor!==delta||!Number.isSafeInteger(payload.paidLocalMinor)||payload.paidLocalMinor<=0||typeof payload.currencyId!=="string"||!Number.isFinite(payload.fxRateToGcu)||payload.fxRateToGcu<=0)throw fail("employer reserve reduction does not match a valid payroll event",409);
   const updated=await client.query("UPDATE employer_payroll_accounts SET reserve_gcu_minor=$3,updated_at=NOW() WHERE world_id=$1 AND employer_id=$2 AND reserve_gcu_minor=$4",[worldId,employerId,next.payrollReserveGcuMinor,previous.payrollReserveGcuMinor]);
   if(updated.rowCount!==1)throw fail("employer payroll reserve compare-and-swap conflict",409);
   await client.query("INSERT INTO employer_payroll_ledger(world_id,event_id,employer_id,account_id,character_id,contract_id,world_tick,direction,amount_gcu_minor,paid_local_minor,currency_id,fx_rate_to_gcu,idempotency_key,payload) VALUES($1,$2,$3,$4,$5,$6,$7,'debit',$8,$9,$10,$11,$12,$13::jsonb)",[worldId,worldEvent.eventId,employerId,accountId,characterId,payload.contractId,previousWorld.worldTick,delta,payload.paidLocalMinor,payload.currencyId,String(payload.fxRateToGcu),idempotencyKey,JSON.stringify(payload)]);
   payrollEventMatched=true;
  }
  if(worldEvent?.eventType==="employment_payroll_settled"&&!payrollEventMatched)throw fail("payroll event did not change an employer reserve",409);
 }
 async auditEmployerPayrollProjection(worldId){
  return this.transaction(async client=>{
   const saved=await client.query("SELECT snapshot,snapshot_hash FROM world_snapshots WHERE world_id=$1 FOR SHARE",[worldId]);
   if(!saved.rowCount)throw fail("world snapshot not found",404);
   if(hashWorldSnapshot(saved.rows[0].snapshot)!==String(saved.rows[0].snapshot_hash).trim())throw fail("world snapshot integrity check failed",503);
   const rows=await client.query("SELECT a.employer_id,a.opening_reserve_gcu_minor,a.reserve_gcu_minor,COALESCE(SUM(CASE WHEN l.direction='credit' THEN l.amount_gcu_minor ELSE -l.amount_gcu_minor END),0)::text AS ledger_delta FROM employer_payroll_accounts a LEFT JOIN employer_payroll_ledger l ON l.world_id=a.world_id AND l.employer_id=a.employer_id WHERE a.world_id=$1 GROUP BY a.world_id,a.employer_id,a.opening_reserve_gcu_minor,a.reserve_gcu_minor",[worldId]);
   const projected=new Map(rows.rows.map(row=>[row.employer_id,row])),expected=new Map((saved.rows[0].snapshot.employers??[]).map(x=>[x.id,x.payrollReserveGcuMinor])),drift=[];
   for(const [id,reserve] of expected){
    const row=projected.get(id);
    if(!row){drift.push({employerId:id,issue:"missing_projection"});continue;}
    const ledgerBalance=BigInt(row.opening_reserve_gcu_minor)+BigInt(row.ledger_delta);
    if(BigInt(row.reserve_gcu_minor)!==BigInt(reserve))drift.push({employerId:id,issue:"snapshot_mismatch"});
    if(ledgerBalance!==BigInt(row.reserve_gcu_minor))drift.push({employerId:id,issue:"ledger_mismatch"});
    projected.delete(id);
   }
   for(const id of projected.keys())drift.push({employerId:id,issue:"orphan_projection"});
   return {worldId,employersChecked:expected.size,consistent:drift.length===0,drift};
  });
 }
 async rebuildEmployerPayrollProjection(worldId){
  return this.transaction(async client=>{
   const saved=await client.query("SELECT snapshot,snapshot_hash FROM world_snapshots WHERE world_id=$1 FOR UPDATE",[worldId]);
   if(!saved.rowCount)throw fail("world snapshot not found",404);
   if(hashWorldSnapshot(saved.rows[0].snapshot)!==String(saved.rows[0].snapshot_hash).trim())throw fail("world snapshot integrity check failed",503);
   let rowsWritten=0;
   for(const employer of saved.rows[0].snapshot.employers??[]){
    if(!employer.id||!Number.isSafeInteger(employer.payrollReserveGcuMinor)||employer.payrollReserveGcuMinor<0)throw fail("invalid employer payroll reserve",503);
    await client.query("INSERT INTO employer_payroll_accounts(world_id,employer_id,opening_reserve_gcu_minor,reserve_gcu_minor) VALUES($1,$2,$3,$3) ON CONFLICT(world_id,employer_id) DO UPDATE SET reserve_gcu_minor=EXCLUDED.reserve_gcu_minor,updated_at=NOW()",[worldId,employer.id,employer.payrollReserveGcuMinor]);
    rowsWritten++;
   }
   return {worldId,rowsWritten};
  });
 }
 async executeCharacterCommand({accountId,characterId,idempotencyKey,scope,requestHash,status=200},mutate){assertAccount(accountId);assertIdempotency(idempotencyKey,scope,requestHash);return this.transaction(async client=>{
  const prior=await this.readIdempotency(client,{accountId,idempotencyKey,scope,requestHash});if(prior)return prior;
  const r=await client.query("SELECT state FROM characters WHERE account_id=$1 AND character_id=$2 FOR UPDATE",[accountId,characterId]);if(!r.rowCount)throw fail("character not found",404);
  const previous=r.rows[0].state,result=await mutate(structuredClone(previous)),next=result?.character??result;
  if(!next||next.characterId!==characterId)throw fail("character command returned invalid state",500);
  if(previous.wallet.currencyId!==next.wallet.currencyId)throw fail("wallet currency changes require a dedicated FX transfer command",409);
  if(!Number.isSafeInteger(next.wallet.balanceMinor)||next.wallet.balanceMinor<0)throw fail("invalid character wallet balance",409);
  await client.query("UPDATE characters SET age_at_creation=$3,birthplace_city_id=$4,birthplace_country_id=$5,current_city_id=$6,current_country_id=$7,state=$8::jsonb,version=version+1,updated_at=NOW() WHERE account_id=$1 AND character_id=$2",[accountId,characterId,next.ageAtCreation,next.birthplaceCityId,next.birthplaceCountryId,next.currentCityId,next.currentCountryId,JSON.stringify(next)]);
  await this.syncCharacterProjections(client,accountId,characterId,next,{pruneOrphans:true});
  const delta=next.wallet.balanceMinor-previous.wallet.balanceMinor;
  if(delta!==0){const wallet=await client.query("UPDATE wallet_accounts SET balance_minor=$4,updated_at=NOW() WHERE account_id=$1 AND character_id=$2 AND currency_id=$3",[accountId,characterId,next.wallet.currencyId,next.wallet.balanceMinor]);if(wallet.rowCount!==1)throw fail("character wallet account is missing",409);await client.query("INSERT INTO wallet_ledger(transaction_id,account_id,character_id,currency_id,amount_minor,direction,reason,source_type,source_id,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[randomUUID(),accountId,characterId,next.wallet.currencyId,Math.abs(delta),delta>0?"credit":"debit",scope,scope,idempotencyKey,idempotencyKey]);}
  await this.writeIdempotency(client,{accountId,idempotencyKey,scope,requestHash,status,response:result});return {replayed:false,status,response:result};
 });}
 async executeCharacterWorldCommand({accountId,characterId,worldId,idempotencyKey,scope,requestHash,status=200},mutate,hashSnapshot){
  assertAccount(accountId);assertIdempotency(idempotencyKey,scope,requestHash);
  if(typeof hashSnapshot!=="function")throw fail("world snapshot hash function is required");
  return this.transaction(async client=>{
   const prior=await this.readIdempotency(client,{accountId,idempotencyKey,scope,requestHash});if(prior)return prior;
   const characterResult=await client.query("SELECT state FROM characters WHERE account_id=$1 AND character_id=$2 FOR UPDATE",[accountId,characterId]);
   if(!characterResult.rowCount)throw fail("character not found",404);
   const worldResult=await client.query("SELECT world_tick,snapshot,snapshot_hash FROM world_snapshots WHERE world_id=$1 FOR UPDATE",[worldId]);
   if(!worldResult.rowCount)throw fail("world snapshot is not initialized",503);
   const previous=characterResult.rows[0].state,previousWorld=worldResult.rows[0].snapshot;
   if(Number(worldResult.rows[0].world_tick)!==Number(previousWorld.worldTick))throw fail("world snapshot tick is inconsistent",409);
   if(hashSnapshot(previousWorld)!==String(worldResult.rows[0].snapshot_hash).trim())throw fail("world snapshot integrity check failed",503);
   const result=await mutate(structuredClone(previous),structuredClone(previousWorld));
   const {world:nextWorld,worldEvent,...response}=result??{},next=response.character;
   if(!next||next.characterId!==characterId||!nextWorld||nextWorld.worldId!==worldId||nextWorld.worldTick!==previousWorld.worldTick)throw fail("world command returned invalid state",500);
   if(previous.wallet.currencyId!==next.wallet.currencyId||!Number.isSafeInteger(next.wallet.balanceMinor)||next.wallet.balanceMinor<0)throw fail("invalid world command wallet result",409);
   await client.query("UPDATE characters SET age_at_creation=$3,birthplace_city_id=$4,birthplace_country_id=$5,current_city_id=$6,current_country_id=$7,state=$8::jsonb,version=version+1,updated_at=NOW() WHERE account_id=$1 AND character_id=$2",[accountId,characterId,next.ageAtCreation,next.birthplaceCityId,next.birthplaceCountryId,next.currentCityId,next.currentCountryId,JSON.stringify(next)]);
   await this.syncCharacterProjections(client,accountId,characterId,next,{pruneOrphans:true});
   await this.syncEmployerPayrollAccounts(client,worldId,previousWorld,nextWorld,worldEvent,{accountId,characterId,idempotencyKey});
   const delta=next.wallet.balanceMinor-previous.wallet.balanceMinor;
   if(delta!==0){
    const wallet=await client.query("UPDATE wallet_accounts SET balance_minor=$4,updated_at=NOW() WHERE account_id=$1 AND character_id=$2 AND currency_id=$3",[accountId,characterId,next.wallet.currencyId,next.wallet.balanceMinor]);
    if(wallet.rowCount!==1)throw fail("character wallet account is missing",409);
    await client.query("INSERT INTO wallet_ledger(transaction_id,account_id,character_id,currency_id,amount_minor,direction,reason,source_type,source_id,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[randomUUID(),accountId,characterId,next.wallet.currencyId,Math.abs(delta),delta>0?"credit":"debit",scope,worldEvent?.eventType??"world_command",worldEvent?.eventId??scope,idempotencyKey]);
   }
   if(!worldEvent?.eventId||!worldEvent?.eventType)throw fail("world command must provide an auditable event",500);
   const snapshotHash=hashSnapshot(nextWorld);
   if(typeof snapshotHash!=="string"||!/^[0-9a-f]{64}$/i.test(snapshotHash))throw fail("world snapshot hash must be SHA-256 hex");
   const updated=await client.query("UPDATE world_snapshots SET snapshot=$2::jsonb,snapshot_hash=$3,updated_at=NOW() WHERE world_id=$1 AND world_tick=$4 AND snapshot_hash=$5 RETURNING world_tick",[worldId,JSON.stringify(nextWorld),snapshotHash,previousWorld.worldTick,worldResult.rows[0].snapshot_hash]);
   if(updated.rowCount!==1)throw fail("world snapshot compare-and-swap conflict",409);
   await client.query("INSERT INTO world_events(world_id,event_id,world_tick,event_type,payload) VALUES($1,$2,$3,$4,$5::jsonb)",[worldId,worldEvent.eventId,previousWorld.worldTick,worldEvent.eventType,JSON.stringify(worldEvent.payload??{})]);
   await this.writeIdempotency(client,{accountId,idempotencyKey,scope,requestHash,status,response});
   return {replayed:false,status,response,world:nextWorld};
  });
 }
 async saveBusiness({accountId,business}){assertAccount(accountId);const r=await this.pool.query("INSERT INTO businesses(business_id,account_id,owner_character_id,city_id,country_id,currency_id,status,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT(business_id) DO UPDATE SET status=EXCLUDED.status,state=EXCLUDED.state,version=businesses.version+1,updated_at=NOW() WHERE businesses.account_id=EXCLUDED.account_id RETURNING business_id,version",[business.businessId,accountId,business.ownerCharacterId,business.cityId,business.countryId,business.currencyId,business.status,JSON.stringify(business)]);if(!r.rowCount)throw fail("business ownership conflict",409);return r.rows[0];}
 async getBusiness(accountId,businessId){assertAccount(accountId);const r=await this.pool.query("SELECT state FROM businesses WHERE account_id=$1 AND business_id=$2",[accountId,businessId]);return r.rows[0]?.state??null;}
 async listBusinesses(accountId,characterId){assertAccount(accountId);const r=await this.pool.query("SELECT state FROM businesses WHERE account_id=$1 AND ($2::text IS NULL OR owner_character_id=$2) ORDER BY created_at",[accountId,characterId??null]);return r.rows.map(x=>x.state);}
 async acquireWorldLease(worldId,ownerId,leaseSeconds=30){
  if(!worldId||!ownerId||!Number.isInteger(leaseSeconds)||leaseSeconds<5||leaseSeconds>120)throw fail("invalid world lease request");
  const r=await this.pool.query("INSERT INTO world_leases(world_id,owner_id,lease_until,fencing_token) VALUES($1,$2,NOW()+($3 * INTERVAL '1 second'),1) ON CONFLICT(world_id) DO UPDATE SET owner_id=EXCLUDED.owner_id,lease_until=EXCLUDED.lease_until,fencing_token=world_leases.fencing_token+1 WHERE world_leases.lease_until<NOW() OR world_leases.owner_id=EXCLUDED.owner_id RETURNING owner_id,lease_until,fencing_token",[worldId,ownerId,leaseSeconds]);
  if(!r.rowCount)throw fail("world simulation lease is held by another worker",409);
  return r.rows[0];
 }
 async renewWorldLease(worldId,ownerId,fencingToken,leaseSeconds=30){
  const r=await this.pool.query("UPDATE world_leases SET lease_until=NOW()+($4 * INTERVAL '1 second') WHERE world_id=$1 AND owner_id=$2 AND fencing_token=$3 AND lease_until>NOW() RETURNING lease_until,fencing_token",[worldId,ownerId,fencingToken,leaseSeconds]);
  if(!r.rowCount)throw fail("world lease expired or fencing token is stale",409);
  return r.rows[0];
 }
 async releaseWorldLease(worldId,ownerId,fencingToken){
  const r=await this.pool.query("UPDATE world_leases SET lease_until=NOW() WHERE world_id=$1 AND owner_id=$2 AND fencing_token=$3",[worldId,ownerId,fencingToken]);
  return r.rowCount===1;
 }
 async commitWorldTick({snapshot,snapshotHash,ownerId,fencingToken,expectedPreviousTick,expectedPreviousHash,events=[]}){
  if(!snapshot?.worldId||!Number.isInteger(expectedPreviousTick)||snapshot.worldTick!==expectedPreviousTick+1)throw fail("world tick must advance exactly one step");
  if(typeof snapshotHash!=="string"||!/^[0-9a-f]{64}$/i.test(snapshotHash)||hashWorldSnapshot(snapshot)!==snapshotHash||typeof expectedPreviousHash!=="string"||!/^[0-9a-f]{64}$/i.test(expectedPreviousHash))throw fail("snapshot hashes must be valid SHA-256 digests");
  return this.transaction(async client=>{
   const lease=await client.query("SELECT owner_id,fencing_token FROM world_leases WHERE world_id=$1 AND lease_until>NOW() FOR UPDATE",[snapshot.worldId]);
   if(!lease.rowCount||lease.rows[0].owner_id!==ownerId||Number(lease.rows[0].fencing_token)!==Number(fencingToken))throw fail("world simulation lease is missing or stale",409);
   const current=await client.query("SELECT world_tick,snapshot_hash,snapshot FROM world_snapshots WHERE world_id=$1 FOR UPDATE",[snapshot.worldId]);
   const currentTick=current.rowCount?Number(current.rows[0].world_tick):0,currentHash=current.rowCount?current.rows[0].snapshot_hash:null;
   if(currentTick!==expectedPreviousTick||currentHash!==expectedPreviousHash)throw fail("world snapshot compare-and-swap conflict",409);
   if(current.rowCount&&hashWorldSnapshot(current.rows[0].snapshot)!==String(currentHash).trim())throw fail("current world snapshot integrity check failed",503);
   if(current.rowCount)await this.assertEmployerPayrollProjection(client,snapshot.worldId,current.rows[0].snapshot);
   if(current.rowCount){
    const priorEmployers=new Map((current.rows[0].snapshot.employers??[]).map(x=>[x.id,x.payrollReserveGcuMinor]));
    const nextEmployers=snapshot.employers??[];
    if(priorEmployers.size!==nextEmployers.length)throw fail("world tick cannot change employer registry",409);
    for(const employer of nextEmployers)if(priorEmployers.get(employer.id)!==employer.payrollReserveGcuMinor)throw fail("world tick cannot change employer payroll reserves without an auditable payroll command",409);
   }
   for(const event of events){
    if(event.worldId!==snapshot.worldId||event.worldTick!==snapshot.worldTick||!event.eventId||!event.eventType)throw fail("world event does not match committed tick");
    await client.query("INSERT INTO world_events(world_id,event_id,world_tick,event_type,payload) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(world_id,event_id) DO NOTHING",[event.worldId,event.eventId,event.worldTick,event.eventType,JSON.stringify(event)]);
   }
   if(current.rowCount){const updated=await client.query("UPDATE world_snapshots SET world_version=$2,world_tick=$3,world_time=$4,snapshot=$5::jsonb,snapshot_hash=$6,updated_at=NOW() WHERE world_id=$1 AND world_tick=$7 AND snapshot_hash=$8",[snapshot.worldId,snapshot.worldVersion,snapshot.worldTick,snapshot.worldTime,JSON.stringify(snapshot),snapshotHash,expectedPreviousTick,expectedPreviousHash]);if(updated.rowCount!==1)throw fail("world snapshot compare-and-swap conflict",409);}
   else await client.query("INSERT INTO world_snapshots(world_id,world_version,world_tick,world_time,snapshot,snapshot_hash) VALUES($1,$2,$3,$4,$5::jsonb,$6)",[snapshot.worldId,snapshot.worldVersion,snapshot.worldTick,snapshot.worldTime,JSON.stringify(snapshot),snapshotHash]);
   return {worldId:snapshot.worldId,worldTick:snapshot.worldTick,eventsCommitted:events.length,fencingToken};
  });
 }
 async createBusinessAtomic({accountId,characterId,worldId,idempotencyKey,scope="business:create",requestHash,status=201},createFn,fallbackWorld){
  assertAccount(accountId);assertIdempotency(idempotencyKey,scope,requestHash);
  return this.transaction(async client=>{
   const prior=await this.readIdempotency(client,{accountId,idempotencyKey,scope,requestHash});if(prior)return prior;
   const r=await client.query("SELECT state FROM characters WHERE account_id=$1 AND character_id=$2 FOR UPDATE",[accountId,characterId]);if(!r.rowCount)throw fail("character not found",404);
   const world=await client.query("SELECT world_tick,snapshot,snapshot_hash FROM world_snapshots WHERE world_id=$1 FOR SHARE",[worldId]);
   if(!world.rowCount||Number(world.rows[0].world_tick)!==Number(world.rows[0].snapshot.worldTick)||hashWorldSnapshot(world.rows[0].snapshot)!==String(world.rows[0].snapshot_hash).trim())throw fail("world snapshot is unavailable, inconsistent or corrupt",503);
   const previous=r.rows[0].state,result=await createFn(structuredClone(previous),structuredClone(world.rows[0].snapshot)),next=result?.character,business=result?.business;
   if(!next||next.characterId!==characterId||!business||business.ownerCharacterId!==characterId)throw fail("business creation returned invalid state",500);
   await client.query("UPDATE characters SET state=$3::jsonb,version=version+1,updated_at=NOW() WHERE account_id=$1 AND character_id=$2",[accountId,characterId,JSON.stringify(next)]);
   const before=previous.wallet,after=next.wallet;if(before.currencyId!==after.currencyId)throw fail("wallet currency changed during business registration",409);
   const delta=after.balanceMinor-before.balanceMinor;
   if(delta>0)throw fail("business creation must not mint character funds",409);
   if(delta<0){
    const wallet=await client.query("UPDATE wallet_accounts SET balance_minor=$4,updated_at=NOW() WHERE account_id=$1 AND character_id=$2 AND currency_id=$3",[accountId,characterId,after.currencyId,after.balanceMinor]);
    if(wallet.rowCount!==1)throw fail("character wallet account is missing",409);
    await client.query("INSERT INTO wallet_ledger(transaction_id,account_id,character_id,currency_id,amount_minor,direction,reason,source_type,source_id,idempotency_key) VALUES($1,$2,$3,$4,$5,'debit',$6,'business_startup',$7,$8)",[randomUUID(),accountId,characterId,after.currencyId,Math.abs(delta),scope,business.businessId,idempotencyKey]);
   }
   await client.query("INSERT INTO businesses(business_id,account_id,owner_character_id,city_id,country_id,currency_id,status,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",[business.businessId,accountId,characterId,business.cityId,business.countryId,business.currencyId,business.status,JSON.stringify(business)]);
   for(const entry of business.ledgerEntries??[])await client.query("INSERT INTO business_ledger(business_id,entry_id,entry_type,amount_gcu_minor,payload) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(business_id,entry_id) DO NOTHING",[business.businessId,entry.entryId,entry.type,(entry.capitalGcuMinor??0)+(entry.inventoryGcuMinor??0),JSON.stringify(entry)]);
   await client.query("INSERT INTO world_events(world_id,event_id,world_tick,event_type,payload) VALUES($1,$2,$3,'business_created',$4::jsonb)",[worldId,"business_created:"+business.businessId,world.rows[0].world_tick,JSON.stringify({businessId:business.businessId,ownerCharacterId:characterId,businessTypeId:business.businessTypeId,cityId:business.cityId})]);
   const response={character:next,business};await this.writeIdempotency(client,{accountId,idempotencyKey,scope,requestHash,status,response});return {replayed:false,status,response};
  });
 }
 async executeBusinessWorldCommand({accountId,businessId,worldId,idempotencyKey,scope,eventType="business_command",requestHash,status=200},mutate){
  assertAccount(accountId);assertIdempotency(idempotencyKey,scope,requestHash);
  return this.transaction(async client=>{
   const prior=await this.readIdempotency(client,{accountId,idempotencyKey,scope,requestHash});if(prior)return prior;
   const businessResult=await client.query("SELECT state FROM businesses WHERE account_id=$1 AND business_id=$2 FOR UPDATE",[accountId,businessId]);
   if(!businessResult.rowCount)throw fail("business not found",404);
   const worldResult=await client.query("SELECT world_tick,snapshot,snapshot_hash FROM world_snapshots WHERE world_id=$1 FOR SHARE",[worldId]);
   if(!worldResult.rowCount||Number(worldResult.rows[0].world_tick)!==Number(worldResult.rows[0].snapshot.worldTick)||hashWorldSnapshot(worldResult.rows[0].snapshot)!==String(worldResult.rows[0].snapshot_hash).trim())throw fail("world snapshot is unavailable, inconsistent or corrupt",503);
   const previous=businessResult.rows[0].state,result=await mutate(structuredClone(previous),structuredClone(worldResult.rows[0].snapshot)),next=result?.business??result;
   if(!next||next.businessId!==businessId||next.ownerCharacterId!==previous.ownerCharacterId)throw fail("business command returned invalid state",500);
   await client.query("UPDATE businesses SET status=$3,state=$4::jsonb,version=version+1,updated_at=NOW() WHERE account_id=$1 AND business_id=$2",[accountId,businessId,next.status,JSON.stringify(next)]);
   const oldEntries=new Set((previous.ledgerEntries??[]).map(x=>x.entryId));
   for(const entry of next.ledgerEntries??[]){
    if(oldEntries.has(entry.entryId))continue;
    const amount=entry.amountGcuMinor??entry.grossRevenueGcuMinor??entry.costGcuMinor??entry.netProfitGcuMinor??0;
    await client.query("INSERT INTO business_ledger(business_id,entry_id,entry_type,amount_gcu_minor,payload) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(business_id,entry_id) DO NOTHING",[businessId,entry.entryId,entry.type,amount,JSON.stringify(entry)]);
   }
   const eventId="business:"+businessId+":"+idempotencyKey,payload={businessId,ownerCharacterId:next.ownerCharacterId,eventType,worldTick:worldResult.rows[0].world_tick,receipt:result?.receipt??null};
   await client.query("INSERT INTO world_events(world_id,event_id,world_tick,event_type,payload) VALUES($1,$2,$3,$4,$5::jsonb)",[worldId,eventId,worldResult.rows[0].world_tick,eventType,JSON.stringify(payload)]);
   await this.writeIdempotency(client,{accountId,idempotencyKey,scope,requestHash,status,response:result});
   return {replayed:false,status,response:result};
  });
 }
 async executeBusinessCommand({accountId,businessId,idempotencyKey,scope,requestHash,status=200},mutate){
  assertAccount(accountId);assertIdempotency(idempotencyKey,scope,requestHash);
  return this.transaction(async client=>{
   const prior=await this.readIdempotency(client,{accountId,idempotencyKey,scope,requestHash});if(prior)return prior;
   const r=await client.query("SELECT state FROM businesses WHERE account_id=$1 AND business_id=$2 FOR UPDATE",[accountId,businessId]);if(!r.rowCount)throw fail("business not found",404);
   const previous=r.rows[0].state,result=await mutate(structuredClone(previous)),next=result?.business??result;
   if(!next||next.businessId!==businessId)throw fail("business command returned invalid state",500);
   await client.query("UPDATE businesses SET status=$3,state=$4::jsonb,version=version+1,updated_at=NOW() WHERE account_id=$1 AND business_id=$2",[accountId,businessId,next.status,JSON.stringify(next)]);
   const oldEntries=new Set((previous.ledgerEntries??[]).map(x=>x.entryId));
   for(const entry of next.ledgerEntries??[]){
    if(oldEntries.has(entry.entryId))continue;
    const amount=entry.amountGcuMinor??entry.grossRevenueGcuMinor??entry.costGcuMinor??entry.netProfitGcuMinor??0;
    await client.query("INSERT INTO business_ledger(business_id,entry_id,entry_type,amount_gcu_minor,payload) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(business_id,entry_id) DO NOTHING",[businessId,entry.entryId,entry.type,amount,JSON.stringify(entry)]);
   }
   await this.writeIdempotency(client,{accountId,idempotencyKey,scope,requestHash,status,response:result});return {replayed:false,status,response:result};
  });
 }

}
