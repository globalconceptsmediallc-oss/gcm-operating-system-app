/* =========================================================
   Global Concepts Media Operating System
   File: tests/googleReviewRecords.test.js
   Version: 1.1.0
   Purpose: Exercise real SQLite transactions through a D1-compatible adapter.
   All client and review identities below are synthetic; no production writes.
   ========================================================= */
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleGoogleReviewQuickAction, reviewCountFromNotification } from "../routes/googleReviewQuickAction.js";
import { createOsSessionToken } from "../shared/osAuth.js";
import vm from "node:vm";
import { normalizeReviewRows, isGoogleReviewNotification } from "../routes/googleReviewRecords.js";

const sql = new DatabaseSync(":memory:");
sql.exec("PRAGMA foreign_keys=ON; CREATE TABLE clients(id INTEGER PRIMARY KEY,client_code TEXT,name TEXT); "+
  "CREATE TABLE communications(id INTEGER PRIMARY KEY); CREATE TABLE activity_records(id INTEGER PRIMARY KEY); "+
  "CREATE TABLE investigations(id INTEGER PRIMARY KEY); CREATE TABLE work_items(id INTEGER PRIMARY KEY); "+
  "CREATE TABLE gmail_connections(account_email TEXT); "+
  "INSERT INTO clients VALUES(1,'TEST','Synthetic Client'),(2,'OTHER','Other Synthetic Client'); "+
  "INSERT INTO gmail_connections VALUES('operator@example.test');");
sql.exec(fs.readFileSync(new URL("../migrations/0017_universal_email_intake.sql",import.meta.url),"utf8"));
sql.exec("ALTER TABLE email_intake ADD COLUMN finding_id INTEGER;");
const migration=fs.readFileSync(new URL("../migrations/0048_google_review_records.sql",import.meta.url),"utf8");
sql.exec(migration);
sql.exec(migration); // additive and safe to apply again
const db={
  prepare(query){
    const stmt=sql.prepare(query);
    const bound=(...args)=>({
      first:async()=>stmt.get(...args)??null,
      all:async()=>({results:stmt.all(...args)}),
      run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})
    });
    return {bind:bound,...bound()};
  },
  async batch(stmts){
    sql.exec("BEGIN");
    try{const results=[];for(const s of stmts)results.push(await s.run());sql.exec("COMMIT");return results;}
    catch(error){sql.exec("ROLLBACK");throw error;}
  }
};
const env={DB:db,OS_SESSION_SECRET:"synthetic-review-test-secret"};
const token=await createOsSessionToken({email:"operator@example.test",secret:env.OS_SESSION_SECRET});
const request=new Request("https://example.test",{headers:{Authorization:"Bearer "+token}});
async function call(operation,extra={},auth=true){
  const response=await handleGoogleReviewQuickAction({operation,clientId:1,workspaceKey:"gcm",...extra},env,"test",auth?request:new Request("https://example.test"));
  return {http:response.status,...await response.json()};
}
function stage(id,options={}){
  sql.prepare("INSERT INTO email_intake(id,workspace_key,dedupe_key,received_at,source_date,from_address,subject,body_text,processing_status,client_id,classification_source,classification_json,communication_id) VALUES(?,'gcm',?,'2026-12-03T14:00:00Z','2026-12-03',?,?,?, ?,?,?,?,?)")
    .run(id,"synthetic-"+id,options.sender??"notify@google.com",options.subject||"Synthetic Client, you got 2 new reviews",options.body??"Google Business Profile new reviews",options.status||"ready_for_review",
      options.client??null,options.classification??null,options.json??null,options.communication??null);
}
function entry(reviewer,extra={}){
  return {reviewer,rating:5,reviewDate:"2026-12-02",reviewText:"Synthetic review text",
    responseStatus:"unverified",...extra};
}
const a=entry("Test Reviewer Alpha",{platformReviewId:"synthetic-alpha"});
const b=entry("Test Reviewer Beta",{reviewDate:"",reviewText:""});
const capture=(intakeId,reviews,extra={})=>call("log_reviews",{intakeId,confirmSource:true,reviews,...extra});
const summary=async()=>call("get_reputation_summary",{reviewMonth:"2026-12"});
const count=()=>sql.prepare("SELECT COUNT(*) AS count FROM google_review_records").get().count;
const state=id=>sql.prepare("SELECT processing_status,classification_source,classification_json FROM email_intake WHERE id=?").get(id);

stage(1);
assert.equal((await call("list_reviews",{reviewMonth:"2026-12"},false)).http,401);
assert.equal((await call("log_reviews",{intakeId:1,confirmSource:true,reviews:[a,b]},false)).http,401);
assert.equal(count(),0);
assert.equal((await capture(1,[a,b],{confirmSource:false})).http,400);
assert.equal((await capture(1,[a,a])).http,400);
assert.equal((await capture(1,[entry("Invalid",{rating:0})])).http,400);
assert.equal((await capture(1,[entry("Invalid",{reviewDate:"2026-02-30"})])).http,400);
assert.equal((await capture(1,[a,b],{profileSnapshot:{total:"",rating:4.6,observedOn:"2026-12-03"}})).http,400);
assert.equal(count(),0);
const first=await capture(1,[a,b],{profileSnapshot:{total:120,rating:4.6,observedOn:"2026-12-03"}});
assert.equal(first.http,200,JSON.stringify(first));
assert.equal(first.newlyRecorded,2);
assert.equal(first.reviews.length,2);
assert.equal(first.communicationCreated,false);
assert.equal(state(1).processing_status,"processed");
assert.equal(state(1).classification_source,"google_review_records");
assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM google_review_batches").get().count,1);
assert.equal(count(),2);
let metrics=await summary();
assert.equal(metrics.individualCount,2);
assert.equal(metrics.monthlyCount,2);
assert.equal(metrics.legacyCount,0);
assert.equal(metrics.notificationDatedCount,1);
assert.equal(metrics.unverifiedCount,2);
assert.equal(metrics.publishedCount,0);
assert.equal(metrics.averageRating,5);
assert.equal(metrics.profileSnapshot.total,120);
assert.equal(metrics.profileSnapshot.rating,4.6);
assert.equal((await call("get_month_count",{reviewMonth:"2026-12"},false)).monthlyCount,2);

const replay=await capture(1,[a,b]);
assert.equal(replay.duplicate,true);
assert.equal(replay.newlyRecorded,0);
assert.equal(count(),2);

stage(2);
const repeatedNotification=await capture(2,[a,b]);
assert.equal(repeatedNotification.http,200,JSON.stringify(repeatedNotification));
assert.equal(repeatedNotification.newlyRecorded,0);
assert.equal(repeatedNotification.reviews.length,2);
assert.equal(state(2).processing_status,"processed");
assert.equal(count(),2);
assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM google_review_batch_items").get().count,4);

const reviewId=first.reviews[0].id;
assert.equal((await call("update_review_response",{reviewId,responseStatus:"published"})).http,400);
assert.equal((await call("update_review_response",{clientId:2,reviewId,responseStatus:"published",confirmPublished:true})).http,404);
assert.equal((await call("update_review_response",{reviewId,responseStatus:"published",confirmPublished:true},false)).http,401);
assert.equal((await call("update_review_response",{reviewId,responseStatus:"published",confirmPublished:true})).http,200);
metrics=await summary();
assert.equal(metrics.publishedCount,1);
assert.equal(metrics.unverifiedCount,1);
assert.equal(metrics.outstandingAllMonths,1);
const list=await call("list_reviews",{reviewMonth:"2026-12",outstandingOnly:true});
assert.equal(list.reviews.length,1);
assert.equal(list.reviews[0].reviewer,"Test Reviewer Beta");
assert.equal((await call("list_reviews",{clientId:2,reviewMonth:"2026-12"})).reviews.length,0);

stage(3,{client:2});
assert.equal((await capture(3,[a,b])).http,409);
assert.equal(state(3).processing_status,"ready_for_review");
stage(4);
const conflict=await capture(4,[entry("New Synthetic Review"),{...a,reviewDate:"2026-12-01"}]);
assert.equal(conflict.http,409,JSON.stringify(conflict));
assert.equal(state(4).processing_status,"ready_for_review");
assert.equal(count(),2,"The first insert must also roll back");
assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM google_review_batches").get().count,2);

stage(5,{subject:"Legacy Reviewer left a review for Synthetic Client"});
const legacy=await call("count_and_close",{intakeId:5,reviewMonth:"2026-12"},false);
assert.equal(legacy.http,200,JSON.stringify(legacy));
assert.equal(legacy.monthlyCount,3);
assert.equal((await call("count_and_close",{intakeId:5,reviewMonth:"2026-12"},false)).duplicate,true);
const before=state(5);
assert.equal((await summary()).legacyCount,1);
const prior=await call("list_legacy_review_sources",{reviewMonth:"2026-12"});
assert.equal(prior.sources.length,1);
assert.equal(prior.sources[0].id,5);
assert.equal((await call("get_review_source",{intakeId:5})).source.id,5);
const recovered=await capture(5,[entry("Historical Synthetic Alpha"),entry("Historical Synthetic Beta")]);
assert.equal(recovered.http,200,JSON.stringify(recovered));
assert.equal(recovered.newlyRecorded,2);
assert.deepEqual(state(5),before,"Historical email classification must not be rewritten");
metrics=await summary();
assert.equal(metrics.individualCount,4);
assert.equal(metrics.legacyCount,0);
assert.equal(metrics.monthlyCount,4);
assert.equal((await call("list_legacy_review_sources",{reviewMonth:"2026-12"})).sources.length,0);
assert.equal((await capture(5,[a,b])).duplicate,true);
assert.equal(count(),4);

sql.exec("INSERT INTO communications VALUES(1)");
stage(6,{communication:1});
assert.equal((await capture(6,[entry("Linked Synthetic Review")])).http,409);
assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM communications").get().count,1);
assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM work_items").get().count,0);
assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM investigations").get().count,0);

stage(7);
const otherMonth=await capture(7,[entry("November Reviewer",{reviewDate:"2026-11-30",rating:2,responseStatus:"pending"})]);
assert.equal(otherMonth.http,200,JSON.stringify(otherMonth));
assert.equal(otherMonth.months[0].reviewMonth,"2026-11");
assert.equal(otherMonth.months[0].averageRating,2);
assert.equal((await summary()).monthlyCount,4);
assert.equal((await summary()).outstandingAllMonths,4);
assert.equal((await call("list_reviews",{reviewMonth:"2026-12",outstandingOnly:true})).reviews.length,4);

await assert.rejects(normalizeReviewRows([entry("Same",{reviewText:"same"}) ,entry(" same ",{reviewText:" SAME "})],{source_date:"2026-12-03"}));
const ui=fs.readFileSync(new URL("../shared/today-email-intake.js",import.meta.url),"utf8");
assert.doesNotMatch(ui,/function installReviewLedger|function buildReviewBatchEditor|function attachMultipleReviewAction|function reviewApi\(/);
assert.match(ui,/expectedReviewCount:review.count/);
assert.match(ui,/Mark Responded & Count "\+review.count\+" Reviews"/);
assert.match(ui,/cleanupProcessedIntake\(intakeId\)/);

stage(8,{sender:"notifications@github.com",subject:"[owner/repo] PR run failed: Priority 1 — Multiple Google Review Quick Action",body:"Pull request title: Multiple Google Review Quick Action"});
assert.equal((await capture(8,[entry("False Positive")])).http,409);
assert.equal(state(8).processing_status,"ready_for_review");
const cases=[
  ["Synthetic Client, you got 2 new reviews","Reply to your reviews\n[See all reviews](https://business.google.com/n/123/reviews?fid=456)","",true],
  ["A Reviewer left a review for Synthetic Client","","businessprofile-noreply@google.com",true],
  ["[owner/repo] PR run failed: Website Intelligence Engine Tests - Priority 1 — Multiple Google Review Quick Action","Google review", "notifications@github.com",false],
  ["[owner/repo] PR run failed: Growth Interpretation Pre-Deploy Check - Priority 1 — Multiple Google Review Quick Action","Google reviews", "notifications@github.com",false],
  ["[owner/repo] PR run failed: GCM Worker Deploy - Priority 1 — Multiple Google Review Quick Action","Google Business Profile", "notifications@github.com",false],
  ["Re: [owner/repo] Priority 1 — Multiple Google Review Quick Action (PR #75)","See all reviews", "notifications@github.com",false],
  ["Open Box steals","", "merchant@example.test",false],
  ["Google review tips","See all reviews", "marketing@google.com",false],
  ["Synthetic Client, you got 2 new reviews","See all reviews https://business.google.com.example.test/n/123/reviews","sender@example.test",false]
];
const uiDetector=ui.match(/  function isGoogleReviewNotification\([\s\S]*?\n  \}/)?.[0];
assert.ok(uiDetector,"Browser notification detector missing");
const browserDetector=vm.runInNewContext("("+uiDetector.trim()+")");
for(const [subject,body,sender,expected] of cases){
  assert.equal(isGoogleReviewNotification(subject,body,sender),expected,subject);
  assert.equal(browserDetector(subject,body,sender),expected,subject);
}
console.log("PASS source classification: genuine review digest and single notification accepted; GitHub notifications and generic mentions rejected by browser and Worker");


// Preserve an actual historical classification lacking reviewCount.
stage(9,{subject:"Legacy Single left a review for Other Synthetic Client",client:2,status:"processed",
  classification:"google_review_quick_action",json:JSON.stringify({reviewMonth:"2026-12",responded:true})});
const otherCount=()=>call("get_month_count",{clientId:2,reviewMonth:"2026-12"},false);
assert.equal((await otherCount()).monthlyCount,1);
const realTemplate="Reply to your reviews\n2 people reviewed\nyour business recently\n2 five-star reviews\n[See all reviews](https://business.google.com/n/123/reviews?fid=456)";
const countCall=(intakeId,expectedReviewCount,clientId=2)=>call("count_and_close",
  {intakeId,clientId,reviewMonth:"2026-12",expectedReviewCount},false);
stage(10,{client:2,subject:"Other Synthetic Client, you got 2 new reviews",body:realTemplate,sender:""});
assert.equal((await countCall(10,1)).http,409,"A mismatched browser count cannot change records");
assert.equal(state(10).processing_status,"ready_for_review");
const two=await countCall(10,2);
assert.equal(two.http,200,JSON.stringify(two));
assert.equal(two.reviewCount,2);
assert.equal(two.monthlyCount,3);
assert.equal(JSON.parse(state(10).classification_json).reviewCount,2);
const twice=await countCall(10,2);
assert.equal(twice.duplicate,true);
assert.equal(twice.monthlyCount,3);
assert.equal((await countCall(10,2,1)).http,409);
assert.equal(count(),5,"Simple counts must not create individual ledger rows");
stage(11,{client:2,subject:"Another Reviewer left a review for Other Synthetic Client"});
const single=await countCall(11,1);
assert.equal(single.monthlyCount,4);
assert.equal(single.reviewCount,1);
stage(12,{client:2,subject:"Other Synthetic Client, you got 5 new reviews"});
assert.equal((await countCall(12,5)).monthlyCount,9);
stage(13,{client:2,subject:"[owner/repo] PR run failed: Multiple Google Review Quick Action",sender:"notifications@github.com"});
assert.equal((await countCall(13,2)).http,409);
assert.equal(state(13).processing_status,"ready_for_review");
assert.equal((await otherCount()).monthlyCount,9);
assert.equal((await summary()).monthlyCount,4,"Other client remains unchanged");
assert.equal((await call("get_month_count",{clientId:2,reviewMonth:"2026-11"},false)).monthlyCount,0);
const parser=ui.match(/  function reviewCountFromNotification\([\s\S]*?\n  \}/)?.[0];
assert.ok(parser);
const browserCount=vm.runInNewContext("("+parser.trim()+")",{isGoogleReviewNotification:browserDetector});
for(const [subject,body,sender,expected] of [
 ["Other Synthetic Client, you got 2 new reviews",realTemplate,"",2],
 ["A Reviewer left a review for Other Synthetic Client","","businessprofile-noreply@google.com",1],
 ["Other Synthetic Client, you got 5 new reviews","","businessprofile-noreply@google.com",5],
 ["Other Synthetic Client, you got 3 new reviews","","businessprofile-noreply@google.com",3],
 ["Other Synthetic Client, you got 2 new reviews","","notifications@github.com",0],
 ["[owner/repo] PR run failed: Multiple Google Review Quick Action","","notifications@github.com",0],
 ["Other Synthetic Client, you got 0 new reviews","","businessprofile-noreply@google.com",0]
]){
  assert.equal(reviewCountFromNotification(subject,body,sender),expected);
  assert.equal(browserCount(subject,body,sender),expected);
}
console.log("PASS simple Quick Action: historical count 1 + digest 2 = 3; repeated intake remains 3; single and five-review notifications add correctly; no ledger writes or sign-in");

console.log("PASS review ledger: transactional capture, source and cross-source deduplication, independent publication, legacy recovery, client isolation and monthly reputation");
sql.close();
