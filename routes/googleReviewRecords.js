/* =========================================================
   Global Concepts Media Operating System
   File: routes/googleReviewRecords.js
   Version: 1.0.2
   Status: Candidate — Priority 1
   Purpose: Authenticated, atomic individual review capture and reputation readback.
   Preserves legacy counts and includes weighted Quick Action notification counts.
   ========================================================= */

import { authorizeOsRequest } from "../shared/osAuth.js";
import { jsonResponse, logWorkerError } from "../shared/http.js";

const ACTION = "google-review-quick-action";
const LEGACY = "google_review_quick_action";
const STRUCTURED = "google_review_records";
const STATUS = new Set(["unverified","pending","published"]);
export const REVIEW_RECORD_OPERATIONS = new Set([
  "log_reviews","get_reputation_summary","list_reviews","update_review_response",
  "list_legacy_review_sources","get_review_source"
]);
const clean = value => String(value ?? "").trim();
const norm = value => clean(value).normalize("NFKC").replace(/\s+/g," ").toLowerCase();
const positiveId = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
const month = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(clean(value)) ? clean(value) : "";
function date(value) {
  const raw = clean(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "";
  const t = new Date(raw + "T00:00:00Z");
  return Number.isFinite(t.getTime()) && t.toISOString().slice(0,10) === raw ? raw : "";
}
function notificationDate(intake) {
  for (const value of [intake.source_date,intake.received_at]) {
    const direct = date(clean(value).slice(0,10));
    if (direct) return direct;
    const parsed = new Date(value || "");
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString().slice(0,10);
  }
  return "";
}
export function isGoogleReviewNotification(subjectValue,bodyValue,senderValue) {
  const subject=String(subjectValue??"").trim();
  const body=String(bodyValue??"");
  const sender=String(senderValue??"").trim();
  // Match the actual Google notification subject, not mentions of "Google review"
  // in project names, SEO reports, pull requests or quoted correspondence.
  const notificationSubject=/^[^\r\n]+,\s*you got \d+ new reviews?$/i.test(subject) ||
    /^[^\r\n]+?\s+left a review for\s+[^\r\n]+$/i.test(subject);
  if(!notificationSubject || /^(?:re|fw|fwd):/i.test(subject))return false;
  const googleSender=/(?:^|[<\s])[^<>\s@]+@(?:[a-z0-9-]+\.)*google\.com>?$/i.test(sender);
  // Some retained notifications lack sender metadata. Require both the exact
  // notification subject and Google's dedicated review-action template in that case.
  const googleReviewAction=/https:\/\/business\.google\.com\/[^\s<>)]+\/reviews(?:[/?#)\s]|$)/i.test(body) &&
    /\b(?:reply to (?:your reviews?|review)|see all reviews)\b/i.test(body);
  return googleSender || googleReviewAction;
}
function eligibleSource(intake) {
  return isGoogleReviewNotification(intake.subject,intake.body_text,intake.from_address);
}
const linked = intake => ["finding_id","communication_id","activity_record_id","investigation_id","work_item_id"]
  .some(key => intake[key] != null);
function sourceAllowed(intake, clientId) {
  if (!intake || !eligibleSource(intake) || linked(intake)) return false;
  if (intake.client_id != null && Number(intake.client_id) !== clientId) return false;
  return intake.processing_status === "ready_for_review" ||
    (intake.processing_status === "processed" &&
     [LEGACY,STRUCTURED].includes(intake.classification_source) && Number(intake.client_id) === clientId);
}
function profile(value) {
  if (value == null) return {total:null,rating:null,observedOn:null};
  const total = Number(value.total), rating = Number(value.rating);
  const observedOn = date(value.observedOn);
  if (clean(value.total) === "" || !Number.isSafeInteger(total) || total < 0 ||
      !Number.isFinite(rating) || rating < 1 || rating > 5 || !observedOn)
    throw Error("Enter a verified Google profile total, rating and observation date, or leave all three blank.");
  return {total,rating,observedOn};
}
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,"0")).join("");
}
export async function normalizeReviewRows(input, intake) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 20)
    throw Error("Enter between one and twenty individual reviews.");
  const fallback = notificationDate(intake);
  const keys = new Set(), ids = new Set(), result = [];
  for (const row of input) {
    const reviewer = clean(row?.reviewer), rating = Number(row?.rating);
    const reviewText = clean(row?.reviewText), platformReviewId = clean(row?.platformReviewId) || null;
    const reviewDate = date(row?.reviewDate) || null;
    const responseStatus = clean(row?.responseStatus);
    if (!reviewer || reviewer.length > 200 || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        reviewText.length > 12000 || (platformReviewId && platformReviewId.length > 500) ||
        (clean(row?.reviewDate) && !reviewDate) || !STATUS.has(responseStatus))
      throw Error("Every review needs a reviewer, a rating from 1–5, a valid date if known, and a response status.");
    if (!reviewDate && !fallback) throw Error("Supply the actual review date; the source notification date is unavailable.");
    const reviewKey = await digest(JSON.stringify([norm(reviewer),rating,norm(reviewText)]));
    if (keys.has(reviewKey) || (platformReviewId && ids.has(platformReviewId)))
      throw Error("Two entered rows appear to be the same review. Confirm distinct reviews before saving.");
    keys.add(reviewKey); if (platformReviewId) ids.add(platformReviewId);
    result.push({reviewer,rating,reviewText,platformReviewId,reviewDate,reviewKey,
      reviewMonth:(reviewDate || fallback).slice(0,7),
      dateBasis:reviewDate ? "review_date" : "notification_date",responseStatus});
  }
  return result;
}

export async function readReputationSummary(db, workspaceKey, clientId, reviewMonth) {
  const legacy = await db.prepare(
    "SELECT COUNT(*) AS count, COALESCE(SUM(CASE WHEN json_valid(ei.classification_json) THEN " +
    "CASE WHEN json_type(ei.classification_json,'$.reviewCount')='integer' " +
    "AND json_extract(ei.classification_json,'$.reviewCount') BETWEEN 1 AND 1000 " +
    "THEN json_extract(ei.classification_json,'$.reviewCount') ELSE 1 END ELSE 1 END),0) AS review_count " +
    "FROM email_intake ei WHERE ei.workspace_key=? AND ei.client_id=? " +
    "AND ei.processing_status='processed' AND ei.classification_source=? AND ei.classification_json LIKE ? " +
    "AND NOT EXISTS (SELECT 1 FROM google_review_batches b WHERE b.workspace_key=ei.workspace_key AND b.source_intake_id=ei.id)"
  ).bind(workspaceKey,clientId,LEGACY,'%\"reviewMonth\":\"'+reviewMonth+'\"%').first();
  const records = await db.prepare(
    "SELECT COUNT(*) AS count, AVG(rating) AS average_rating, " +
    "SUM(CASE WHEN response_status='published' THEN 1 ELSE 0 END) AS published, " +
    "SUM(CASE WHEN response_status='pending' THEN 1 ELSE 0 END) AS pending, " +
    "SUM(CASE WHEN response_status='unverified' THEN 1 ELSE 0 END) AS unverified, " +
    "SUM(CASE WHEN date_basis='notification_date' THEN 1 ELSE 0 END) AS notification_dated " +
    "FROM google_review_records WHERE workspace_key=? AND client_id=? AND review_month=?"
  ).bind(workspaceKey,clientId,reviewMonth).first();
  const open = await db.prepare(
    "SELECT COUNT(*) AS count FROM google_review_records WHERE workspace_key=? AND client_id=? AND response_status<>'published'"
  ).bind(workspaceKey,clientId).first();
  const snapshot = await db.prepare(
    "SELECT profile_total, profile_rating, profile_observed_on, source_intake_id FROM google_review_batches " +
    "WHERE workspace_key=? AND client_id=? AND profile_observed_on IS NOT NULL AND substr(profile_observed_on,1,7)<=? " +
    "ORDER BY profile_observed_on DESC,id DESC LIMIT 1"
  ).bind(workspaceKey,clientId,reviewMonth).first();
  const legacyCount=Number(legacy?.count||0), individualCount=Number(records?.count||0);
  const quickActionReviewCount=Number(legacy?.review_count||0);
  return {
    reviewMonth, monthlyCount:quickActionReviewCount+individualCount, legacyCount, quickActionReviewCount, individualCount,
    averageRating:records?.average_rating == null ? null : Number(records.average_rating),
    publishedCount:Number(records?.published||0), pendingCount:Number(records?.pending||0),
    unverifiedCount:Number(records?.unverified||0), notificationDatedCount:Number(records?.notification_dated||0),
    outstandingAllMonths:Number(open?.count||0),
    profileSnapshot:snapshot ? {total:Number(snapshot.profile_total),rating:Number(snapshot.profile_rating),
      observedOn:snapshot.profile_observed_on,sourceIntakeId:Number(snapshot.source_intake_id)} : null
  };
}
const sourceSql = "SELECT * FROM email_intake WHERE workspace_key=? AND id=?";
const getSource = (db,workspaceKey,id) => db.prepare(sourceSql).bind(workspaceKey,id).first();
const mapSource = row => ({id:Number(row.id),subject:row.subject,bodyText:String(row.body_text||"").slice(0,12000),
  sourceDate:row.source_date,receivedAt:row.received_at,clientId:Number(row.client_id||0)||null,
  sender:{address:row.from_address,name:row.from_name},processingStatus:row.processing_status});

async function readBatch(db, workspaceKey, intakeId) {
  return db.prepare("SELECT * FROM google_review_batches WHERE workspace_key=? AND source_intake_id=?")
    .bind(workspaceKey,intakeId).first();
}
async function batchRows(db,batchId) {
  const result=await db.prepare(
    "SELECT r.id,r.reviewer,r.rating,r.review_date,r.review_month,r.date_basis,r.review_text,r.response_status,"+
    "r.response_verified_at,r.source_intake_id FROM google_review_batch_items i JOIN google_review_records r ON r.id=i.review_id WHERE i.batch_id=? ORDER BY r.id"
  ).bind(batchId).all();
  return result.results || [];
}
function statusError(message,code=400) { const err=Error(message);err.status=code;return err; }
async function logReviews(db,body,identity,workspaceKey,clientId) {
  const intakeId=positiveId(body.intakeId);
  if (!intakeId || body.confirmSource !== true) throw statusError("Confirm the source email and correct client before saving.");
  const intake=await getSource(db,workspaceKey,intakeId);
  if (!sourceAllowed(intake,clientId)) throw statusError("This source is not an eligible Google review email for the selected client.",409);
  const existing=await readBatch(db,workspaceKey,intakeId);
  if (existing) {
    if (Number(existing.client_id)!==clientId) throw statusError("This intake is already associated with a different client.",409);
    const reviews=await batchRows(db,existing.id);
    return {intakeId,duplicate:true,newlyRecorded:0,reviews,months:await summaries(db,workspaceKey,clientId,reviews)};
  }
  const entries=await normalizeReviewRows(body.reviews,intake);
  const snapshot=profile(body.profileSnapshot);
  const nonce=crypto.randomUUID();
  // One transactional D1 batch. A unique source claim gates every subsequent write.
  // A duplicate review is linked to the new source, not counted again.
  const statements=[db.prepare(
    "INSERT INTO google_review_batches(workspace_key,client_id,source_intake_id,operation_token,recorded_by,profile_total,profile_rating,profile_observed_on) " +
    "SELECT ?,?,?,?,?,?,?,? FROM email_intake ei WHERE ei.id=? AND ei.workspace_key=? " +
    "AND (ei.client_id IS NULL OR ei.client_id=?) AND ei.finding_id IS NULL AND ei.communication_id IS NULL " +
    "AND ei.activity_record_id IS NULL AND ei.investigation_id IS NULL AND ei.work_item_id IS NULL " +
    "AND (ei.processing_status='ready_for_review' OR (ei.processing_status='processed' AND ei.classification_source=? AND ei.client_id=?)) " +
    "ON CONFLICT(workspace_key,source_intake_id) DO NOTHING"
  ).bind(workspaceKey,clientId,intakeId,nonce,identity.email,snapshot.total,snapshot.rating,snapshot.observedOn,
    intakeId,workspaceKey,clientId,LEGACY,clientId)];
  for (const entry of entries) {
    const verified=entry.responseStatus==="published";
    statements.push(db.prepare(
      "INSERT INTO google_review_records(workspace_key,client_id,source_intake_id,review_key,platform_review_id,reviewer,rating,review_date,review_month,date_basis,review_text,response_status,response_verified_at,response_verified_by,recorded_by) "+
      "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE NULL END,?,? "+
      "FROM google_review_batches WHERE workspace_key=? AND source_intake_id=? AND operation_token=? "+
      "ON CONFLICT DO NOTHING"
    ).bind(workspaceKey,clientId,intakeId,entry.reviewKey,entry.platformReviewId,entry.reviewer,entry.rating,
      entry.reviewDate,entry.reviewMonth,entry.dateBasis,entry.reviewText,entry.responseStatus,verified?1:0,verified?identity.email:null,identity.email,
      workspaceKey,intakeId,nonce));
    // Exactly one compatible existing record must resolve. NULL violates the NOT NULL constraint
    // and rolls back the entire batch if distinct known IDs/dates conflict or identity is ambiguous.
    statements.push(db.prepare(
      "INSERT INTO google_review_batch_items(batch_id,review_id) SELECT b.id,("+
      "SELECT CASE WHEN COUNT(*)=1 THEN MIN(r.id) ELSE NULL END FROM google_review_records r "+
      "WHERE r.workspace_key=b.workspace_key AND r.client_id=b.client_id "+
      "AND (r.review_key=? OR (? IS NOT NULL AND r.platform_review_id=?)) "+
      "AND (r.platform_review_id IS NULL OR ? IS NULL OR r.platform_review_id=?) "+
      "AND (r.review_date IS NULL OR ? IS NULL OR r.review_date=?)) "+
      "FROM google_review_batches b WHERE b.workspace_key=? AND b.source_intake_id=? AND b.operation_token=?"
    ).bind(entry.reviewKey,entry.platformReviewId,entry.platformReviewId,entry.platformReviewId,entry.platformReviewId,
      entry.reviewDate,entry.reviewDate,workspaceKey,intakeId,nonce));
  }
  statements.push(db.prepare(
    "UPDATE email_intake SET processing_status='processed',disposition='monitoring',classification_source=?, "+
    "classification_json=?,classification_confidence='high',client_id=?,processed_at=CURRENT_TIMESTAMP, "+
    "failure_stage=NULL,failure_message=NULL,updated_at=CURRENT_TIMESTAMP "+
    "WHERE id=? AND workspace_key=? AND processing_status='ready_for_review' "+
    "AND EXISTS (SELECT 1 FROM google_review_batches b WHERE b.workspace_key=? AND b.source_intake_id=? AND b.operation_token=?)"
  ).bind(STRUCTURED,JSON.stringify({route:STRUCTURED,evidenceRetained:true}),clientId,intakeId,workspaceKey,workspaceKey,intakeId,nonce));
  try { await db.batch(statements); }
  catch (error) {
    if (/constraint/i.test(String(error?.message||error)))
      throw statusError("Review identity conflicts with an existing review. Nothing was saved; check reviewer, date and Google review ID.",409);
    throw error;
  }
  const saved=await readBatch(db,workspaceKey,intakeId);
  if (!saved || Number(saved.client_id)!==clientId) throw statusError("Source changed before it could be saved. Refresh and review again.",409);
  const reviews=await batchRows(db,saved.id);
  const duplicate=saved.operation_token!==nonce;
  if (!duplicate && reviews.length!==entries.length) throw Error("Review batch readback could not be verified.");
  return {intakeId,duplicate,newlyRecorded:duplicate?0:reviews.filter(row=>Number(row.source_intake_id)===intakeId).length,
    reviews,months:await summaries(db,workspaceKey,clientId,reviews)};
}
async function summaries(db,workspaceKey,clientId,reviews) {
  return Promise.all([...new Set(reviews.map(r=>r.review_month))].map(m=>readReputationSummary(db,workspaceKey,clientId,m)));
}
export async function handleReviewRecords(body,env,requestId,request,db,client) {
  const operation=clean(body.operation);
  const send=(payload,status=200)=>jsonResponse({ok:status<400,requestId,action:ACTION,operation,...payload},status);
  let identity;
  try { identity=await authorizeOsRequest(request,env,db); }
  catch { return send({error:"Verified GCM OS Google sign-in required."},401); }
  const workspaceKey=clean(body.workspaceKey)||"gcm",clientId=Number(client.id);
  if (workspaceKey!=="gcm") return send({error:"Unknown workspace."},400);
  try {
    if (operation==="log_reviews") {
      let result;
      try { result=await logReviews(db,body,identity,workspaceKey,clientId); }
      catch(error) { if(error.status)throw error;
        if (/^Enter |^Every |^Supply |^Two entered/.test(error.message)) throw statusError(error.message);
        throw error;
      }
      return send({...result,clientId,clientName:client.name,evidenceRetained:true,
        findingCreated:false,communicationCreated:false,activityRecordCreated:false,investigationCreated:false,workItemCreated:false});
    }
    if (operation==="get_review_source") {
      const row=await getSource(db,workspaceKey,positiveId(body.intakeId));
      if (!sourceAllowed(row,clientId)) throw statusError("No eligible source for this client and intake ID.",404);
      return send({source:mapSource(row),alreadyLogged:Boolean(await readBatch(db,workspaceKey,row.id))});
    }
    if (operation==="update_review_response") {
      const id=positiveId(body.reviewId),status=clean(body.responseStatus);
      if (!id || !STATUS.has(status) || (status==="published" && body.confirmPublished!==true))
        throw statusError("Choose a response status and explicitly confirm publication if it is published.");
      const result=await db.prepare(
        "UPDATE google_review_records SET response_status=?,response_verified_at=CASE WHEN ?='published' THEN "+
        "COALESCE(response_verified_at,CURRENT_TIMESTAMP) ELSE NULL END,response_verified_by=CASE WHEN ?='published' "+
        "THEN COALESCE(response_verified_by,?) ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_key=? AND client_id=?"
      ).bind(status,status,status,identity.email,id,workspaceKey,clientId).run();
      if (Number(result?.meta?.changes||0)!==1) throw statusError("Review was not found for this client.",404);
      return send({reviewId:id,responseStatus:status});
    }
    const reviewMonth=month(body.reviewMonth);
    if (!reviewMonth) throw statusError("Choose a reporting month in YYYY-MM format.");
    if (operation==="get_reputation_summary")
      return send({clientId,...await readReputationSummary(db,workspaceKey,clientId,reviewMonth)});
    if (operation==="list_legacy_review_sources") {
      const result=await db.prepare(
        "SELECT ei.id,ei.subject,ei.source_date,ei.received_at FROM email_intake ei "+
        "WHERE ei.workspace_key=? AND ei.client_id=? AND ei.processing_status='processed' AND ei.classification_source=? "+
        "AND ei.classification_json LIKE ? AND NOT EXISTS (SELECT 1 FROM google_review_batches b WHERE b.workspace_key=ei.workspace_key AND b.source_intake_id=ei.id) "+
        "ORDER BY ei.id DESC LIMIT 100"
      ).bind(workspaceKey,clientId,LEGACY,'%\"reviewMonth\":\"'+reviewMonth+'\"%').all();
      return send({sources:result.results||[]});
    }
    if (operation==="list_reviews") {
      const outstanding=body.outstandingOnly===true;
      const offset=Math.max(0,Math.min(100000,Math.floor(Number(body.offset)||0)));
      const result=await db.prepare(
        "SELECT id,reviewer,rating,review_date,review_month,date_basis,review_text,response_status,response_verified_at,source_intake_id "+
        "FROM google_review_records WHERE workspace_key=? AND client_id=? "+
        (outstanding?"AND response_status<>'published' ":"AND review_month=? ")+
        "ORDER BY review_month DESC,id DESC LIMIT 101 OFFSET ?"
      ).bind(...(outstanding?[workspaceKey,clientId,offset]:[workspaceKey,clientId,reviewMonth,offset])).all();
      const rows=result.results||[];
      return send({clientId,reviews:rows.slice(0,100),hasMore:rows.length>100,
        summary:await readReputationSummary(db,workspaceKey,clientId,reviewMonth)});
    }
    throw statusError("Unsupported review operation.");
  } catch (error) {
    if (error.status) return send({error:error.message},error.status);
    logWorkerError({requestId,route:ACTION,stage:"google_review_records",error});
    return send({error:"Review operation could not be verified. Refresh the ledger before retrying."},500);
  }
}
