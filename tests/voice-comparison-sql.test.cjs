const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
test("proposed singleton schema restricts public access and stale CAS",async()=>{
 const {PGlite}=await import("@electric-sql/pglite");
 const db=new PGlite();
 try{
   await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
   await db.exec(readFileSync(join(__dirname,"../docs/sql/voice-comparison-state.proposed.sql"),"utf8"));
   await db.exec("set role service_role;");
   await db.exec("insert into public.misaki_voice_comparison_state values (1,0,'{\"revision\":0}');");
   await assert.rejects(db.exec("insert into public.misaki_voice_comparison_state values (2,0,'{\"revision\":0}');"));
   const a=await db.query("update public.misaki_voice_comparison_state set revision=1,state='{\"revision\":1}' where id=1 and revision=0 returning id");
   const b=await db.query("update public.misaki_voice_comparison_state set revision=1,state='{\"revision\":1}' where id=1 and revision=0 returning id");
   assert.equal(a.rows.length,1);assert.equal(b.rows.length,0);
   await assert.rejects(db.exec("update public.misaki_voice_comparison_state set revision=2,state='{\"revision\":null}' where id=1"));
   await db.exec("reset role; set role anon;");
   await assert.rejects(db.query("select * from public.misaki_voice_comparison_state"));
   await db.exec("reset role; set role authenticated;");
   await assert.rejects(db.query("select * from public.misaki_voice_comparison_state"));
 }finally{await db.close();}
});
