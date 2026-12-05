/* =========================================================
   Global Concepts Media Operating System
   File: routes/googleReviewQuickAction.js
   Version: 1.2.0
   Status: Production Road-Test Candidate
   Sprint: Google Review Quick Action
   Purpose:
   Handle routine Google Business Profile review notifications without sending
   them through the full Finding / Communication / Investigation / Work flow.
   The source email remains durable evidence in email_intake. The only business
   metric is the monthly number of reviews, not notifications. Count is derived
   from the retained source email; old counts and detailed records stay intact.
   ========================================================= */

import { ACTIONS, VERSION } from "../shared/config.js";
import { getDatabase } from "../shared/database.js";
import { jsonResponse, logWorkerError, safeErrorMessage } from "../shared/http.js";

import { REVIEW_RECORD_OPERATIONS, handleReviewRecords, readReputationSummary, isGoogleReviewNotification } from "./googleReviewRecords.js";

export const GOOGLE_REVIEW_QUICK_ACTION_VERSION = "1.2.0";

const CLASSIFICATION_SOURCE = "google_review_quick_action";

export function reviewCountFromNotification(subjectValue,bodyValue,senderValue) {
  const subject=String(subjectValue??"").trim();
  if (/^(?:re|fw|fwd):/i.test(subject)) return 0;
  // Keep the original single-review subject contract.
  if (/^[^\r\n]+?\s+left a review for\s+[^\r\n]+$/i.test(subject)) return 1;
  const match=subject.match(/^[^\r\n]+,\s*you got (\d+) new reviews?$/i);
  if(!match || !isGoogleReviewNotification(subject,bodyValue,senderValue)) return 0;
  const count=Number(match[1]);
  return Number.isSafeInteger(count)&&count>=1&&count<=1000?count:0;
}

function storedReviewCount(intake) {
  try {
    const value=JSON.parse(intake.classification_json||"{}").reviewCount;
    return Number.isSafeInteger(value)&&value>=1&&value<=1000?value:1;
  } catch { return 1; }
}
function storedReviewMonth(intake) {
  try {return normalizeMonth(JSON.parse(intake.classification_json||"{}").reviewMonth);}
  catch {return "";}
}

export async function handleGoogleReviewQuickAction(body, env, requestId, request) {
  const db = getDatabase(env);

  if (!db || typeof db.prepare !== "function") {
    return jsonResponse({
      ok:false,
      requestId,
      action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
      error:"The production D1 binding is unavailable."
    },503);
  }

  const operation = clean(body?.operation).toLowerCase();
  const workspaceKey = clean(body?.workspaceKey) || "gcm";
  const clientId = Number(body?.clientId);

  if (!Number.isInteger(clientId) || clientId <= 0) {
    return jsonResponse({
      ok:false,
      requestId,
      action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
      error:"Choose the client before handling this review."
    },400);
  }

  try {
    const client = await db.prepare(`
      SELECT id, client_code, name
      FROM clients
      WHERE id = ?
      LIMIT 1
    `).bind(clientId).first();

    if (!client) {
      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:`Client #${clientId} was not found.`
      },404);
    }

    if (REVIEW_RECORD_OPERATIONS.has(operation)) {
      return await handleReviewRecords(body, env, requestId, request, db, client);
    }

    if (operation === "get_month_count") {
      const reviewMonth = normalizeMonth(body?.reviewMonth);

      if (!reviewMonth) {
        return jsonResponse({
          ok:false,
          requestId,
          action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
          error:"A reviewMonth in YYYY-MM format is required."
        },400);
      }

      const monthlyCount = await getMonthlyCount(
        db,
        workspaceKey,
        clientId,
        reviewMonth
      );

      return jsonResponse({
        ok:true,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        googleReviewQuickActionVersion:GOOGLE_REVIEW_QUICK_ACTION_VERSION,
        operation,
        workspaceKey,
        clientId,
        clientName:client.name || client.client_code || `Client #${clientId}`,
        reviewMonth,
        monthlyCount
      });
    }

    if (operation !== "count_and_close") {
      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:"Supported operations are get_month_count and count_and_close."
      },400);
    }

    const intakeId = Number(body?.intakeId);

    if (!Number.isInteger(intakeId) || intakeId <= 0) {
      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:"A valid intakeId is required."
      },400);
    }

    const intake = await loadIntake(db, intakeId, workspaceKey);

    if (!intake) {
      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:`Email intake record #${intakeId} was not found.`
      },404);
    }

    if (intake.client_id != null && Number(intake.client_id) !== clientId) {
      return jsonResponse({ok:false,requestId,action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:"This notification is already associated with a different client."},409);
    }
    const reviewMonth =
      (intake.processing_status === "processed" ? storedReviewMonth(intake) : "") ||
      monthFromDate(intake.source_date) ||
      monthFromDate(intake.received_at) ||
      normalizeMonth(body?.reviewMonth);

    if (!reviewMonth) {
      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:"The review month could not be determined from the source email."
      },400);
    }

    if (
      intake.processing_status === "processed" &&
      intake.classification_source === CLASSIFICATION_SOURCE
    ) {
      const monthlyCount = await getMonthlyCount(
        db,
        workspaceKey,
        Number(intake.client_id || clientId),
        reviewMonth
      );

      return success({
        requestId,
        workspaceKey,
        intakeId,
        client,
        reviewMonth,
        monthlyCount,
        reviewCount:storedReviewCount(intake),
        duplicate:true
      });
    }

    if (intake.processing_status !== "ready_for_review") {
      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:`Email intake record #${intakeId} is not ready for review.`,
        processingStatus:intake.processing_status || null
      },409);
    }

    if (hasDownstreamLink(intake)) {
      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:"Google Review Quick Action was blocked because this intake already has a downstream OS record."
      },409);
    }

    const reviewCount=reviewCountFromNotification(intake.subject,intake.body_text,intake.from_address);
    if (!reviewCount || (body?.expectedReviewCount != null && Number(body.expectedReviewCount)!==reviewCount)) {
      return jsonResponse({ok:false,requestId,action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:"The number of reviews could not be verified from this notification. Refresh Intake and review the source."},409);
    }
    const classificationJson = JSON.stringify({
      route:"google_review_quick_action",
      metric:"monthly_review_count",
      reviewMonth,
      reviewCount,
      responded:true,
      operator:"human",
      evidenceRetained:true
    });

    const update = await db.prepare(`
      UPDATE email_intake
      SET
        processing_status = 'processed',
        disposition = 'monitoring',
        classification_source = ?,
        classification_json = ?,
        classification_confidence = 'high',
        client_id = ?,
        processed_at = CURRENT_TIMESTAMP,
        failure_stage = NULL,
        failure_message = NULL,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
        AND workspace_key = ?
        AND processing_status = 'ready_for_review'
        AND (client_id IS NULL OR client_id = ?)
        AND finding_id IS NULL
        AND communication_id IS NULL
        AND activity_record_id IS NULL
        AND investigation_id IS NULL
        AND work_item_id IS NULL
    `).bind(
      CLASSIFICATION_SOURCE,
      classificationJson,
      clientId,
      intakeId,
      workspaceKey,
      clientId
    ).run();

    if (Number(update?.meta?.changes || 0) !== 1) {
      const reconciled = await loadIntake(db, intakeId, workspaceKey);

      if (
        reconciled?.processing_status === "processed" &&
        reconciled?.classification_source === CLASSIFICATION_SOURCE &&
        Number(reconciled.client_id) === clientId
      ) {
        const monthlyCount = await getMonthlyCount(
          db,
          workspaceKey,
          Number(reconciled.client_id || clientId),
          reviewMonth
        );

        return success({
          requestId,
          workspaceKey,
          intakeId,
          client,
          reviewMonth,
          monthlyCount,
          reviewCount:storedReviewCount(reconciled),
          duplicate:true
        });
      }

      return jsonResponse({
        ok:false,
        requestId,
        action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
        error:"The review intake changed before it could be counted. Refresh Intake and try again."
      },409);
    }

    const monthlyCount = await getMonthlyCount(
      db,
      workspaceKey,
      clientId,
      reviewMonth
    );

    return success({
      requestId,
      workspaceKey,
      intakeId,
      client,
      reviewMonth,
      monthlyCount,
      reviewCount,
      duplicate:false
    });
  } catch (error) {
    logWorkerError({
      requestId,
      route:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
      stage:"d1_google_review_quick_action",
      error
    });

    return jsonResponse({
      ok:false,
      requestId,
      action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
      error:safeErrorMessage(error)
    },500);
  }
}

async function loadIntake(db, intakeId, workspaceKey) {
  return db.prepare(`
    SELECT
      id,
      workspace_key,
      received_at,
      source_date,
      processing_status,
      disposition,
      classification_source,
      classification_json,
      subject,
      body_text,
      from_address,
      client_id,
      finding_id,
      communication_id,
      activity_record_id,
      investigation_id,
      work_item_id
    FROM email_intake
    WHERE id = ?
      AND workspace_key = ?
    LIMIT 1
  `).bind(intakeId, workspaceKey).first();
}

async function getMonthlyCount(db, workspaceKey, clientId, reviewMonth) {
  const summary = await readReputationSummary(db, workspaceKey, clientId, reviewMonth);
  return summary.monthlyCount;
}

function hasDownstreamLink(record) {
  return [
    record?.finding_id,
    record?.communication_id,
    record?.activity_record_id,
    record?.investigation_id,
    record?.work_item_id
  ].some(value => value !== null && value !== undefined);
}

function monthFromDate(value) {
  const raw = clean(value);
  const direct = raw.match(/^(\d{4}-\d{2})/);
  if (direct?.[1]) return direct[1];

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";

  return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2,"0")}`;
}

function normalizeMonth(value) {
  const raw = clean(value);
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : "";
}

function success({
  requestId,
  workspaceKey,
  intakeId,
  client,
  reviewMonth,
  monthlyCount,
  reviewCount,
  duplicate
}) {
  return jsonResponse({
    ok:true,
    requestId,
    action:ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
    version:VERSION,
    googleReviewQuickActionVersion:GOOGLE_REVIEW_QUICK_ACTION_VERSION,
    operation:"count_and_close",
    workspaceKey,
    intakeId,
    clientId:Number(client.id),
    clientName:client.name || client.client_code || `Client #${client.id}`,
    reviewMonth,
    monthlyCount,
    reviewCount,
    duplicate:Boolean(duplicate),
    evidenceRetained:true,
    findingCreated:false,
    communicationCreated:false,
    activityRecordCreated:false,
    investigationCreated:false,
    workItemCreated:false
  });
}

function clean(value) {
  return String(value ?? "").trim();
}
