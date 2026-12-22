const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const root=path.join(__dirname,'..');let db;
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
before(async()=>{
 db=new PGlite();
 await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create schema misaki_operations;
 create table auth.users(id uuid primary key,is_anonymous boolean default false);
 create function auth.uid() returns uuid language sql as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 `);
 await db.exec(`
 create function misaki_operations.guard_root_write() returns trigger language plpgsql as $$begin
 if current_setting('misaki.freeze',true)='on' then raise exception 'writes frozen';end if;return null;end$$;
 create table public.misaki_persona_versions(version_code text primary key,status text not null,activated_at timestamptz);
 create table public.misaki_gemini_usage_telemetry(id bigint generated always as identity);
 create table public.misaki_user_conversation_state(user_id uuid primary key,history jsonb default '[]',memory jsonb default '[]',today_memory jsonb default '{"date":"","items":[]}',message_count int default 0,user_message_count int default 0,updated_at timestamptz default clock_timestamp());
 create table public.misaki_relationship_state(user_id uuid primary key,intimacy_points int default 0,intimacy_level text,intimacy_migrated_at timestamptz,state_updated_at timestamptz,last_user_message_at timestamptz,last_misaki_message_at timestamptz,last_interaction_at timestamptz,silence_started_at timestamptz,emotion_state jsonb,action_state text);
 create table public.background_push_state(user_id uuid primary key,recent_history jsonb,long_term_memory jsonb,today_memory jsonb,updated_at timestamptz);
 create table public.misaki_relationship_events(id bigserial primary key,user_id uuid,event_type text,request_id uuid,before_state jsonb,after_state jsonb,reason text,metadata jsonb,created_at timestamptz default clock_timestamp());
 create unique index completed_request on public.misaki_relationship_events(user_id,request_id) where event_type='chat_turn_completed';
 create unique index email_checkpoint on public.misaki_relationship_events(user_id) where event_type='email_save_checkpoint';
 create table public.daily_message_requests(request_id uuid primary key,user_id uuid,allowed boolean,processed boolean,refunded_at timestamptz,completed_at timestamptz,temporary_result text,message_hash text,parent_hash text,usage_date date,is_premium boolean,message_count int,remaining int);
 create table public.daily_message_usage(user_id uuid,usage_date date,message_count int,updated_at timestamptz,primary key(user_id,usage_date));
 create table public.misaki_temporary_roots(user_id uuid primary key,token text,revision uuid,expires_at timestamptz);
 create function public.edit_misaki_conversation_state(uuid,text,text default null) returns jsonb language sql as $$select '{}'::jsonb$$;
 create function public.save_misaki_temporary_state(uuid,jsonb,jsonb,jsonb,integer,jsonb default null,uuid default null) returns jsonb language sql as $$select '{}'::jsonb$$;
 `);
 const base=read('supabase/migrations/20260918073918_canonical_misaki_root_state.sql');
 // Execute the actual existing temporary receipt writer and completed-turn refund guard.
 await db.exec(base.slice(base.indexOf('create function public.complete_misaki_temporary_turn'),base.indexOf('-- Refreshable pre-confirmation')));
 await db.exec(read('supabase/migrations/20260918081000_refund_failed_chat_usage.sql'));
 await db.exec(base.slice(base.indexOf('create function public.guard_misaki_completed_turn_refund'),base.indexOf('-- All temporary writers')));
 const migration=fs.readdirSync(path.join(root,'supabase/migrations')).find(x=>x.endsWith('_forget_control_v1.sql'));
 await db.exec(read('supabase/migrations/'+migration));
 await db.exec("create function auth.role() returns text language sql as $$select 'service_role'::text$$");
 await db.exec(read('supabase/migrations/20260926003000_relationship_emotion_action_v2_rpc.sql'));
 await db.exec(read('supabase/migrations/20261112082000_relationship_emotion_resume.sql'));
 await db.exec(read('supabase/migrations/20261112083000_anonymous_confirmation_expiry.sql'));
 await db.exec(read('supabase/migrations/20261112084000_relationship_emotion_recovery.sql'));
 await db.exec(read('supabase/migrations/20261204013000_lock_permanent_chat_account.sql'));
 await db.exec(read('supabase/migrations/20261209000000_persona_session_pin.sql'));
 await db.exec('grant usage on schema public,auth,misaki_operations to service_role,authenticated;grant select,insert,update on all tables in schema public to service_role;grant select on auth.users to service_role;grant usage,select on all sequences in schema public to service_role;');
});
after(async()=>{if(db)await db.close();});
async function isolated(fn){await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}}
const payload='encrypted-owner-bound-fixture'.repeat(3);
async function seed(anonymous=false){const id=randomUUID();await db.query('insert into auth.users values($1,$2)',[id,anonymous]);await db.query('insert into background_push_state(user_id)values($1)',[id]);return id;}
async function state(id){return (await db.query('select * from misaki_user_conversation_state where user_id=$1',[id])).rows[0];}
async function controls(id){return (await db.query('select * from misaki_forget_controls where user_id=$1',[id])).rows;}
async function complete(id,r,message='hello',extra={}){
 await db.query("insert into daily_message_requests(request_id,user_id,allowed,processed,is_premium,usage_date)values($1,$2,true,true,false,current_date)on conflict do nothing",[r,id]);
 const s=await state(id);
 const result={reply:'safe reply',memory:['safe memory'],misakiTodayMemory:{date:'today',items:[]},relationshipPointDelta:0,rootUpdatedAt:s?.updated_at??null,forgetControlPayload:payload,...extra};
 return (await db.query('select complete_misaki_chat_turn($1,$2,$3,clock_timestamp(),$4::jsonb)result',[id,r,message,JSON.stringify(result)])).rows[0].result;
}
test('migration: RLS/service-only surface, retired overloads and maintenance freeze',()=>isolated(async()=>{
 const privileges=(await db.query(`select has_table_privilege('authenticated','misaki_forget_controls','select') as readable,
 has_function_privilege('authenticated','edit_misaki_conversation_state(uuid,text,text,timestamptz,text)','execute') as editable,
 has_function_privilege('service_role','complete_misaki_chat_turn(uuid,uuid,text,timestamptz,jsonb)','execute') as service,
 to_regprocedure('save_misaki_temporary_state(uuid,jsonb,jsonb,jsonb,integer,jsonb,uuid)') as retired`)).rows[0];
 assert.equal(privileges.readable,false);assert.equal(privileges.editable,false);assert.equal(privileges.service,true);assert.equal(privileges.retired,null);
 const id=await seed();await db.exec("savepoint frozen;select set_config('misaki.freeze','on',true)");await assert.rejects(db.query('select persist_misaki_forget_controls($1,$2)',[id,payload]),/frozen/);await db.exec('rollback to frozen');assert.deepEqual(await controls(id),[]);
}));
test('UI edit transaction commits memory removal/control together and preserves history/Relationship State',()=>isolated(async()=>{
 const id=await seed();await complete(id,randomUUID(),'弟は隆紀');const before=await state(id),relationship=await db.query('select * from misaki_relationship_state where user_id=$1',[id]);
 await db.query('select edit_misaki_conversation_state($1,$2,$3,$4,$5)',[id,'deleteMemory','safe memory',before.updated_at,payload]);
 const s=await state(id);assert.deepEqual(s.memory,[]);assert.deepEqual(s.history,before.history);assert.equal((await controls(id)).length,1);
 assert.deepEqual((await db.query('select * from misaki_relationship_state where user_id=$1',[id])).rows,relationship.rows);
 const snapshot=(await db.query('select long_term_memory from background_push_state where user_id=$1',[id])).rows[0];assert.deepEqual(snapshot.long_term_memory,[]);
}));
test('UI invalid control or stale revision rolls back removal and control; double deletion stays one canonical row',()=>isolated(async()=>{
 const id=await seed();await complete(id,randomUUID());const before=await state(id);const original=(await controls(id))[0].payload;
 for(const args of [[before.updated_at,null],['2000-01-01T00:00:00Z',payload]]){
  await db.exec('savepoint edit');await assert.rejects(db.query('select edit_misaki_conversation_state($1,$2,$3,$4,$5)',[id,'deleteMemory','safe memory',...args]));await db.exec('rollback to edit');assert.deepEqual((await state(id)).memory,before.memory);assert.equal((await controls(id))[0].payload,original);
 }
 for(let i=0;i<2;i++) await db.query('select edit_misaki_conversation_state($1,$2,$3,$4,$5)',[id,'deleteMemory','safe memory',(await state(id)).updated_at,payload]);
 assert.equal((await controls(id)).length,1);assert.deepEqual((await state(id)).memory,[]);
}));
test('Soft Forget commit is atomic with chat receipt, quota proof and Body Clock snapshot; retry is idempotent',()=>isolated(async()=>{
 const id=await seed(),r=randomUUID(),a=await complete(id,r,'忘れて');const b=await complete(id,r,'忘れて');assert.deepEqual(a,b);assert.equal(a.forgetControlPayload,undefined);
 assert.equal((await controls(id)).length,1);assert.equal((await state(id)).history.length,2);
 assert.equal((await db.query("select count(*)::int n from misaki_relationship_events where user_id=$1 and event_type='chat_turn_completed'",[id])).rows[0].n,1);
}));
// The real chat route produces the payload; the real migration RPC commits it.
// Read DB columns directly, without passing through forgetContext/response masking.
for (const {invalidPayload,keepUnrelated} of [{invalidPayload:false,keepUnrelated:false},{invalidPayload:false,keepUnrelated:true},{invalidPayload:true,keepUnrelated:true}]) test(`Soft Forget real route -> RPC: ${invalidPayload?'failed write preserves both originals':keepUnrelated?'target removed, unrelated fact survives':'singleton canonical memory becomes empty; history survives'}`,()=>isolated(async()=>{
 const {harness}=require('./helpers/canonical-harness.cjs'),{judge}=require('./forget-fixture.cjs');
 const id=await seed(),h=harness();h.user.id=id;h.setSemanticJudge(judge);
 const remaining=keepUnrelated?['猫が好き']:[],original=['弟の名前は隆紀',...remaining];
 await complete(id,randomUUID(),'弟の名前は隆紀',{memory:original});
 Object.assign(h.rootState,await state(id));
 // Supabase returns timestamptz as a string; JS Date would truncate PG microseconds.
 h.rootState.updated_at=(await db.query('select updated_at::text value from misaki_user_conversation_state where user_id=$1',[id])).rows[0].value;
 const before=await state(id),oldPayload=(await controls(id))[0].payload;
 // The pre-existing SQL fixture ciphertext is replaced by a genuinely sealed empty vector.
 const shared=h.load('supabase/functions/_shared/forget-control.ts');
 const empty=await shared.sealForgetControls([],'server-only-test-key',id);
 await db.query('update misaki_forget_controls set payload=$2 where user_id=$1',[id,empty]);h.forgetPayloads.set(id,empty);
 h.setOpenaiPayload({reply:'うん、わかったよ。',memory:original,misakiTodayMemory:{items:[]}});
 const mockRpc=h.client.rpc.bind(h.client);let rpcError;
 h.client.rpc=async(name,args)=>{
  if(name!=='complete_misaki_chat_turn_with_emotion') {
   if(name==='consume_daily_message')await db.query("insert into daily_message_requests(request_id,user_id,allowed,processed,is_premium,usage_date)values($1,$2,true,true,false,current_date)",[args.p_request_id,id]);
   return mockRpc(name,args);
  }
  assert.deepEqual(Array.from(args.p_result.memory),remaining);
  await db.exec('savepoint route_commit');
  try {
   const result={...args.p_result,...(invalidPayload?{forgetControlPayload:null}:{})};
   const data=(await db.query('select complete_misaki_chat_turn_with_emotion($1,$2,$3,$4,$5::jsonb,$6::jsonb)result',[id,args.p_request_id,args.p_message,args.p_user_message_at,JSON.stringify(result),JSON.stringify(args.p_emotion_input)])).rows[0].result;
   return {data,error:null};
  } catch(error) {rpcError=error.message;await db.exec('rollback to route_commit');return {data:null,error:{message:error.message}};}
 };
 const requestId=randomUUID(),response=await h.load('app/api/chat/route.ts').POST(h.request({message:'隆紀のことは忘れて',requestId}));
 assert.equal(response.status,invalidPayload?500:200,rpcError??JSON.stringify(await response.json()));
 const stored=await state(id),encrypted=(await controls(id))[0].payload;
 if(invalidPayload){assert.match(rpcError,/forget payload/);assert.deepEqual(stored,before);assert.equal(encrypted,empty);}
 else {
  assert.deepEqual(stored.memory,remaining);assert.ok(!JSON.stringify(stored.memory).includes('隆紀'));
  assert.deepEqual(stored.history.slice(0,before.history.length),before.history);
  assert.ok(stored.history.some(row=>row.text==='弟の名前は隆紀'));
  const vector=await shared.openForgetControls(encrypted,'server-only-test-key',id);
  assert.equal(vector.length,1);assert.equal(vector[0].mode,'soft_forget');assert.equal(vector[0].status,'active');assert.equal(vector[0].sourceRequestId,requestId);
  const snapshot=(await db.query('select long_term_memory from background_push_state where user_id=$1',[id])).rows[0];assert.deepEqual(snapshot.long_term_memory,remaining);
  const receipt=(await db.query("select metadata from misaki_relationship_events where user_id=$1 and request_id=$2 and event_type='chat_turn_completed'",[id,requestId])).rows[0];
  assert.ok(receipt);assert.notEqual(encrypted,oldPayload);
 }
}));
test('failed control commit leaves no successful chat; Free refund works once; successful request cannot refund',()=>isolated(async()=>{
 const id=await seed(),r=randomUUID();await db.query('insert into daily_message_usage values($1,current_date,1,clock_timestamp())',[id]);
 await db.query("insert into daily_message_requests(request_id,user_id,allowed,processed,is_premium,usage_date)values($1,$2,true,true,false,current_date)",[r,id]);
 await db.exec('savepoint failed');await assert.rejects(complete(id,r,'忘れて',{forgetControlPayload:null}),/forget payload/);await db.exec('rollback to failed');assert.deepEqual(await controls(id),[]);assert.equal(await state(id),undefined);
 await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:id})]);let refund=(await db.query('select * from refund_daily_message($1)',[r])).rows[0];assert.equal(refund.refunded,true);refund=(await db.query('select * from refund_daily_message($1)',[r])).rows[0];assert.equal(refund.refunded,false);
 const good=randomUUID();await complete(id,good);await db.exec('savepoint refund');await assert.rejects(db.query('select * from refund_daily_message($1)',[good]),/completed chat turn cannot be refunded/);await db.exec('rollback to refund');
}));
test('anonymous root checkpoint refresh and receipt retry preserve latest controls once; permanent reimport rejected',()=>isolated(async()=>{
 const id=await seed(true),r=randomUUID();await db.query("insert into daily_message_requests(request_id,user_id,allowed,processed,is_premium,usage_date)values($1,$2,true,true,false,current_date)",[r,id]);
 const initial={history:[{role:'user',text:'弟は隆紀'}],memory:['弟は隆紀'],todayMemory:{date:'today',items:[]},relationshipPoints:0,forgetControlPayload:payload};
 const args=[id,r,'message-hash','parent-hash','encrypted-root-token',null,JSON.stringify(initial)];await db.query('select complete_misaki_temporary_turn($1,$2,$3,$4,$5,$6,$7::jsonb)',args);
 let rev=(await db.query('select revision from misaki_temporary_roots where user_id=$1',[id])).rows[0].revision;
 await db.query('select save_misaki_temporary_state($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6::jsonb,$7,$8)',[id,JSON.stringify(initial.history),JSON.stringify(initial.memory),JSON.stringify(initial.todayMemory),0,null,rev,payload]);
 const latest={...initial,memory:[],history:[...initial.history,{role:'user',text:'忘れて'}],forgetControlPayload:payload+'updated'};
 await db.query('select write_misaki_temporary_root($1,$2,$3::jsonb,$4)',[id,'new-encrypted-root',JSON.stringify(latest),rev]);
 assert.deepEqual((await state(id)).memory,[]);assert.equal((await state(id)).history.length,2);assert.equal((await controls(id))[0].payload,payload+'updated');
 // Old receipt retries do not reapply old checkpoint/control.
 await db.query('select complete_misaki_temporary_turn($1,$2,$3,$4,$5,$6,$7::jsonb)',args);assert.equal((await controls(id))[0].payload,payload+'updated');
 await db.query('update auth.users set is_anonymous=false where id=$1',[id]);rev=(await db.query('select revision from misaki_temporary_roots where user_id=$1',[id])).rows[0].revision;
 await db.exec('savepoint imported');await assert.rejects(db.query('select save_misaki_temporary_state($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6::jsonb,$7,$8)',[id,'[]','[]','{}',0,null,rev,payload]),/anonymous account required/);await db.exec('rollback to imported');assert.equal((await controls(id)).length,1);
}));

test('canonical save invalidates the pre-generation CAS, but queued emotion safely resumes in order', () => isolated(async () => {
  const id = await seed();
  const stale = '2026-01-01T00:00:00Z';
  await db.query('insert into misaki_relationship_state(user_id,state_updated_at) values($1,$2)', [id, stale]);
  const first = randomUUID();
  const second = randomUUID();
  const enqueue = async request => {
    const before = await state(id);
    await db.query('insert into daily_message_requests(request_id,user_id,allowed,processed) values($1,$2,true,true) on conflict do nothing', [request,id]);
    const result = { reply: 'fixture reply', memory: [], misakiTodayMemory: { date: '', items: [] },
      rootUpdatedAt: before?.updated_at ?? null, forgetControlPayload: payload };
    await db.query('select complete_misaki_chat_turn_with_emotion($1,$2,$3,clock_timestamp(),$4::jsonb,$5::jsonb)',
      [id,request,'fixture',JSON.stringify(result),'{"elapsedHours":9}']);
  };
  await enqueue(first);
  const legacy = await db.query("select apply_relationship_emotion_action_v2('happy',30,'NORMAL','','','','[]','[]',$1,$2) as result", [stale,id]);
  assert.deepEqual(legacy.rows[0].result, { ok: false, conflict: true });
  await enqueue(second);
  await enqueue(first);
  const revision = async () => (await db.query(
    'select state_updated_at::text as rev from misaki_relationship_state where user_id=$1', [id])).rows[0].rev;
  const apply = async (request, rev, primary = 'happy') => (await db.query(
    "select apply_misaki_queued_emotion($1,$2,$3,$4,30,'NORMAL','','','','[]','[]') as result", [id,request,rev,primary])).rows[0].result;
  const eventCount = async event => (await db.query(
    'select count(*)::int as n from misaki_relationship_events where user_id=$1 and event_type=$2',[id,event])).rows[0].n;

  const claim = async () => (await db.query('select * from claim_misaki_emotion_recovery()')).rows;
  assert.equal((await db.query(`select has_function_privilege('authenticated',
    'claim_misaki_emotion_recovery()', 'execute') as allowed`)).rows[0].allowed, false);
  await db.exec('set local role service_role');
  assert.deepEqual(await claim(), [{ user_id: id }]);
  assert.deepEqual(await claim(), []); // A second scheduler must not claim this user's next turn.
  await db.query("update misaki_emotion_turns set recovery_after = '-infinity' where request_id=$1", [first]);
  assert.deepEqual(await claim(), [{ user_id: id }]); // The scheduler can retry without another chat.
  await db.exec('reset role');

  assert.equal(await eventCount('chat_turn_completed'), 2);
  assert.equal(await eventCount('emotion_action_v2_after_chat'), 0);
  assert.equal((await apply(second, await revision())).conflict, true);
  const beforeBodyClock = await revision();
  // Simulate the shared relationship-state revision changing between read and apply.
  await db.query('update misaki_relationship_state set state_updated_at=clock_timestamp() where user_id=$1',[id]);
  assert.equal((await apply(first, beforeBodyClock)).conflict, true);
  await db.exec('savepoint apply_error');
  await assert.rejects(apply(first, await revision(), 'invalid'), /invalid emotion/);
  await db.exec('rollback to apply_error');
  assert.equal(await eventCount('emotion_action_v2_after_chat'), 0);
  assert.equal((await apply(first, await revision())).ok, true);
  assert.equal((await apply(first, beforeBodyClock)).replayed, true);
  assert.equal((await apply(second, await revision())).ok, true);
  assert.equal(await eventCount('chat_turn_completed'), 2);
  assert.equal(await eventCount('emotion_action_v2_after_chat'), 2);
}));

test('delayed email confirmation rechecks anonymous expiry before permanent reads', () => isolated(async () => {
  const id = await seed(true);
  const now = Date.now();
  const old = now - 25 * 3600000;
  const fresh = now - 3600000;
  const history = [old, fresh].map(at => ({ role: 'user', text: String(at), sentAt: new Date(at).toISOString() }));
  const memory = ['old memory', 'fresh memory'];
  const expiry = { memory: [[memory[0], old], [memory[1], fresh]], today: [['old summary', old]], relationship: old };
  await db.query('select save_misaki_temporary_state($1,$2::jsonb,$3::jsonb,$4::jsonb,40,$5::jsonb,null,$6)',
    [id, JSON.stringify(history), JSON.stringify(memory), '{"date":"test","items":["old summary"]}',
      JSON.stringify({ emotionPrimary: 'happy', anonymousExpiry: expiry }), payload]);
  assert.deepEqual((await state(id)).memory, memory);
  await db.query('update auth.users set is_anonymous=false where id=$1',[id]);
  const permanent = await state(id);
  assert.deepEqual(permanent.memory, [memory[1]]);
  assert.deepEqual(permanent.history, [history[1]]);
  assert.deepEqual(permanent.today_memory.items, []);
  assert.equal((await db.query('select intimacy_points from misaki_relationship_state where user_id=$1',[id])).rows[0].intimacy_points,0);
  const checkpoint = (await db.query("select metadata from misaki_relationship_events where user_id=$1 and event_type='email_save_checkpoint'",[id])).rows[0].metadata;
  assert.equal(checkpoint.anonymousExpiry, undefined);
  const registered = await seed(false);
  await complete(registered, randomUUID());
  await db.query('update auth.users set is_anonymous=false where id=$1',[registered]);
  assert.deepEqual((await state(registered)).memory, ['safe memory']);
}));

test('email confirmation preserves the legacy checkpoint without expiry metadata', () => isolated(async () => {
  const id = await seed(true);
  const history = [{ role: 'user', text: 'legacy chat', sentAt: new Date(Date.now() - 25 * 3600000).toISOString() }];
  const memory = ['legacy memory'];
  const today = { date: 'test', items: ['legacy summary'] };
  await db.query('select save_misaki_temporary_state_unstamped($1,$2::jsonb,$3::jsonb,$4::jsonb,40,$5::jsonb,null,$6)',
    [id, JSON.stringify(history), JSON.stringify(memory), JSON.stringify(today),
      JSON.stringify({ emotionPrimary: 'happy' }), payload]);
  const before = await state(id);
  const relationship = () => db.query('select * from misaki_relationship_state where user_id=$1', [id]);
  const events = () => db.query('select * from misaki_relationship_events where user_id=$1 order by id', [id]);
  const previousRelationship = (await relationship()).rows;
  const previousEvents = (await events()).rows;
  await db.query('update auth.users set is_anonymous=false where id=$1', [id]);
  assert.deepEqual(await state(id), before);
  assert.deepEqual((await relationship()).rows, previousRelationship);
  assert.deepEqual((await events()).rows, previousEvents);
}));


test('registered chat saves and applies emotion without direct Auth table access', () => isolated(async () => {
  const userId = await seed();
  const anonymousId = await seed(true);
  const requestId = randomUUID();
  await db.query(
    'insert into daily_message_requests(request_id,user_id,allowed,processed) values($1,$2,true,true)',
    [requestId, userId]
  );
  await db.exec('revoke select on auth.users from service_role; set local role service_role');
  const permissions = (await db.query(`
    select has_table_privilege(current_user, 'auth.users', 'select') as auth_read,
           has_any_column_privilege(current_user, 'auth.users', 'update') as auth_update,
           has_function_privilege('anon', 'misaki_operations.lock_permanent_chat_account(uuid)', 'execute') as anon_execute,
           has_function_privilege('authenticated', 'misaki_operations.lock_permanent_chat_account(uuid)', 'execute') as authenticated_execute
  `)).rows[0];
  assert.deepEqual(permissions, { auth_read: false, auth_update: false, anon_execute: false, authenticated_execute: false });

  const result = JSON.stringify({
    reply: 'saved reply', memory: [], misakiTodayMemory: { date: '', items: [] },
    rootUpdatedAt: null, forgetControlPayload: payload,
  });
  const save = id => db.query(
    'select complete_misaki_chat_turn_with_emotion($1,$2,$3,clock_timestamp(),$4::jsonb,$5::jsonb) as result',
    [id, requestId, 'hello', result, '{}']
  );
  assert.equal((await save(userId)).rows[0].result.reply, 'saved reply');
  assert.equal((await save(userId)).rows[0].result.reply, 'saved reply');
  const history = (await state(userId)).history;
  assert.equal(history.length, 2);
  assert.equal(history[1].text, 'saved reply');

  const revision = (await db.query(
    'select state_updated_at::text as rev from misaki_relationship_state where user_id=$1', [userId]
  )).rows[0].rev;
  const emotion = await db.query(
    "select apply_misaki_queued_emotion($1,$2,$3,'happy',30,'NORMAL','','','','[]','[]') as result",
    [userId, requestId, revision]
  );
  assert.equal(emotion.rows[0].result.ok, true);

  for (const invalidId of [anonymousId, randomUUID()]) {
    await db.exec('savepoint rejected_account');
    await assert.rejects(save(invalidId), /permanent account required/);
    await db.exec('rollback to rejected_account');
  }
}));

test('persona pin survives active-version changes until a three-hour chat gap', () => isolated(async () => {
  const user = await seed();
  const anonymous = await seed(true);
  await db.exec("insert into misaki_persona_versions values ('v1','active',now())");
  const claim = async (id = user) => (await db.query('select pin_misaki_chat_persona($1) as pin', [id])).rows[0].pin;

  await db.exec('set local role service_role');
  const first = await claim();
  assert.equal(first.versionCode, 'v1');
  assert.ok(first.createdRootRevision);
  await db.exec('reset role');
  await db.exec("update misaki_persona_versions set status='retired'; insert into misaki_persona_versions values ('v2','active',now())");

  assert.deepEqual(await claim(), { versionCode: 'v1' });
  await db.query("update misaki_user_conversation_state set persona_pinned_at=now()-interval '4 hours', updated_at=now()-interval '1 hour' where user_id=$1", [user]);
  assert.deepEqual(await claim(), { versionCode: 'v1' });
  await db.query("update misaki_user_conversation_state set updated_at=now()-interval '3 hours' where user_id=$1", [user]);
  const before = await state(user);
  assert.deepEqual(await claim(), { versionCode: 'v2', createdRootRevision: null });
  assert.deepEqual((await state(user)).updated_at, before.updated_at);

  await db.exec('savepoint anonymous_pin');
  await assert.rejects(claim(anonymous), /permanent account required/);
  await db.exec('rollback to anonymous_pin');
  assert.equal(await state(anonymous), undefined);
  assert.equal((await db.query("select has_function_privilege('authenticated','pin_misaki_chat_persona(uuid)','execute') as allowed")).rows[0].allowed, false);
}));

test('#284 service-role regression: email checkpoint, later anonymous chat, permanent edit, expiry and delivery account guards',()=>isolated(async()=>{
 // Model the deployed, pre-existing guards. These are fixtures, not new privileged functions in the migration.
 await db.exec(`
   create function misaki_operations.assert_anonymous_user(p_user_id uuid) returns void
   language plpgsql security definer set search_path='' as $$
   begin
     if current_setting('role',true) is distinct from 'service_role' then raise exception 'service role required'; end if;
     perform 1 from auth.users where id=p_user_id and is_anonymous for update;
     if not found then raise exception 'anonymous account required'; end if;
   end $$;
   create function misaki_operations.assert_permanent_user(p_user_id uuid) returns void
   language plpgsql security definer set search_path='' as $$
   begin
     if current_setting('role',true) is distinct from 'service_role' then raise exception 'service role required'; end if;
     perform 1 from auth.users where id=p_user_id and not is_anonymous for update;
     if not found then raise exception 'permanent account required'; end if;
   end $$;
   revoke all on function misaki_operations.assert_anonymous_user(uuid),misaki_operations.assert_permanent_user(uuid) from public,anon,authenticated;
   grant execute on function misaki_operations.assert_anonymous_user(uuid),misaki_operations.assert_permanent_user(uuid) to service_role;
   revoke select,update on auth.users from service_role;
   alter table public.background_push_state add column next_push_at timestamptz,
     add column last_push_at timestamptz,add column push_date date,add column pushes_today int,
     add column last_background_message text;
   create table public.misaki_proactive_deliveries(id uuid primary key default gen_random_uuid(),user_id uuid,message text,
     photo_id text,photo_src text,photo_context jsonb,status text,delivered_at timestamptz);
   grant select,insert,update on public.misaki_proactive_deliveries to service_role;
   grant delete on public.misaki_temporary_roots,public.misaki_relationship_events to service_role;
 `);
 const base=read('supabase/migrations/20260918073918_canonical_misaki_root_state.sql');
 const body=base.slice(base.indexOf('create or replace function public.finish_misaki_body_clock_delivery('));
 // In this historical fixture finish is the final function. Extract through its grant.
 const terminator='grant execute on function public.finish_misaki_body_clock_delivery(uuid,timestamptz,text,text,text,jsonb,integer,uuid,text,jsonb,timestamptz) to service_role;';
 assert.ok(body.includes(terminator));
 await db.exec(body.slice(0,body.indexOf(terminator)+terminator.length));
 await db.exec(read('supabase/migrations/20261112081000_purge_expired_anonymous_root.sql'));
 await db.exec(read('supabase/migrations/20261222040406_restore_temporary_root_auth_guard.sql'));
 const anonId=await seed(true),emptyId=await seed(true),permanentId=await seed(),expiredId=await seed(true),deliveryAnon=await seed(true);
 const lease='2099-01-01T00:00:00Z', expiry='2099-01-02T00:00:00Z', rev=randomUUID(),revDelivery=randomUUID();
 await db.query('insert into misaki_temporary_roots(user_id,token,revision,expires_at) values($1,$2,$3,$4)',[anonId,'sealed',rev,expiry]);
 await db.query('insert into misaki_temporary_roots(user_id,token,revision,expires_at) values($1,$2,$3,$4)',[expiredId,'expired',randomUUID(),'2000-01-01T00:00:00Z']);
 await db.query('insert into misaki_temporary_roots(user_id,token,revision,expires_at) values($1,$2,$3,$4)',[deliveryAnon,'sealed',revDelivery,expiry]);
 await db.query('update background_push_state set next_push_at=$1 where user_id in ($2,$3)',[lease,permanentId,deliveryAnon]);
 const at=Date.now()-2000,sentAt=new Date(at).toISOString();
 const hist=[{role:'user',text:'fixture',sentAt},{role:'misaki',text:'fixture reply',sentAt}],mem=['fixture memory'],today={date:'2026-12-22',items:[]};
 const relationship={emotionPrimary:'happy',emotionIntensity:20,actionState:'NORMAL',anonymousExpiry:{memory:[[mem[0],at]],today:[],relationship:at}};
 const checkpoint=(id,expected,history=hist,memory=mem)=>db.query(
   'select public.save_misaki_temporary_state($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6::jsonb,$7,$8) result',
   [id,JSON.stringify(history),JSON.stringify(memory),JSON.stringify(today),31,JSON.stringify(relationship),expected,payload]);
 const delivery=(id,expected,token,statePayload,updated=null)=>db.query(
   'select public.finish_misaki_body_clock_delivery($1,$2,$3,null,null,null,60,$4,$5,$6::jsonb,$7) result',
   [id,lease,'fixture delivery',expected,token,statePayload?JSON.stringify(statePayload):null,updated]);
 const purge=(id,expected)=>db.query('select public.purge_expired_misaki_anonymous_root($1,$2) result',[id,expected]);
 const edit=(id,updated)=>db.query('select public.edit_misaki_conversation_state($1,$2,$3,$4,$5) result',[id,'deleteMemory','fixture memory',updated,payload]);
 async function rejected(label,fn,re){await db.exec('savepoint failure');try{await assert.rejects(fn(),re);}finally{await db.exec('rollback to failure');}}
 await db.exec('set local role service_role');
 await rejected('old checkpoint',()=>checkpoint(anonId,rev),/permission denied for table users/);
 await rejected('old permanent edit',()=>edit(permanentId,null),/permission denied for table users/);
 await rejected('old expiry purge',()=>purge(expiredId,null),/permission denied for table users/);
 await rejected('old delivery',()=>delivery(permanentId,null,null,null),/permission denied for table users/);
 assert.equal(await state(anonId),undefined);
 await db.exec('reset role');
 const migration=fs.readdirSync(path.join(root,'supabase/migrations')).find(x=>x.endsWith('_restore_checkpoint_account_guards.sql'));
 assert.ok(migration);
 await db.exec(read('supabase/migrations/'+migration));
 const acl=(await db.query(`
  select has_table_privilege('service_role','auth.users','SELECT') a,
         has_table_privilege('service_role','auth.users','UPDATE') b
 `)).rows[0];assert.deepEqual(acl,{a:false,b:false});
 for(const signature of [
   'save_misaki_temporary_state_unstamped(uuid,jsonb,jsonb,jsonb,integer,jsonb,uuid,text)',
   'edit_misaki_conversation_state(uuid,text,text,timestamptz,text)',
   'purge_expired_misaki_anonymous_root(uuid,uuid)',
   'finish_misaki_body_clock_delivery(uuid,timestamptz,text,text,text,jsonb,integer,uuid,text,jsonb,timestamptz)'
 ]) {
   const p=(await db.query(`select has_function_privilege('service_role',$1,'EXECUTE') s,
     has_function_privilege('anon',$1,'EXECUTE') a,has_function_privilege('authenticated',$1,'EXECUTE') u,
     (select prosecdef from pg_proc where oid=to_regprocedure($1)) d`,['public.'+signature])).rows[0];
   assert.deepEqual(p,{s:true,a:false,u:false,d:false});
 }
 await db.exec('set local role service_role');
 // Chat-before and chat-after email checkpoint, without any actual mail operation.
 assert.deepEqual((await checkpoint(emptyId,null,[],[])).rows[0].result,{saved:true});
 assert.deepEqual((await checkpoint(anonId,rev)).rows[0].result,{saved:true});
 assert.deepEqual((await state(anonId)).history,hist);assert.deepEqual((await state(anonId)).memory,mem);
 const updatedHistory=[...hist,{role:'user',text:'later',sentAt}];
 const next={history:updatedHistory,memory:mem,todayMemory:today,relationshipPoints:31,temporaryRelationship:relationship,forgetControlPayload:payload};
 await db.query('select public.write_misaki_temporary_root($1,$2,$3::jsonb,$4)',[anonId,'later-sealed',JSON.stringify(next),rev]);
 assert.deepEqual((await state(anonId)).history,updatedHistory);
 assert.deepEqual((await controls(anonId)).map(x=>x.payload),[payload]);
 await rejected('stale checkpoint',()=>checkpoint(anonId,rev),/temporary state changed/);
 await rejected('permanent checkpoint',()=>checkpoint(permanentId,null),/anonymous account required/);
 const current=(await db.query('select revision from misaki_temporary_roots where user_id=$1',[anonId])).rows[0].revision;
 assert.equal((await purge(anonId,current)).rows[0].result,false);
 assert.equal((await purge(permanentId,null)).rows[0].result,false);
 assert.equal((await purge(randomUUID(),null)).rows[0].result,false);
 const expireRev=(await db.query('select revision from misaki_temporary_roots where user_id=$1',[expiredId])).rows[0].revision;
 assert.equal((await purge(expiredId,expireRev)).rows[0].result,true);
 assert.equal((await db.query('select count(*)::int n from misaki_expired_temporary_root_users where user_id=$1',[expiredId])).rows[0].n,1);
 await rejected('expired root',()=>db.query('select public.write_misaki_temporary_root($1,$2,$3::jsonb,$4)',[expiredId,'no',JSON.stringify(next),null]),/temporary state expired/);
 // Mixed-purpose delivery still distinguishes account kind without broad grants.
 assert.equal((await delivery(deliveryAnon,revDelivery,'delivered-sealed',next)).rows[0].result.pushesToday,1);
 assert.equal((await db.query('select expires_at = $2::timestamptz as unchanged from misaki_temporary_roots where user_id=$1',[deliveryAnon,expiry])).rows[0].unchanged,true);
 assert.equal((await delivery(permanentId,null,null,null)).rows[0].result.pushesToday,1);
 assert.equal((await state(permanentId)).history.length,1);
 await rejected('missing account',()=>delivery(randomUUID(),null,null,null),/body_clock_account_unavailable/);
 await rejected('anonymous edit',()=>edit(anonId,null),/permanent account required/);
 await db.exec('reset role');
 await db.query('update auth.users set is_anonymous=false where id=$1',[anonId]);
 await db.exec('set local role service_role');
 const stamp=(await db.query('select updated_at::text t from misaki_user_conversation_state where user_id=$1',[anonId])).rows[0].t;
 assert.deepEqual((await state(anonId)).history,updatedHistory);assert.deepEqual((await state(anonId)).memory,mem);
 assert.equal((await db.query('select intimacy_points from misaki_relationship_state where user_id=$1',[anonId])).rows[0].intimacy_points,31);
 await edit(anonId,stamp);
 assert.deepEqual((await state(anonId)).history,updatedHistory);assert.deepEqual((await state(anonId)).memory,[]);
 await rejected('confirmed account reimport',()=>checkpoint(anonId,current),/anonymous account required/);
 await db.exec('reset role');
}));
