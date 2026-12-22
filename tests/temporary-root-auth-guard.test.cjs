const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const dir = path.join(__dirname, '../supabase/migrations');
const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
const migration = fs.readdirSync(dir).find(n => n.endsWith('_restore_temporary_root_auth_guard.sql'));
const baseline = read('20261006200002_forget_control_v1.sql');
const writer = baseline.slice(baseline.indexOf('create or replace function public.write_misaki_temporary_root('),
  baseline.indexOf('revoke all on function public.write_misaki_temporary_root('));
const original = read('20260918073918_canonical_misaki_root_state.sql');
const receipt = original.slice(original.indexOf('create function public.complete_misaki_temporary_turn('),
  original.indexOf('-- Refreshable pre-confirmation')).replace(
  "  perform 1 from auth.users where id=p_user_id and is_anonymous for update;\n  if not found then raise exception 'anonymous account required'; end if;",
  '  perform misaki_operations.assert_anonymous_user(p_user_id);');
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const args = (user, req, parent = null, state = { history: [], memory: [], forgetControlPayload: 'sealed' }) =>
  [user, req, 'message-hash', 'parent-hash', 'sealed-token', parent, JSON.stringify(state)];
const complete = (db, data) => db.query('select public.complete_misaki_temporary_turn($1,$2,$3,$4,$5,$6,$7::jsonb) as token', data);

test('#282 real role boundary: initial anonymous receipt fails before fix and succeeds after; no auth.users grant', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema misaki_operations;
      create table auth.users (id uuid primary key,is_anonymous boolean not null);
      create table public.background_push_state(user_id uuid primary key);
      create table public.misaki_temporary_roots (user_id uuid primary key references auth.users(id),token text,revision uuid,expires_at timestamptz);
      create table public.misaki_relationship_events (user_id uuid,event_type text);
      create table public.daily_message_requests (request_id uuid primary key,user_id uuid,allowed boolean,processed boolean,refunded_at timestamptz,completed_at timestamptz,temporary_result text,message_hash text,parent_hash text);
      -- Model the already-installed production guard; the patch does not create/elevate it.
      create function misaki_operations.assert_anonymous_user(p_user_id uuid)
      returns void language plpgsql security definer set search_path='' as $$
      begin
        if current_setting('role', true) is distinct from 'service_role' then raise exception 'service role required'; end if;
        perform 1 from auth.users where id=p_user_id and is_anonymous for update;
        if not found then raise exception 'anonymous account required'; end if;
      end $$;
      revoke all on function misaki_operations.assert_anonymous_user(uuid) from public,anon,authenticated;
      grant usage on schema misaki_operations,auth to service_role;
      grant execute on function misaki_operations.assert_anonymous_user(uuid) to service_role;
      grant select,insert,update on all tables in schema public to service_role;
      insert into auth.users values ('${id(1)}',true), ('${id(2)}',false), ('${id(3)}',true), ('${id(4)}',true);
      insert into public.daily_message_requests(request_id,user_id,allowed,processed)
      values ('${id(11)}','${id(1)}',true,true), ('${id(12)}','${id(1)}',true,true),
      ('${id(13)}','${id(2)}',true,true), ('${id(14)}','${id(3)}',true,true),
      ('${id(15)}','${id(4)}',true,true);
    `);
    await db.exec(writer);
    await db.exec('revoke all on function public.write_misaki_temporary_root(uuid,text,jsonb,uuid,boolean) from public,anon,authenticated; grant execute on function public.write_misaki_temporary_root(uuid,text,jsonb,uuid,boolean) to service_role');
    await db.exec(receipt);
    await db.exec(read('20261112081000_purge_expired_anonymous_root.sql'));
    await db.exec("insert into public.misaki_expired_temporary_root_users values ('"+id(3)+"')");
    await db.exec('set role service_role');
    await assert.rejects(complete(db,args(id(1),id(11))), /permission denied for table users/);
    const failed = (await db.query('select completed_at,temporary_result from public.daily_message_requests where request_id=$1',[id(11)])).rows[0];
    assert.equal(failed.completed_at,null); assert.equal(failed.temporary_result,null);
    await db.exec('reset role');
    await db.exec(read(migration));
    const perms = (await db.query(`select
      has_table_privilege('service_role','auth.users','SELECT') as auth_select,
      has_table_privilege('service_role','auth.users','UPDATE') as auth_update,
      has_function_privilege('anon','public.write_misaki_temporary_root(uuid,text,jsonb,uuid,boolean)','EXECUTE') as anon_execute,
      has_function_privilege('authenticated','public.write_misaki_temporary_root(uuid,text,jsonb,uuid,boolean)','EXECUTE') as authenticated_execute
    `)).rows[0];
    assert.deepEqual(perms,{auth_select:false,auth_update:false,anon_execute:false,authenticated_execute:false});
    await db.exec('set role service_role');
    assert.equal((await complete(db,args(id(1),id(11)))).rows[0].token,'sealed-token');
    const row = (await db.query('select completed_at,temporary_result,refunded_at from public.daily_message_requests where request_id=$1',[id(11)])).rows[0];
    assert.ok(row.completed_at); assert.equal(row.temporary_result,'sealed-token'); assert.equal(row.refunded_at,null);
    const before = (await db.query('select revision,expires_at from public.misaki_temporary_roots where user_id=$1',[id(1)])).rows[0];
    assert.equal((await complete(db,args(id(1),id(11)))).rows[0].token,'sealed-token');
    assert.deepEqual((await db.query('select revision,expires_at from public.misaki_temporary_roots where user_id=$1',[id(1)])).rows[0],before);
    await assert.rejects(complete(db,args(id(1),id(12))), /temporary state changed/);
    await assert.rejects(complete(db,args(id(2),id(13))), /anonymous account required/);
    await assert.rejects(complete(db,args(id(3),id(14))), /temporary state expired/);
    await assert.rejects(complete(db,args(id(4),id(15),null,{history:[],memory:[]})), /verified forget payload required/);
    assert.equal((await db.query('select count(*)::int as n from public.misaki_temporary_roots')).rows[0].n,1);
  } finally { await db.close(); }
});
