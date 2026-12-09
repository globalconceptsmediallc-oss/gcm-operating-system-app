/* =========================================================
   Global Concepts Media Operating System
   File: routes/investigationProcessing.js
   Version: 7.6.2
   Status: Production Candidate
   Source: Production routes/investigationProcessing.js 7.4.0
   Sprint: Durable Investigation Monitoring State
   Purpose: Process an existing Investigation after review by
            continuing active evidence work, moving it to monitoring while
            an external result is pending, closing it when no Work Item is
            required, or creating one linked Work Item when specific work
            is required.

   Changes in 7.6.2:
   - Preserves each successful Work authorization as dated Investigation Progress within the same D1 batch.
   - Prevents explicit Investigation closure while linked Work remains active.
   - No migration or historical record rewrites.

   Changes in 7.6.1:
   - Allows a distinct subsequent Work Item after linked active work is resolved.
   - Atomically blocks duplicate titles and concurrent active work for the same Investigation.
   - Duplicate or blocked requests do not overwrite existing Investigation findings.
   - Preserves client scoping and terminal Work history; no schema changes.

   Changes in 7.6.0:
   - Adds a direct human-started Investigation route for the Client Workspace.
   - Creates an open Investigation without manufacturing a Communication record.
   - Reuses an existing open Investigation when the same client/title is already active.
   - Preserves the existing evidence-first Investigation and Work Item workflow.

   Changes in 7.5.0:
   - Adds the monitoring_external_validation outcome.
   - Persists Investigation status = monitoring without closing the record.
   - Preserves What We Know, Next Question, and Next Evidence in D1 Evidence.
   - Marks monitoring progress as awaiting_external_validation.
   - Continue Investigation explicitly restores status = open so a monitored
     Investigation can be reactivated when a new result requires work.
   - Preserves existing final outcomes, duplicate protection, and Work creation.
   ========================================================= */

import {
  VERSION,
  ACTIONS
} from "../shared/config.js";

import {
  clean,
  safeErrorMessage,
  logWorkerError,
  jsonResponse
} from "../shared/http.js";

import {
  getDatabase
} from "../shared/database.js";

/* =========================================================
   Investigation Processing — Direct Human Start
   ========================================================= */

export async function handleCreateInvestigation(body, env, requestId) {
  const db = getDatabase(env);

  const clientCode = clean(body?.clientCode || body?.client);
  const title = clean(body?.title || body?.investigationTitle || body?.investigation_title);
  const description = cleanMultiline(
    body?.description ||
    body?.objective ||
    body?.investigationObjective ||
    body?.investigation_objective
  );
  const requestedPriority = clean(body?.priority || "normal").toLowerCase();
  const priority = ["low", "normal", "medium", "high", "urgent"].includes(requestedPriority)
    ? requestedPriority
    : "normal";
  const assignedTo = clean(body?.assignedTo || body?.assigned_to || "Global Concepts Media");
  const recommendation = cleanMultiline(
    body?.recommendation ||
    "Collect the next evidence required to determine what, if any, corrective work is justified."
  );

  if (!db || typeof db.prepare !== "function") {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.CREATE_INVESTIGATION,
      error:
        "The D1 binding is unavailable. Bind the production database as DB, GCM_OS_DB, or DATABASE."
    }, 503);
  }

  if (!clientCode) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.CREATE_INVESTIGATION,
      error: "A clientCode is required."
    }, 400);
  }

  if (!title) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.CREATE_INVESTIGATION,
      error: "An Investigation title is required."
    }, 400);
  }

  if (!description) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.CREATE_INVESTIGATION,
      error: "An Investigation objective is required."
    }, 400);
  }

  try {
    const client = await db.prepare(`
      SELECT id, client_code, name
      FROM clients
      WHERE client_code = ? COLLATE NOCASE
      LIMIT 1
    `).bind(clientCode).first();

    if (!client) {
      return jsonResponse({
        ok: false,
        requestId,
        action: ACTIONS.CREATE_INVESTIGATION,
        error: `Client "${clientCode}" was not found.`
      }, 404);
    }

    const existing = await db.prepare(`
      SELECT
        i.id,
        i.client_id,
        i.communication_id,
        i.title,
        i.description,
        i.priority,
        i.status,
        i.assigned_to,
        i.finding_summary,
        i.recommendation,
        i.opened_at,
        i.resolved_at,
        i.closed_at,
        i.created_at,
        i.updated_at,
        c.client_code,
        c.name AS client_name
      FROM investigations i
      JOIN clients c ON c.id = i.client_id
      WHERE i.client_id = ?
        AND LOWER(TRIM(i.title)) = LOWER(TRIM(?))
        AND LOWER(COALESCE(i.status, 'open')) NOT IN (
          'complete','completed','closed','resolved',
          'cancelled','canceled','archived','ignored','no_action'
        )
      ORDER BY i.id DESC
      LIMIT 1
    `).bind(client.id, title).first();

    if (existing) {
      return jsonResponse({
        ok: true,
        requestId,
        action: ACTIONS.CREATE_INVESTIGATION,
        created: false,
        duplicatePrevented: true,
        message: `Investigation #${existing.id} is already open for this client and title.`,
        investigation: mapInvestigation(existing)
      });
    }

    await db.prepare(`
      INSERT INTO investigations (
        client_id,
        communication_id,
        title,
        description,
        priority,
        status,
        assigned_to,
        recommendation
      )
      VALUES (?, NULL, ?, ?, ?, 'open', ?, ?)
    `).bind(
      client.id,
      title,
      description,
      priority,
      assignedTo,
      recommendation
    ).run();

    const created = await db.prepare(`
      SELECT
        i.id,
        i.client_id,
        i.communication_id,
        i.title,
        i.description,
        i.priority,
        i.status,
        i.assigned_to,
        i.finding_summary,
        i.recommendation,
        i.opened_at,
        i.resolved_at,
        i.closed_at,
        i.created_at,
        i.updated_at,
        c.client_code,
        c.name AS client_name
      FROM investigations i
      JOIN clients c ON c.id = i.client_id
      WHERE i.client_id = ?
        AND LOWER(TRIM(i.title)) = LOWER(TRIM(?))
      ORDER BY i.id DESC
      LIMIT 1
    `).bind(client.id, title).first();

    if (!created) {
      throw new Error("D1 accepted the Investigation insert but the created Investigation could not be reloaded.");
    }

    return jsonResponse({
      ok: true,
      requestId,
      action: ACTIONS.CREATE_INVESTIGATION,
      created: true,
      duplicatePrevented: false,
      message: `Investigation #${created.id} created for ${client.name}.`,
      investigation: mapInvestigation(created)
    });
  } catch (error) {
    logWorkerError({
      requestId,
      route: ACTIONS.CREATE_INVESTIGATION,
      stage: "create_investigation",
      error
    });

    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.CREATE_INVESTIGATION,
      error: safeErrorMessage(error)
    }, 500);
  }
}

/* =========================================================
   Investigation Processing — Existing Investigation Update
   ========================================================= */

export async function handleProcessInvestigation(body, env, requestId) {
  const db = getDatabase(env);

  const clientCode = clean(body?.clientCode || body?.client);
  const investigationId = Number(body?.investigationId || body?.investigation_id);
  const findingSummary = cleanMultiline(
    body?.findingSummary || body?.finding_summary
  );
  const outcome = clean(body?.outcome).toLowerCase();

  const nextQuestion = cleanMultiline(
    body?.nextQuestion ||
    body?.next_question ||
    body?.workTitle ||
    body?.work_title
  );

  const nextEvidence = cleanMultiline(
    body?.nextEvidence ||
    body?.next_evidence ||
    body?.workDescription ||
    body?.work_description
  );

  const workTitle = clean(
    body?.workTitle ||
    body?.work_title ||
    body?.workRequired ||
    body?.work_required
  );

  const workDescription = clean(
    body?.workDescription ||
    body?.work_description ||
    body?.specificAction ||
    body?.specific_action
  );

  const workCategory = clean(
    body?.workCategory ||
    body?.work_category ||
    "Investigation"
  );

  const expectedImpact = clean(
    body?.expectedImpact ||
    body?.expected_impact
  );

  if (!db || typeof db.prepare !== "function") {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error:
        "The D1 binding is unavailable. Bind the production database as DB, GCM_OS_DB, or DATABASE."
    }, 503);
  }

  if (!clientCode) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: "A clientCode is required."
    }, 400);
  }

  if (!Number.isInteger(investigationId) || investigationId <= 0) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: "A valid investigationId is required."
    }, 400);
  }

  if (!findingSummary) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: "A findingSummary is required before an Investigation can be processed."
    }, 400);
  }

  if (![
    "continue_investigation",
    "monitoring_external_validation",
    "no_work_required",
    "specific_work_required"
  ].includes(outcome)) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error:
        'Investigation Processing supports outcomes "continue_investigation", "monitoring_external_validation", "no_work_required", and "specific_work_required".'
    }, 400);
  }

  if (["continue_investigation", "monitoring_external_validation"].includes(outcome) && !nextQuestion) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: "A nextQuestion is required when an Investigation remains unresolved."
    }, 400);
  }

  if (["continue_investigation", "monitoring_external_validation"].includes(outcome) && !nextEvidence) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: "A nextEvidence value is required when an Investigation remains unresolved."
    }, 400);
  }

  if (outcome === "specific_work_required" && !workTitle) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: "A workTitle is required when specific work is required."
    }, 400);
  }

  if (outcome === "specific_work_required" && !workDescription) {
    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: "A workDescription is required when specific work is required."
    }, 400);
  }

  try {
    const investigation = await db.prepare(`
      SELECT
        i.id,
        i.client_id,
        i.communication_id,
        i.title,
        i.description,
        i.priority,
        i.status,
        i.assigned_to,
        i.finding_summary,
        i.recommendation,
        c.client_code,
        c.name AS client_name
      FROM investigations i
      JOIN clients c ON c.id = i.client_id
      WHERE i.id = ?
        AND c.client_code = ? COLLATE NOCASE
      LIMIT 1
    `).bind(
      investigationId,
      clientCode
    ).first();

    if (!investigation) {
      return jsonResponse({
        ok: false,
        requestId,
        action: ACTIONS.PROCESS_INVESTIGATION,
        error:
          `Investigation #${investigationId} was not found for client "${clientCode}".`
      }, 404);
    }

    if (isClosedStatus(investigation.status)) {
      return jsonResponse({
        ok: true,
        requestId,
        action: ACTIONS.PROCESS_INVESTIGATION,
        version: VERSION,
        source: "D1",
        updated: false,
        alreadyClosed: true,
        investigation: {
          id: investigation.id,
          clientCode: investigation.client_code,
          clientName: investigation.client_name,
          communicationId: investigation.communication_id,
          title: investigation.title,
          status: investigation.status,
          findingSummary: investigation.finding_summary
        },
        message: "This Investigation is already closed. No duplicate update was made."
      });
    }

    if (outcome === "continue_investigation") {
      return await saveInvestigationProgress({
        db,
        requestId,
        investigation,
        findingSummary,
        nextQuestion,
        nextEvidence
      });
    }

    if (outcome === "monitoring_external_validation") {
      return await saveInvestigationMonitoring({
        db,
        requestId,
        investigation,
        findingSummary,
        nextQuestion,
        nextEvidence
      });
    }

    if (outcome === "no_work_required") {
      return await closeInvestigationWithoutWork({
        db,
        requestId,
        investigation,
        findingSummary
      });
    }

    return await createSpecificWorkItem({
      db,
      requestId,
      investigation,
      findingSummary,
      workTitle,
      workDescription,
      workCategory,
      expectedImpact
    });
  } catch (error) {
    logWorkerError({
      requestId,
      route: ACTIONS.PROCESS_INVESTIGATION,
      stage: "d1_investigation_processing",
      error
    });

    return jsonResponse({
      ok: false,
      requestId,
      action: ACTIONS.PROCESS_INVESTIGATION,
      error: safeErrorMessage(error)
    }, 500);
  }
}

/* =========================================================
   Outcome: Continue Investigation
   ========================================================= */

async function saveInvestigationProgress({
  db,
  requestId,
  investigation,
  findingSummary,
  nextQuestion,
  nextEvidence
}) {
  const recordedBy =
    clean(investigation.assigned_to) ||
    "Global Concepts Media";

  const description = buildProgressDescription({
    findingSummary,
    nextQuestion,
    nextEvidence
  });

  const rawData = JSON.stringify({
    schemaVersion: "1.0.0",
    recordType: "investigation_progress",
    progressStatus: "investigation_open",
    findingSummary,
    nextQuestion,
    nextEvidence,
    recordedBy
  });

  await db.batch([
    db.prepare(`
      UPDATE investigations
      SET
        finding_summary = ?,
        status = 'open',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
        AND client_id = ?
    `).bind(
      findingSummary,
      investigation.id,
      investigation.client_id
    ),

    buildProgressEvidenceInsert({
      db,
      investigation,
      description,
      rawData
    })
  ]);

  const [updated, progress] = await Promise.all([
    loadInvestigation(db, investigation.id),
    loadLatestInvestigationProgress(db, investigation.id)
  ]);

  if (!updated) {
    throw new Error(
      `D1 saved the progress update but Investigation #${investigation.id} could not be reloaded.`
    );
  }

  return jsonResponse({
    ok: true,
    requestId,
    action: ACTIONS.PROCESS_INVESTIGATION,
    version: VERSION,
    source: "D1",
    updated: true,
    outcome: "continue_investigation",
    investigationKeptOpen: true,
    workItemCreated: false,
    investigation: mapInvestigation(updated),
    progress: mapInvestigationProgress(progress)
  });
}

/* =========================================================
   Outcome: Monitoring / Await External Validation
   ========================================================= */

async function saveInvestigationMonitoring({
  db,
  requestId,
  investigation,
  findingSummary,
  nextQuestion,
  nextEvidence
}) {
  const recordedBy =
    clean(investigation.assigned_to) ||
    "Global Concepts Media";

  const description = buildProgressDescription({
    findingSummary,
    nextQuestion,
    nextEvidence
  });

  const rawData = JSON.stringify({
    schemaVersion: "1.0.0",
    recordType: "investigation_progress",
    progressStatus: "awaiting_external_validation",
    findingSummary,
    nextQuestion,
    nextEvidence,
    recordedBy
  });

  await db.batch([
    db.prepare(`
      UPDATE investigations
      SET
        finding_summary = ?,
        status = 'monitoring',
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
        AND client_id = ?
    `).bind(
      findingSummary,
      investigation.id,
      investigation.client_id
    ),

    buildProgressEvidenceInsert({
      db,
      investigation,
      description,
      rawData
    })
  ]);

  const [updated, progress] = await Promise.all([
    loadInvestigation(db, investigation.id),
    loadLatestInvestigationProgress(db, investigation.id)
  ]);

  if (!updated) {
    throw new Error(
      `D1 saved the monitoring state but Investigation #${investigation.id} could not be reloaded.`
    );
  }

  return jsonResponse({
    ok: true,
    requestId,
    action: ACTIONS.PROCESS_INVESTIGATION,
    version: VERSION,
    source: "D1",
    updated: true,
    outcome: "monitoring_external_validation",
    investigationKeptOpen: true,
    workItemCreated: false,
    attentionRequired: false,
    monitoring: true,
    investigation: mapInvestigation(updated),
    progress: mapInvestigationProgress(progress)
  });
}

/* =========================================================
   Outcome: No Work Required
   ========================================================= */

async function closeInvestigationWithoutWork({
  db,
  requestId,
  investigation,
  findingSummary
}) {
  const closure = await db.prepare(`
    UPDATE investigations
    SET
      finding_summary = ?,
      status = 'closed',
      closed_at = CURRENT_TIMESTAMP,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
      AND client_id = ?
      AND lower(trim(COALESCE(status, 'open'))) NOT IN ('complete','completed','closed','resolved','cancelled','canceled','archived','ignored','no_action')
      AND NOT EXISTS (
        SELECT 1 FROM work_items
        WHERE investigation_id = ? AND client_id = ?
          AND lower(trim(COALESCE(status, 'open'))) NOT IN ('complete','completed','closed','resolved','cancelled','canceled','archived','ignored','no_action')
      )
  `).bind(
    findingSummary, investigation.id, investigation.client_id,
    investigation.id, investigation.client_id
  ).run();

  if(Number(closure?.meta?.changes)!==1){
    return jsonResponse({ok:false,requestId,action:ACTIONS.PROCESS_INVESTIGATION,
      error:"Investigation closure requires no active linked Work Items and an open Investigation."},409);
  }

  const updated = await loadInvestigation(db, investigation.id);

  if (!updated) {
    throw new Error(
      `D1 completed the update but Investigation #${investigation.id} could not be reloaded.`
    );
  }

  return jsonResponse({
    ok: true,
    requestId,
    action: ACTIONS.PROCESS_INVESTIGATION,
    version: VERSION,
    source: "D1",
    updated: true,
    outcome: "no_work_required",
    workItemCreated: false,
    investigation: mapInvestigation(updated)
  });
}

/* =========================================================
   Outcome: Specific Work Required
   ========================================================= */

async function createSpecificWorkItem({
  db,
  requestId,
  investigation,
  findingSummary,
  workTitle,
  workDescription,
  workCategory,
  expectedImpact
}) {
  // One active action at a time; terminal history must not block distinct work.
  // The title is a stable identity because Work completion appends to description.
  const workPriority = clean(investigation.priority) || "normal";
  const workOwner = clean(investigation.assigned_to) || "Andrew";
  const workExpectedImpact =
    expectedImpact || clean(investigation.recommendation) || findingSummary;

  // Guard inside the INSERT, not just a preflight SELECT, to cover concurrent submissions.
  // D1 batch is transactional; changes() refers to the immediately preceding INSERT.
  const statements = [
    db.prepare(`
      INSERT INTO work_items (
        client_id, investigation_id, communication_id, title, description,
        category, priority, status, owner, expected_impact
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?
      WHERE EXISTS (
        SELECT 1 FROM investigations
        WHERE id = ? AND client_id = ?
          AND lower(trim(COALESCE(status, 'open'))) NOT IN ('complete','completed','closed','resolved','cancelled','canceled','archived','ignored','no_action')
      )
      AND NOT EXISTS (
        SELECT 1 FROM work_items
        WHERE investigation_id = ? AND client_id = ?
          AND (
            lower(trim(title)) = lower(trim(?))
            OR lower(trim(COALESCE(status, 'open'))) NOT IN ('complete','completed','closed','resolved','cancelled','canceled','archived','ignored','no_action')
          )
      )
    `).bind(
      investigation.client_id, investigation.id, investigation.communication_id,
      workTitle, workDescription, workCategory, workPriority, workOwner,
      workExpectedImpact, investigation.id, investigation.client_id,
      investigation.id, investigation.client_id, workTitle
    ),
    db.prepare(`
      UPDATE investigations
      SET finding_summary = ?, recommendation = ?, status = 'open',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND client_id = ? AND changes() = 1
    `).bind(findingSummary, workDescription, investigation.id, investigation.client_id),
    // Record the authorization in the existing durable progress ledger only
    // when the preceding guarded Investigation update succeeded.
    db.prepare(`
      INSERT INTO evidence (client_id, investigation_id, work_item_id,
        communication_id, evidence_type, source, description, url, raw_data, captured_at)
      SELECT ?, ?, NULL, ?, 'investigation_progress', 'Investigation Progress',
        ?, NULL, ?, CURRENT_TIMESTAMP
      WHERE changes() = 1
    `).bind(
      investigation.client_id, investigation.id, investigation.communication_id,
      buildProgressDescription({findingSummary, nextQuestion:workTitle, nextEvidence:workDescription}),
      JSON.stringify({schemaVersion:"1.0.0",recordType:"investigation_progress",
        progressStatus:"specific_work_authorized",findingSummary,nextQuestion:workTitle,
        nextEvidence:workDescription,recordedBy:workOwner})
    )
  ];

  const results = await db.batch(statements);
  const inserted = Number(results?.[0]?.meta?.changes);
  if (inserted !== 0 && inserted !== 1) {
    throw new Error("D1 did not return an unambiguous Work Item insert result.");
  }

  const exactWorkItem = await db.prepare(`
    SELECT * FROM work_items
    WHERE investigation_id = ? AND client_id = ?
      AND lower(trim(title)) = lower(trim(?))
    ORDER BY id DESC LIMIT 1
  `).bind(investigation.id, investigation.client_id, workTitle).first();

  const updatedInvestigation = await loadInvestigation(db, investigation.id);
  if (!updatedInvestigation) {
    throw new Error(`Investigation #${investigation.id} could not be reloaded.`);
  }

  if (inserted === 0) {
    if (exactWorkItem) {
      return jsonResponse({
        ok: true, requestId, action: ACTIONS.PROCESS_INVESTIGATION,
        version: VERSION, source: "D1", updated: false,
        outcome: "specific_work_required", workItemCreated: false,
        duplicatePrevented: true,
        investigation: mapInvestigation(updatedInvestigation),
        workItem: mapWorkItem(exactWorkItem),
        message: `Work Item #${exactWorkItem.id} already has this title. No duplicate Work Item or Investigation update was recorded.`
      });
    }
    return jsonResponse({
      ok: false, requestId, action: ACTIONS.PROCESS_INVESTIGATION,
      version: VERSION, source: "D1", updated: false, workItemCreated: false,
      error: "A distinct Work Item cannot be created while another linked Work Item is active or the Investigation is closed."
    }, 409);
  }

  if (!exactWorkItem) {
    throw new Error(`D1 completed the insert but the Work Item for Investigation #${investigation.id} could not be reloaded.`);
  }

  return jsonResponse({
    ok: true, requestId, action: ACTIONS.PROCESS_INVESTIGATION,
    version: VERSION, source: "D1", updated: true,
    outcome: "specific_work_required", workItemCreated: true,
    investigation: mapInvestigation(updatedInvestigation),
    workItem: mapWorkItem(exactWorkItem)
  });
}

/* =========================================================
   Route-Specific Loaders
   ========================================================= */

async function loadInvestigation(db, investigationId) {
  return await db.prepare(`
    SELECT
      i.id,
      i.client_id,
      i.communication_id,
      i.title,
      i.description,
      i.priority,
      i.status,
      i.assigned_to,
      i.finding_summary,
      i.recommendation,
      i.opened_at,
      i.resolved_at,
      i.closed_at,
      i.created_at,
      i.updated_at,
      c.client_code,
      c.name AS client_name
    FROM investigations i
    JOIN clients c ON c.id = i.client_id
    WHERE i.id = ?
    LIMIT 1
  `).bind(
    investigationId
  ).first();
}

async function loadLatestInvestigationProgress(db, investigationId) {
  return await db.prepare(`
    SELECT
      id,
      client_id,
      investigation_id,
      communication_id,
      evidence_type,
      source,
      description,
      raw_data,
      captured_at,
      created_at
    FROM evidence
    WHERE investigation_id = ?
      AND evidence_type = 'investigation_progress'
    ORDER BY captured_at DESC, id DESC
    LIMIT 1
  `).bind(
    investigationId
  ).first();
}

/* =========================================================
   Route-Specific Mappers
   ========================================================= */

function mapInvestigation(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    clientCode: row.client_code,
    clientName: row.client_name,
    communicationId: row.communication_id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    assignedTo: row.assigned_to,
    findingSummary: row.finding_summary,
    recommendation: row.recommendation,
    openedAt: row.opened_at,
    resolvedAt: row.resolved_at,
    closedAt: row.closed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapWorkItem(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    clientId: row.client_id,
    investigationId: row.investigation_id,
    communicationId: row.communication_id,
    title: row.title,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    owner: row.owner,
    expectedImpact: row.expected_impact,
    actualImpact: row.actual_impact,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at
  };
}

function mapInvestigationProgress(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    clientId: row.client_id,
    investigationId: row.investigation_id,
    communicationId: row.communication_id,
    evidenceType: row.evidence_type,
    source: row.source,
    description: row.description,
    rawData: row.raw_data,
    capturedAt: row.captured_at,
    createdAt: row.created_at
  };
}

/* =========================================================
   Route-Specific Helpers
   ========================================================= */

function buildProgressDescription({ findingSummary, nextQuestion, nextEvidence }) {
  return [
    `What We Know: ${findingSummary}`,
    `Next Question: ${nextQuestion}`,
    `Next Evidence: ${nextEvidence}`
  ].join("\n\n");
}

function buildProgressEvidenceInsert({ db, investigation, description, rawData }) {
  return db.prepare(`
    INSERT INTO evidence (
      client_id,
      investigation_id,
      work_item_id,
      communication_id,
      evidence_type,
      source,
      description,
      url,
      raw_data,
      captured_at
    )
    SELECT ?, ?, NULL, ?, 'investigation_progress',
           'Investigation Progress', ?, NULL, ?, CURRENT_TIMESTAMP
    WHERE NOT EXISTS (
      SELECT 1
      FROM evidence
      WHERE investigation_id = ?
        AND evidence_type = 'investigation_progress'
        AND description = ?
        AND raw_data = ?
    )
  `).bind(
    investigation.client_id,
    investigation.id,
    investigation.communication_id,
    description,
    rawData,
    investigation.id,
    description,
    rawData
  );
}

function isClosedStatus(value) {
  const status = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  return [
    "complete",
    "completed",
    "closed",
    "resolved",
    "cancelled",
    "canceled",
    "archived",
    "ignored",
    "no_action"
  ].includes(status);
}

function cleanMultiline(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(line => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
