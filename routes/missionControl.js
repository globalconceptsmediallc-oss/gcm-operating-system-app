/* =========================================================
   Global Concepts Media Operating System
   File: routes/missionControl.js
   Version: 7.8.6
   Status: Production Road-Test Candidate
   Source: Production routes/missionControl.js 7.8.0
   Sprint: Mission Control — Actionable Attention Deep Links
   Purpose: Preserve the live Mission Control contract while ranking
            only records that require current human action and expose
            one read-only deadline-urgency contract for the shared shell.

   Production changes — v7.8.6:
   - Uses the latest D1 Investigation Progress for current question and next evidence.
   - Suppresses terminal linked work as a new decision; retains legacy fallback and ranking.
   - Read-only; no schema, record, or priority changes.

   Production changes — v7.8.5:
   - Excludes Closed / Archived Radar records from Today's live prospect
     engagement list and count, retaining the original view history.
   - Prevents promoted Radar from being counted twice when formal Prospect
     activities are already represented.
   - No D1 changes or modification to outreach, clients or formal Prospect state.

   Production changes — v7.8.4:
   - Hides prospect concept-page engagement from Today while the related Radar or formal Prospect is intentionally in Nurture / Hold.
   - Preserves the engagement activity as durable history; reactivation does not delete evidence.
   - Active prospect engagement continues to surface normally.

   Production changes — v7.8.3:
   - Adds the intended contact name/email to recent prospect engagement details.
   - Preserves the distinction between the tracked recipient and the person physically clicking the URL.

   Production changes — v7.8.2:
   - Adds recentProspectEngagements from tracked prospect concept-page views during the last 7 days.
   - Returns the prospect/business name and exact recorded view timestamp for Today-page visibility.
   - Read-only: no prospect stage, outreach cadence, or Next Action is changed.

   Production changes — v7.8.1:
   - Each clientsRequiringAttention row now carries its strongest actionable record type/id and a direct work.html deep link.
   - Work Items in monitoring / awaiting-external-validation states are excluded from attention and highest-priority work, matching the Work page contract.
   - Preserves one-client-per-row ordering, D1 read-only behavior, and navAttention.

   Production changes — v7.8.0:
   - Preserves clientsRequiringAttention and highestPriorityDecision.
   - Adds missionControl.navAttention from durable D1 scheduling/deadline state.
   - Uses the same Mission Control response for Today and shared-nav urgency.
   - No D1 writes, new operational records, or priority-ranking changes.

   Production rules:
   - Mission Control reads operational state; it does not own it.
   - Existing clientsRequiringAttention output remains compatible.
   - Each client is represented once by its strongest actionable record.
   - Client queue order uses the same priority, record type, and recency
     rules as highestPriorityDecision, so both views agree on what is first.
   - Monitoring / awaiting-external-validation Investigations remain durable
     D1 history but do not appear as current attention or highest-value work.
   - Navigation urgency is derived only from durable dated records; unsupported
     sections remain neutral rather than inventing deadlines.
   - No recommendation or evidence is manufactured.
   ========================================================= */

import {
  VERSION,
  ACTIONS
} from "../shared/config.js";

import {
  safeErrorMessage,
  logWorkerError,
  jsonResponse
} from "../shared/http.js";

import {
  getDatabase,
  rowsOf
} from "../shared/database.js";

import {
  buildNavAttention
} from "./navAttention.js";

const NON_ACTION_INVESTIGATION_STATUSES = `
  'complete',
  'completed',
  'closed',
  'resolved',
  'cancelled',
  'canceled',
  'archived',
  'ignored',
  'no_action',
  'monitoring',
  'awaiting_external_validation',
  'waiting_external',
  'waiting_on_external'
`;

const NON_ACTION_WORK_STATUSES = `
  'complete',
  'completed',
  'closed',
  'resolved',
  'cancelled',
  'canceled',
  'archived',
  'ignored',
  'no_action',
  'published',
  'monitoring',
  'awaiting_external_validation',
  'waiting_external',
  'waiting_on_external'
`;

/* =========================================================
   Mission Control
   ========================================================= */

export async function handleMissionControl(body, env, requestId) {
  const db = getDatabase(env);

  if (!db || typeof db.prepare !== "function") {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.GET_MISSION_CONTROL,
      version: VERSION,
      error:
        "The D1 binding is unavailable. Bind the production database as DB, GCM_OS_DB, or DATABASE."
    }, 503);
  }

  try {
    const [clientsResult, decisionResult, prospectEngagementResult, navAttention] = await Promise.all([
      loadClientsRequiringAttention(db),
      loadHighestPriorityDecision(db),
      loadRecentProspectEngagements(db),
      buildNavAttention(db)
    ]);

    const clientsRequiringAttention = rowsOf(clientsResult).map((client) => {
      const recordType = String(client.record_type || "");
      const recordId = Number(client.record_id);
      const investigationId = nullablePositiveInteger(client.investigation_id);

      return {
        clientId: Number(client.id),
        clientCode: String(client.client_code || ""),
        clientName: String(
          client.name ||
          client.client_code ||
          "Unknown Client"
        ),
        recordType,
        recordId,
        investigationId,
        href: buildWorkHref({
          clientCode: client.client_code,
          recordType,
          recordId,
          investigationId
        })
      };
    });

    const decisionRow = rowsOf(decisionResult)[0] || null;
    const investigationProgress = decisionRow?.record_type === "investigation"
      ? await loadCurrentInvestigationProgress(db, decisionRow)
      : null;
    const highestPriorityDecision = decisionRow
      ? mapHighestPriorityDecision(decisionRow, investigationProgress)
      : null;

    const recentProspectEngagements = rowsOf(prospectEngagementResult).map((row) => ({
      activityId: Number(row.activity_id),
      relationshipType: String(row.relationship_type || ""),
      relationshipId: Number(row.relationship_id),
      businessName: String(row.business_name || "Unknown Prospect"),
      contactName: String(row.contact_name || ""),
      contactEmail: String(row.contact_email || ""),
      viewedAt: String(row.occurred_at || ""),
      subject: String(row.subject || "Prospect concept page viewed"),
      sourceReference: String(row.source_reference || ""),
      href: "prospects.html"
    }));

    return jsonResponse({
      ok: true,
      requestId,
      action: ACTIONS.GET_MISSION_CONTROL,
      version: VERSION,
      missionControl: {
        clientsRequiringAttention,
        highestPriorityDecision,
        recentProspectEngagements,
        navAttention
      }
    });
  } catch (error) {
    logWorkerError({
      requestId,
      route: ACTIONS.GET_MISSION_CONTROL,
      stage: "mission_control_query",
      error
    });

    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.GET_MISSION_CONTROL,
      version: VERSION,
      error: "Mission Control could not load the live operating state.",
      details: safeErrorMessage(error)
    }, 500);
  }
}

/* =========================================================
   Existing Client Attention Contract
   ========================================================= */

async function loadClientsRequiringAttention(db) {
  return db.prepare(`
    WITH unresolved_records AS (
      SELECT
        i.client_id,
        c.client_code,
        c.name AS client_name,
        'investigation' AS record_type,
        i.id AS record_id,
        i.id AS investigation_id,
        CASE LOWER(COALESCE(i.priority, 'normal'))
          WHEN 'urgent' THEN 0
          WHEN 'critical' THEN 0
          WHEN 'highest' THEN 0
          WHEN 'high' THEN 1
          WHEN 'normal' THEN 2
          WHEN 'medium' THEN 2
          WHEN 'low' THEN 3
          ELSE 4
        END AS priority_rank,
        1 AS record_type_rank,
        i.opened_at AS attention_at,
        i.created_at
      FROM investigations i
      INNER JOIN clients c ON c.id = i.client_id
      WHERE ${normalizedStatus("i.status", "open")}
        NOT IN (${NON_ACTION_INVESTIGATION_STATUSES})

      UNION ALL

      SELECT
        w.client_id,
        c.client_code,
        c.name AS client_name,
        'work_item' AS record_type,
        w.id AS record_id,
        w.investigation_id,
        CASE LOWER(COALESCE(w.priority, 'normal'))
          WHEN 'urgent' THEN 0
          WHEN 'critical' THEN 0
          WHEN 'highest' THEN 0
          WHEN 'high' THEN 1
          WHEN 'normal' THEN 2
          WHEN 'medium' THEN 2
          WHEN 'low' THEN 3
          ELSE 4
        END AS priority_rank,
        0 AS record_type_rank,
        COALESCE(w.started_at, w.created_at) AS attention_at,
        w.created_at
      FROM work_items w
      INNER JOIN clients c ON c.id = w.client_id
      WHERE ${normalizedStatus("w.status", "open")}
        NOT IN (${NON_ACTION_WORK_STATUSES})
    ),
    ranked_client_records AS (
      SELECT
        *,
        ROW_NUMBER() OVER (
          PARTITION BY client_id
          ORDER BY
            priority_rank ASC,
            record_type_rank ASC,
            datetime(COALESCE(attention_at, created_at)) DESC,
            record_id DESC
        ) AS client_record_rank
      FROM unresolved_records
    )
    SELECT
      client_id AS id,
      client_code,
      client_name AS name,
      record_type,
      record_id,
      investigation_id
    FROM ranked_client_records
    WHERE client_record_rank = 1
    ORDER BY
      priority_rank ASC,
      record_type_rank ASC,
      datetime(COALESCE(attention_at, created_at)) DESC,
      record_id DESC,
      LOWER(client_name) ASC,
      client_id ASC
  `).all();
}

/* =========================================================
   Recent Prospect Concept Engagement
   ========================================================= */

async function loadRecentProspectEngagements(db) {
  return db.prepare(`
    SELECT
      activity_id,
      relationship_type,
      relationship_id,
      business_name,
      occurred_at,
      subject,
      source_reference
    FROM (
      SELECT
        ra.id AS activity_id,
        'radar' AS relationship_type,
        r.id AS relationship_id,
        COALESCE(NULLIF(TRIM(r.business_name), ''), 'Unknown Prospect') AS business_name,
        COALESCE(NULLIF(TRIM(r.contact_name), ''), '') AS contact_name,
        COALESCE(NULLIF(TRIM(r.contact_email), ''), '') AS contact_email,
        ra.occurred_at,
        ra.subject,
        ra.source_reference
      FROM crm_prospect_radar_activities ra
      INNER JOIN crm_prospect_radar r ON r.id = ra.radar_id
      WHERE ra.activity_type = 'concept_page_view'
        AND ra.promoted_prospect_activity_id IS NULL
        AND LOWER(COALESCE(r.status, 'radar')) <> 'nurture'
        AND r.archived_at IS NULL
        AND r.promoted_prospect_id IS NULL
        AND datetime(ra.occurred_at) >= datetime('now', '-7 days')

      UNION ALL

      SELECT
        pa.id AS activity_id,
        'prospect' AS relationship_type,
        p.id AS relationship_id,
        COALESCE(NULLIF(TRIM(p.business_name), ''), 'Unknown Prospect') AS business_name,
        COALESCE(
          NULLIF(TRIM((
            SELECT pc.name
            FROM crm_prospect_contacts pc
            WHERE pc.prospect_id = p.id
            ORDER BY pc.is_primary DESC, pc.id ASC
            LIMIT 1
          )), ''),
          NULLIF(TRIM((
            SELECT r2.contact_name
            FROM crm_prospect_radar r2
            WHERE r2.id = p.radar_id
            LIMIT 1
          )), ''),
          ''
        ) AS contact_name,
        COALESCE(
          NULLIF(TRIM((
            SELECT pc.email
            FROM crm_prospect_contacts pc
            WHERE pc.prospect_id = p.id
            ORDER BY pc.is_primary DESC, pc.id ASC
            LIMIT 1
          )), ''),
          NULLIF(TRIM((
            SELECT r2.contact_email
            FROM crm_prospect_radar r2
            WHERE r2.id = p.radar_id
            LIMIT 1
          )), ''),
          ''
        ) AS contact_email,
        pa.occurred_at,
        pa.subject,
        pa.source_reference
      FROM crm_prospect_activities pa
      INNER JOIN crm_prospects p ON p.id = pa.prospect_id
      WHERE pa.activity_type = 'concept_page_view'
        AND LOWER(COALESCE(p.status, 'active')) <> 'nurture'
        AND datetime(pa.occurred_at) >= datetime('now', '-7 days')
    )
    ORDER BY datetime(occurred_at) DESC, activity_id DESC
    LIMIT 10
  `).all();
}

/* =========================================================
   Highest-Priority Operational Decision

   Selection order:
   1. Urgent
   2. High
   3. Normal / Medium
   4. Low / Unspecified

   At equal priority, unresolved Work Items rank before
   actionable Investigations because work is already committed.
   Newer records break any remaining tie.
   ========================================================= */

async function loadHighestPriorityDecision(db) {
  return db.prepare(`
    SELECT *
    FROM (
      SELECT
        'investigation' AS record_type,
        i.id AS record_id,
        i.client_id,
        c.client_code,
        c.name AS client_name,
        i.communication_id,
        NULL AS investigation_id,
        i.title,
        i.description,
        i.priority,
        i.status,
        i.assigned_to AS owner,
        i.recommendation AS why_it_matters,
        i.finding_summary AS evidence_summary,
        i.opened_at AS attention_at,
        i.created_at,
        CASE LOWER(COALESCE(i.priority, 'normal'))
          WHEN 'urgent' THEN 0
          WHEN 'critical' THEN 0
          WHEN 'highest' THEN 0
          WHEN 'high' THEN 1
          WHEN 'normal' THEN 2
          WHEN 'medium' THEN 2
          WHEN 'low' THEN 3
          ELSE 4
        END AS priority_rank,
        1 AS record_type_rank
      FROM investigations i
      INNER JOIN clients c ON c.id = i.client_id
      WHERE ${normalizedStatus("i.status", "open")}
        NOT IN (${NON_ACTION_INVESTIGATION_STATUSES})

      UNION ALL

      SELECT
        'work_item' AS record_type,
        w.id AS record_id,
        w.client_id,
        c.client_code,
        c.name AS client_name,
        w.communication_id,
        w.investigation_id,
        w.title,
        w.description,
        w.priority,
        w.status,
        w.owner,
        w.expected_impact AS why_it_matters,
        w.actual_impact AS evidence_summary,
        COALESCE(w.started_at, w.created_at) AS attention_at,
        w.created_at,
        CASE LOWER(COALESCE(w.priority, 'normal'))
          WHEN 'urgent' THEN 0
          WHEN 'critical' THEN 0
          WHEN 'highest' THEN 0
          WHEN 'high' THEN 1
          WHEN 'normal' THEN 2
          WHEN 'medium' THEN 2
          WHEN 'low' THEN 3
          ELSE 4
        END AS priority_rank,
        0 AS record_type_rank
      FROM work_items w
      INNER JOIN clients c ON c.id = w.client_id
      WHERE ${normalizedStatus("w.status", "open")}
        NOT IN (${NON_ACTION_WORK_STATUSES})
    )
    ORDER BY
      priority_rank ASC,
      record_type_rank ASC,
      datetime(COALESCE(attention_at, created_at)) DESC,
      record_id DESC
    LIMIT 1
  `).all();
}

/* =========================================================
   Response Mapping
   ========================================================= */

// Investigation Progress is the authoritative current operator decision.
// Recommendation is retained as the fallback for records without saved progress.
async function loadCurrentInvestigationProgress(db, row) {
  const entry = await db.prepare(`
    SELECT id, raw_data, description
    FROM evidence
    WHERE investigation_id = ? AND client_id = ?
      AND evidence_type = 'investigation_progress'
    ORDER BY captured_at DESC, id DESC
    LIMIT 1
  `).bind(row.record_id, row.client_id).first();

  if (!entry) return null;

  let raw = {};
  try {
    const parsed = JSON.parse(entry.raw_data || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) raw = parsed;
  } catch {
    // Older progress records may only have the formatted description.
  }

  const description = cleanText(entry.description);
  const read = (label, nextLabel) => {
    const start = description.indexOf(label + ":");
    if (start < 0) return "";
    const from = start + label.length + 1;
    const to = nextLabel ? description.indexOf("\n\n" + nextLabel + ":", from) : -1;
    return description.slice(from, to < 0 ? undefined : to).trim();
  };

  const question = cleanText(raw.nextQuestion || raw.next_question) ||
    read("Next Question", "Next Evidence");
  const nextEvidence = cleanText(raw.nextEvidence || raw.next_evidence) ||
    read("Next Evidence");
  if (!question && !nextEvidence) return null;

  const terminalWork = await db.prepare(`
    SELECT title FROM work_items
    WHERE investigation_id = ? AND client_id = ?
      AND ${normalizedStatus("status", "open")} IN (
        'complete', 'completed', 'closed', 'resolved', 'cancelled', 'canceled',
        'archived', 'ignored', 'no_action', 'published'
      )
  `).bind(row.record_id, row.client_id).all();

  const normalizedTitle = value => cleanText(value).toLowerCase().replace(/\s+/g, "_");
  const terminalQuestion = Boolean(question) && rowsOf(terminalWork).some(work =>
    normalizedTitle(work.title) === normalizedTitle(question)
  );

  return terminalQuestion ? {
    question: "The previously authorized Work Item is terminal; review the remaining Investigation objective.",
    nextEvidence: "Review the saved findings and completed Work history; record the next evidence-supported decision. Do not repeat completed work."
  } : { question, nextEvidence };
}

function mapHighestPriorityDecision(row, investigationProgress = null) {
  const recordType = String(row.record_type || "");
  const recordId = Number(row.record_id);
  const clientCode = String(row.client_code || "");
  const clientName = String(
    row.client_name ||
    row.client_code ||
    "Unknown Client"
  );
  const communicationId = nullablePositiveInteger(row.communication_id);
  const investigationId =
    recordType === "investigation"
      ? recordId
      : nullablePositiveInteger(row.investigation_id);

  const what =
    cleanText(row.title) ||
    (recordType === "work_item"
      ? `Complete Work Item #${recordId}`
      : `Review Investigation #${recordId}`);

  const why =
    (investigationProgress && (investigationProgress.question || "Review the latest saved Investigation decision.")) ||
    cleanText(row.why_it_matters) ||
    cleanText(row.description) ||
    "Review the linked operational record before deciding what happens next.";

  const evidence = buildEvidence({
    recordType,
    recordId,
    communicationId,
    investigationId,
    evidenceSummary: cleanText(row.evidence_summary)
  });

  return {
    recordType,
    recordId,
    clientId: Number(row.client_id),
    clientCode,
    clientName,

    who: {
      client: clientName,
      owner: cleanText(row.owner) || "Unassigned"
    },

    what,

    when: {
      priority: cleanText(row.priority) || "normal",
      attentionAt: nullableText(row.attention_at),
      status: cleanText(row.status) || "open"
    },

    why,

    evidence,

    references: {
      communicationId,
      investigationId,
      workItemId: recordType === "work_item" ? recordId : null
    },

    nextAction: {
      guidance: recordType === "investigation"
        ? (investigationProgress?.nextEvidence || "Open the investigation, review the evidence, and decide the specific work required.")
        : "Open the committed work item and complete the next verified step.",
      label:
        recordType === "work_item"
          ? `Open Work Item #${recordId}`
          : `Open Investigation #${recordId}`,
      href: buildWorkHref({
        clientCode,
        recordType,
        recordId,
        investigationId
      })
    }
  };
}

/* =========================================================
   Evidence and Navigation
   ========================================================= */

function buildEvidence({
  recordType,
  recordId,
  communicationId,
  investigationId,
  evidenceSummary
}) {
  const references = [];

  if (communicationId) {
    references.push(`Communication #${communicationId}`);
  }

  if (investigationId) {
    references.push(`Investigation #${investigationId}`);
  }

  if (recordType === "work_item") {
    references.push(`Work Item #${recordId}`);
  }

  return {
    summary:
      evidenceSummary ||
      (references.length
        ? `Source record: ${references.join(" · ")}`
        : "No separate evidence summary has been recorded yet."),
    sourceReferences: references
  };
}

function buildClientWorkspaceHref(clientCode) {
  const code = String(clientCode || "").trim();

  return code
    ? `clients.html?client=${encodeURIComponent(code)}`
    : "clients.html";
}

function buildWorkHref({
  clientCode,
  recordType,
  recordId,
  investigationId
}) {
  const params = new URLSearchParams();

  if (clientCode) {
    params.set("client", clientCode);
  }

  if (recordType === "investigation") {
    params.set("investigation", String(recordId));
  } else {
    params.set("workItem", String(recordId));

    if (investigationId) {
      params.set("investigation", String(investigationId));
    }
  }

  const query = params.toString();

  return query ? `work.html?${query}` : "work.html";
}

/* =========================================================
   Helpers
   ========================================================= */

function normalizedStatus(column, fallback) {
  return `
    LOWER(
      REPLACE(
        REPLACE(
          COALESCE(${column}, '${fallback}'),
          '-',
          '_'
        ),
        ' ',
        '_'
      )
    )
  `;
}

function cleanText(value) {
  return String(value ?? "").trim();
}

function nullableText(value) {
  const text = cleanText(value);
  return text || null;
}

function nullablePositiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0
    ? number
    : null;
}
