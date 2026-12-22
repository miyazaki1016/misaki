const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const dir = 'supabase/migrations/';
const read = n => fs.readFileSync(dir + n, 'utf8');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const patch = fs.readdirSync(dir).find(n => n.endsWith('_defer_anonymous_background_writes_during_turn.sql'));
const state = { history: [], memory: [], forgetControlPayload: 'sealed' };

test('#285 SQL fence: live same-user receipt defers analysis, completed/refunded/abandoned or other-user receipt does not; original CAS/ACL intact', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema misaki_operations;
      create table auth.users(id uuid primary key,is_anonymous boolean not null);
      create table public.background_push_state(user_id uuid primary key);
      create table public.misaki_temporary_roots(user_id uuid primary key,token text,revision uuid,expires_at timestamptz);
      create table public.misaki_relationship_events(user_id uuid,event_type text);
      create table public.daily_message_requests(request_id uuid primary key,user_id uuid,allowed boolean,processed boolean,refunded_at timestamptz,completed_at timestamptz,temporary_result text,message_hash text,parent_hash text,created_at timestamptz default clock_timestamp());
      create function misaki_operations.assert_anonymous_user(p_user_id uuid)
      returns void language plpgsql security definer set search_path='' as $$
      begin
        if current_setting('role',true) is distinct from 'service_role' then raise exception 'service role required'; end if;
        perform 1 from auth.users where id=p_user_id and is_anonymous for update;
        if not found then raise exception 'anonymous account required'; end if;
      end $$;
      revoke all on function misaki_operations.assert_anonymous_user(uuid) from public,anon,authenticated;
      grant usage on schema misaki_operations,auth to service_role;
      grant execute on function misaki_operations.assert_anonymous_user(uuid) to service_role;
      grant select,insert,update on all tables in schema public to service_role;
      insert into auth.users values ('${id(1)}',true), ('${id(2)}',true), ('${id(3)}',false);
      insert into public.daily_message_requests(request_id,user_id,allowed,processed)
        values ('${id(10)}','${id(1)}',true,true), ('${id(20)}','${id(2)}',true,true);
    `);
    // Use the exact already-integrated writer (not a simplified CAS stub).
    await db.exec(read('20261222040406_restore_temporary_root_auth_guard.sql'));
    await db.exec('revoke all on function public.write_misaki_temporary_root(uuid,text,jsonb,uuid,boolean) from public,anon,authenticated; grant execute on function public.write_misaki_temporary_root(uuid,text,jsonb,uuid,boolean) to service_role');
    await db.exec(read(patch));
    const acl = (await db.query(`select
      has_function_privilege('anon','public.fence_misaki_temporary_turn(uuid,uuid)','EXECUTE') a,
      has_function_privilege('authenticated','public.write_misaki_temporary_root_when_idle(uuid,text,jsonb,uuid)','EXECUTE') b,
      has_table_privilege('service_role','auth.users','SELECT') c,
      has_table_privilege('service_role','auth.users','UPDATE') d`)).rows[0];
    assert.deepEqual(acl,{a:false,b:false,c:false,d:false});
    await db.exec('set role service_role');
    const write = (u, rev, token = 'root') => db.query('select public.write_misaki_temporary_root($1,$2,$3::jsonb,$4) r',[u,token,JSON.stringify(state),rev]);
    const idle = (u, rev) => db.query('select public.write_misaki_temporary_root_when_idle($1,$2,$3::jsonb,$4) r',[u,'analysis',JSON.stringify(state),rev]);
    const fence = (u, req) => db.query('select public.fence_misaki_temporary_turn($1,$2) r',[u,req]);
    const rev = (await write(id(1),null)).rows[0].r;
    assert.equal((await fence(id(1),id(10))).rows[0].r,true);
    await assert.rejects(fence(id(1),id(20)),/valid usage request required/);
    await assert.rejects(fence(id(3),id(10)),/anonymous account required/);
    assert.equal((await idle(id(1),rev)).rows[0].r,false);
    assert.equal((await db.query('select revision from public.misaki_temporary_roots where user_id=$1',[id(1)])).rows[0].revision,rev);
    // Chat can still advance its root; unrelated true edits with stale revision fail.
    const next = (await write(id(1),rev,'reply')).rows[0].r;
    await assert.rejects(write(id(1),rev,'stale'),/temporary state changed/);
    await db.query('update public.daily_message_requests set completed_at=clock_timestamp() where request_id=$1',[id(10)]);
    assert.equal((await idle(id(1),next)).rows[0].r,true); // user 2 remains active
    const after = (await db.query('select revision from public.misaki_temporary_roots where user_id=$1',[id(1)])).rows[0].revision;
    await assert.rejects(idle(id(1),next),/temporary state changed/);
    await db.query('update public.daily_message_requests set completed_at=null, refunded_at=clock_timestamp() where request_id=$1',[id(10)]);
    await assert.rejects(fence(id(1),id(10)),/valid usage request required/);
    assert.equal((await idle(id(1),after)).rows[0].r,true);
    await db.query("update public.daily_message_requests set refunded_at=null,created_at=clock_timestamp()-interval '11 minutes' where request_id=$1",[id(10)]);
    const last = (await db.query('select revision from public.misaki_temporary_roots where user_id=$1',[id(1)])).rows[0].revision;
    assert.equal((await idle(id(1),last)).rows[0].r,true);
    await db.query("update public.misaki_temporary_roots set expires_at=clock_timestamp()-interval '1 second' where user_id=$1",[id(1)]);
    const expired = (await db.query('select revision from public.misaki_temporary_roots where user_id=$1',[id(1)])).rows[0].revision;
    await assert.rejects(idle(id(1),expired),/temporary state expired/);
  } finally { await db.close(); }
});
