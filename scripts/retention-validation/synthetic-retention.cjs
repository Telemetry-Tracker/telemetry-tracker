// Isolated synthetic PostgreSQL only. No external API or credentials.
const { PrismaClient, PlanTier } = require('@prisma/client');
async function main() {
  const p = new PrismaClient();
  try {
    const old = new Date(Date.now() - 20*86400000), recent = new Date(Date.now()-3600000);
    await p.organization.create({data:{name:'Synthetic free retention',plan_tier:PlanTier.FREE,projects:{create:{id:'fixture-free',name:'Synthetic free',slug:'fixture-free'}}}});
    await p.organization.create({data:{name:'Synthetic paid retention',plan_tier:PlanTier.PRO,projects:{create:{id:'fixture-paid',name:'Synthetic paid',slug:'fixture-paid'}}}});
    await p.event.createMany({data:[...Array.from({length:1800},(_,i)=>({id:'removed-'+i,project_id:'fixture-free',app:'web',name:'synthetic-delete',created_at:old})),{id:'safe-new',project_id:'fixture-free',app:'web',name:'safe',created_at:recent},{id:'safe-tenant',project_id:'fixture-paid',app:'web',name:'safe',created_at:old}]});
    await p.session.createMany({data:[{id:'expired-session',project_id:'fixture-free',session_id:'expired-session',app:'web',started_at:new Date(Date.now()-22*86400000)},{id:'safe-session',project_id:'fixture-free',session_id:'safe-session',app:'web',started_at:old}]});
    const a=await p.errorGroup.create({data:{project_id:'fixture-free',fingerprint:'stale',message:'old',app:'web',release:'stale',last_seen:old,occurrences:5}});
    const b=await p.errorGroup.create({data:{project_id:'fixture-free',fingerprint:'active',message:'active',app:'web',release:'active',last_seen:recent,occurrences:7}});
    await p.errorOccurrence.createMany({data:[...Array.from({length:5},(_,i)=>({error_group_id:a.id,created_at:i===4?recent:old})),...Array.from({length:7},(_,i)=>({error_group_id:b.id,created_at:i<5?old:recent}))]});
    await p.sourceMapArtifact.createMany({data:['active','stale'].map(release=>({project_id:'fixture-free',app:'web',release,bundle_url:release+'.js',content:'{}',sha256:'0',size_bytes:2,uploaded_at:old}))});
    const m=await p.checkInMonitor.create({data:{project_id:'fixture-free',name:'synthetic',token_hash:'fixture',token_encrypted:'synthetic',schedule_type:'INTERVAL',interval_seconds:300,destination_ids:[]}});
    await p.checkIn.createMany({data:[...Array.from({length:1005},(_,i)=>({id:'qa-check-'+String(i).padStart(4,'0'),monitor_id:m.id,kind:'OK',received_at:recent})),{id:'qa-check-old',monitor_id:m.id,kind:'OK',received_at:old}]});
    await p.checkInRun.create({data:{monitor_id:m.id,run_id:'old',started_at:old}});
    await p.checkInNotice.createMany({data:[{id:'qa-delivered',monitor_id:m.id,project_id:'fixture-free',rule:'CHECKIN_DOWN',dedupe_key:'fixture-delivered',title:'x',body:'x',destination_ids:[],delivered_at:old,created_at:old},{id:'qa-pending',monitor_id:m.id,project_id:'fixture-free',rule:'CHECKIN_DOWN',dedupe_key:'fixture-pending',title:'x',body:'x',destination_ids:[],delivered_at:null,created_at:old}]});
    await p.$executeRawUnsafe(`CREATE FUNCTION qa_delay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.name='synthetic-delete' THEN PERFORM pg_sleep(0.003); END IF; RETURN OLD; END $$`);
    await p.$executeRawUnsafe('CREATE TRIGGER qa_delay BEFORE DELETE ON "Event" FOR EACH ROW EXECUTE FUNCTION qa_delay()');
  } finally {await p.$disconnect();}
}
main().catch(e=>{console.error(e);process.exit(1)});
