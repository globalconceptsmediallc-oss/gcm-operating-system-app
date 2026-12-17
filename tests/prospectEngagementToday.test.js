/* =========================================================
   Global Concepts Media Operating System
   File: tests/prospectEngagementToday.test.js
   Version: 1.4.2
   Status: Regression Test
   Purpose: Lock Today visibility for privacy-minimized tracked prospect opens.
   Change notes — 1.4.2:
   - Aligns Mission Control version lock and tests latest Investigation decisions, terminal-work protection and unchanged committed-work guidance.

   Change notes — 1.4.1:
   - Require a persistent Prospect Engagement panel and honest zero/unavailable states.

   Change notes — 1.4.0:
   - Closed / Archived Radar engagement omitted from live Today count.
   - Promoted Radar excluded while active formal Prospect remains visible.
   - Disposable SQLite regression confirms source activity history survives.

   Change notes — 1.3.0:
   - Held Radar and formal Prospect relationships must not create current Today engagement attention.
   - Engagement evidence remains durable in CRM history.

   Change notes — 1.2.2:
   - Removes the stale 3.5.x Today minor-version dependency.
   - Keeps this regression test focused on Prospect Engagement behavior across current Today 3.x releases.

   Change notes — 1.2.1:
   - Replaces the stale exact Today page lock with the 3.5.x release-family contract.
   ========================================================= */

import fs from "node:fs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const route = fs.readFileSync(new URL("../routes/missionControl.js", import.meta.url),"utf8");
const today = fs.readFileSync(new URL("../today.html", import.meta.url),"utf8");

assert.match(route,/Version: 7\.8\.6/);
assert.match(route,/loadRecentProspectEngagements/);
assert.match(route,/activity_type = 'concept_page_view'/);
assert.match(route,/datetime\('now', '-7 days'\)/);
assert.match(route,/LOWER\(COALESCE\(r\.status, 'radar'\)\) <> 'nurture'/);
assert.match(route,/LOWER\(COALESCE\(p\.status, 'active'\)\) <> 'nurture'/);
assert.match(route,/AND r\.archived_at IS NULL/);
assert.match(route,/AND r\.promoted_prospect_id IS NULL/);
assert.match(route,/recentProspectEngagements/);
assert.match(route,/businessName/);
assert.match(route,/viewedAt/);
assert.match(route,/contactName/);
assert.match(route,/contactEmail/);

assert.match(today,/Version: 3\.\d+\.\d+/);
assert.match(today,/id="prospect-open-panel"/);
assert.match(today,/id="prospect-open-list"/);
assert.match(today,/id="prospect-open-title"/);
assert.match(today,/class="panel prospect-open-panel" id="prospect-open-panel"/);
assert.doesNotMatch(today,/class="panel prospect-open-panel" hidden id="prospect-open-panel"/);
assert.match(today,/No tracked presentation visits in the last 7 days/);
assert.match(today,/Prospect engagement is currently unavailable/);
assert.match(today,/Checking tracked presentation visits/);
assert.match(today,/renderProspectEngagements/);
assert.match(today,/America\/New_York/);
assert.match(today,/const grouped = new Map\(\)/);
assert.match(today,/tracked opens/);
assert.match(today,/refreshProspectEngagements/);
assert.match(today,/setInterval\(refreshProspectEngagements, 60000\)/);
assert.match(today,/href="prospects\.html"/);


// Run the Mission Control query against a disposable SQLite fixture.
const queryMatch=route.match(/async function loadRecentProspectEngagements\(db\)\s*\{\s*return db\.prepare\(\x60([\s\S]+?)\x60\)\.all\(\);/);
assert.ok(queryMatch,"Source query must remain discoverable");
const sql=queryMatch[1],db=new DatabaseSync(":memory:");
try{
  db.exec([
    "CREATE TABLE crm_prospect_radar (id INTEGER PRIMARY KEY,business_name TEXT,contact_name TEXT,contact_email TEXT,status TEXT,archived_at TEXT,promoted_prospect_id INTEGER)",
    "CREATE TABLE crm_prospect_radar_activities (id INTEGER PRIMARY KEY,radar_id INTEGER,activity_type TEXT,promoted_prospect_activity_id INTEGER,occurred_at TEXT,subject TEXT,source_reference TEXT)",
    "CREATE TABLE crm_prospects (id INTEGER PRIMARY KEY,radar_id INTEGER,business_name TEXT,status TEXT)",
    "CREATE TABLE crm_prospect_contacts (id INTEGER PRIMARY KEY,prospect_id INTEGER,name TEXT,email TEXT,is_primary INTEGER)",
    "CREATE TABLE crm_prospect_activities (id INTEGER PRIMARY KEY,prospect_id INTEGER,activity_type TEXT,occurred_at TEXT,subject TEXT,source_reference TEXT)"
  ].join(";\n")+";");
  const add=db.prepare("INSERT INTO crm_prospect_radar(id,business_name,status,archived_at,promoted_prospect_id) VALUES(?,?,?,?,?)");
  add.run(1,"Active Local Lead","outreach",null,null);
  add.run(2,"EverHealth Institute","outreach","2026-10-15 09:00:00",null);
  add.run(3,"Held Lead","nurture",null,null);
  add.run(4,"Converted Radar","promoted",null,10);
  const view=db.prepare("INSERT INTO crm_prospect_radar_activities(id,radar_id,activity_type,occurred_at,subject) VALUES(?,?,'concept_page_view',datetime('now'),'Opened link')");
  for(let n=1;n<=4;n++)view.run(n,n);
  db.prepare("INSERT INTO crm_prospects(id,business_name,status) VALUES(10,'Converted Formal Prospect','active')").run();
  db.prepare("INSERT INTO crm_prospect_activities(id,prospect_id,activity_type,occurred_at,subject) VALUES(10,10,'concept_page_view',datetime('now'),'Opened formal link')").run();
  const active=db.prepare(sql).all();
  assert.deepEqual(active.map(v=>v.business_name).sort(),["Active Local Lead","Converted Formal Prospect"]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM crm_prospect_radar_activities").get().n,4);
  assert.equal(db.prepare("SELECT archived_at FROM crm_prospect_radar WHERE id=2").get().archived_at,"2026-10-15 09:00:00");
  db.prepare("UPDATE crm_prospect_radar SET archived_at=NULL WHERE id=2").run();
  assert.ok(db.prepare(sql).all().some(v=>v.business_name==="EverHealth Institute"),"Reopened Radar appears again");
}finally{db.close();}
console.log("PASS archived EverHealth excluded from live Today engagement count; history preserved");

console.log("PASS Today surfaces recent tracked prospect concept opens with business and timestamp");

/* Exercise the actual latest-progress and decision mapping against private, disposable SQLite data. */
const currentSource=route.slice(route.indexOf("async function loadCurrentInvestigationProgress("),route.indexOf("function buildClientWorkspaceHref("));
const helpers=route.slice(route.indexOf("function buildWorkHref("));
assert.ok(currentSource.includes("function mapHighestPriorityDecision"));
const decisionLogic=new Function("rowsOf",currentSource+"\n"+helpers+"\nreturn {loadCurrentInvestigationProgress,mapHighestPriorityDecision};")(r=>r.results);
const decisionDb=new DatabaseSync(":memory:");
try{
  decisionDb.exec("CREATE TABLE evidence (id INTEGER PRIMARY KEY, client_id INTEGER, investigation_id INTEGER, evidence_type TEXT, captured_at TEXT, raw_data TEXT, description TEXT); CREATE TABLE work_items (id INTEGER PRIMARY KEY, client_id INTEGER, investigation_id INTEGER, title TEXT, status TEXT);");
  const insert=decisionDb.prepare("INSERT INTO evidence VALUES (?,?,?,?,?,?,?)");
  const addProgress=(id,client,investigation,date,obj,description="")=>insert.run(id,client,investigation,"investigation_progress",date,JSON.stringify(obj),description);
  const old={nextQuestion:"Commercial Locksmith Page Optimization",nextEvidence:"Refine commercial page"};
  const latest={nextQuestion:"Which legitimate partnerships offer the strongest opportunity?",nextEvidence:"Review competitive backlink findings."};
  addProgress(1,2,126,"2026-12-16 21:30:53",old);
  addProgress(2,2,126,"2026-12-17 10:18:03",latest);
  addProgress(3,3,126,"2026-12-17 11:00:00",{nextQuestion:"Other client"});
  addProgress(4,2,127,"2026-12-17 11:00:00",{nextQuestion:"Other investigation"});
  decisionDb.prepare("INSERT INTO work_items VALUES (?,?,?,?,?)").run(78,2,126,old.nextQuestion,"completed");
  const adapter={prepare(sql){return {bind(...args){const stmt=decisionDb.prepare(sql);return {first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)})};}};}};
  const row={record_type:"investigation",record_id:126,client_id:2,client_code:"A1",client_name:"A1",title:"Strategic investigation",why_it_matters:old.nextEvidence,evidence_summary:"Work Items completed."};
  const map=async()=>decisionLogic.mapHighestPriorityDecision(row,await decisionLogic.loadCurrentInvestigationProgress(adapter,row));
  let current=await map();
  assert.equal(current.why,latest.nextQuestion);
  assert.equal(current.nextAction.guidance,latest.nextEvidence);
  assert.equal(current.evidence.summary,row.evidence_summary);
  assert.equal(current.nextAction.href,"work.html?client=A1&investigation=126");
  assert.equal(decisionDb.prepare("SELECT COUNT(*) AS n FROM evidence").get().n,4);
  assert.equal(decisionDb.prepare("SELECT status FROM work_items WHERE id=78").get().status,"completed");
  decisionDb.prepare("DELETE FROM evidence WHERE id=2").run();
  current=await map();assert.match(current.why,/terminal/);assert.match(current.nextAction.guidance,/Do not repeat completed work/);
  insert.run(5,2,126,"investigation_progress","2026-12-17 10:18:03","invalid","What We Know: Facts\n\nNext Question: Legacy question\n\nNext Evidence: Legacy evidence");
  current=await map();assert.equal(current.why,"Legacy question");assert.equal(current.nextAction.guidance,"Legacy evidence");
  const noProgress={...row,record_id:999};
  assert.equal(decisionLogic.mapHighestPriorityDecision(noProgress,await decisionLogic.loadCurrentInvestigationProgress(adapter,noProgress)).why,old.nextEvidence);
  const work=decisionLogic.mapHighestPriorityDecision({...row,record_type:"work_item",record_id:77,investigation_id:126,why_it_matters:"Work impact"});
  assert.equal(work.why,"Work impact");assert.match(work.nextAction.guidance,/committed work item/);
  assert.match(today,/decision\?\.nextAction\?\.guidance/);
}finally{decisionDb.close();}
console.log("PASS current Investigation Progress overrides stale recommendation and prevents terminal-work duplication");
