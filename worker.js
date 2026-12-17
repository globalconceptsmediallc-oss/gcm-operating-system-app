/* =========================================================
   Global Concepts Media Operating System
   File: worker.js
   Version: 7.44.5
   Status: OS 2.0 Production Road-Test Candidate
   Source: Production worker.js 7.35.0
   Sprint: Universal Email Intake — Human Disposition
   Purpose: Preserve every verified production route while exposing the
            durable Prospecting Radar + CRM operations required to connect
            scheduled prospects, discovery, proposals, follow-up, agreements,
            payments, and eventual Client handoff.

   Changes in 7.44.5:
   - Deploys Mission Control 7.8.6, reading the latest saved Investigation decision without D1 writes.

   Changes in 7.44.4:
   - Passes the request to the Google review route for authenticated individual review capture.

   Changes in 7.44.3:
   - Adds authenticated Social Publishing Library publisher attribution and extra placements.
   - Keeps Schedule Authority and Forward Look publication evidence untouched.

   Changes in 7.44.2:
   - Adds scheduled private R2 evidence retention after 30-day Radar archive.
   - Every image is rechecked against active, held, promoted and shared links.
   - All existing fetch, Email Routing and CRM operations remain unchanged.

   Changes in 7.44.1:
   - Adds authenticated, private Source Evidence operations for Radar.
   - Preserves all existing routes; unverified callers cannot view or upload images.

   Changes in 7.44.0:
   - Adds SES Growth Interpretation read, draft and human approval controls.
   - Approval is bound to current operational source and included period.
   - Generator remains locked; no operational records are modified.

   Changes in 7.43.0:
   - Adds durable human Growth Review Issue Selection for exact client/reporting periods.
   - Persists Include / Exclude decisions separately from Investigations and Work Items.
   - Keeps Growth Review selection human-led and leaves generators locked.

   Changes in 7.42.0:
   - Upgrades Client Findings read output to include the original human-selected intake disposition.
   - Exposes linked Investigation, Work Item, Activity, and Communication record IDs when present.
   - Lets Growth Review mapping distinguish action-bearing findings from Monitoring/Information without reclassification.

   Changes in 7.41.0:
   - Adds a read-only client-level commerce-performance route for Growth Review evidence.
   - Keeps commerce outcomes independent from campaign Schedule Authority and preserves Shopify source caveats.
   - Exposes durable sales, order, funnel, and comparison facts without generating causal conclusions.

   Changes in 7.39.0:
   - Adds the D1-backed measurement-observations route for factual campaign outcome measurements.
   - Supports read-only listing and duplicate-safe creation tied to an existing Schedule Authority item.
   - Validates client/schedule ownership and keeps interpretation outside the measurement write path.

   Changes in 7.38.0:
   - Adds durable Schedule Operations with human-reviewed add/change/cancel candidates.
   - Exposes one D1-backed campaign/event schedule authority for Agency Calendar, Media Calendar, and Today.
   - Preserves schedule version history and prevents unapproved changes from altering live dates.

   Changes in 7.36.0:
   - Adds exact-intake Gmail cleanup immediately after a D1-finalized Save & Route or review close.
   - The Worker re-verifies the intake is processed before checking/removing the live Gmail INBOX label.

   Changes in 7.35.0:
   - Moves Gmail↔D1 reconciliation to paged scan + verified trash batches so Worker subrequest limits are not exceeded.
   - Keeps the same D1-authoritative processed-message safety boundary.

   Changes in 7.34.1:
   - Fixes Gmail Intake Sync D1 staging after live test exposed a 25-values-for-24-columns INSERT error.
   - Keeps Gmail↔D1 reconciliation behavior unchanged apart from the corrected INSERT.

   Changes in 7.34.0:
   - Adds Gmail ↔ Universal Intake reconciliation.
   - Refresh can stage newly arrived Gmail Inbox messages into D1 and move only D1-confirmed processed messages to Gmail Trash.
   - Exposes the Gmail Intake Sync version in Worker health.

   Changes in 7.33.0:
   - Adds a dedicated Google Business Profile review quick-action route.
   - Routine reviews are counted by client/month and closed without creating
     Findings, Communications, Investigations, Work Items, or Proof rows.
   - Source email evidence remains durable in email_intake and duplicate counts
     are prevented by the intake record itself.

   Changes in 7.32.0:
   - Upgrades reviewed Signal Findings to require an explicit human route.
   - Preserves reviewed details while routing to Monitoring, Information,
     Investigation, or Work Item through the verified intake disposition engine.
   - Keeps source email evidence durable and prevents silent default routing.

   Changes in 7.31.0:
   - Adds the lightweight read-only get-client-findings route for Proof.
   - Restores Client Workspace to its verified operational query boundary.
   - Keeps reviewed Findings available to reporting without slowing or breaking
     operational client workspace reads.

   Changes in 7.30.0:
   - Exposes durable client_findings through the Client Workspace for Proof/reporting.
   - Preserves Findings as a separate intelligence source from Proof, Work, Communications, and raw monitoring.

   Changes in 7.29.0:
   - Adds human-reviewed Signal Finding capture for Universal Email Intake.
   - Stores final business details, analysis, and decision in client_findings without creating Proof, Communication, Investigation, or Work records.
   - Preserves the source email in email_intake as evidence and keeps analysis human-led.

   Changes in 7.28.0:
   - Restores proactive Media deadline attention from the 17-day agency preparation window.
   - Active flights now surface extend-or-replace decisions before run end even when current traffic is confirmed.
   - Preserves the 3-business-day station deadline and saved placement dispositions.

   Changes in 7.27.3:
   - Aligns direct Work Item Communication metadata with the existing OS contract:
     operational_decision=work_required and status=work_item_open.
   - Keeps Universal Intake disposition=requested_work.

   Changes in 7.27.2:
   - Corrects the Work Item success contract to report requested_work consistently.
   - Preserves recovery of the partially created first-attempt records.

   Changes in 7.27.1:
   - Corrects direct Work Item routing to use requested_work, matching the D1 CHECK constraint.
   - Preserves downstream duplicate recovery for the interrupted first attempt.

   Changes in 7.27.0:
   - Adds direct Work Item routing to Universal Email Intake human disposition.
   - Work routing writes one Communication and one Work Item, with no Investigation.
   - Preserves source email evidence in D1.

   Changes in 7.26.0:
   - Adds Investigation routing to Universal Email Intake human disposition.
   - Investigation writes one Communication and one Investigation, with no Work Item.
   - Preserves source email evidence in D1.

   Changes in 7.25.0:
   - Adds Monitoring routing to Universal Email Intake human disposition.
   - Monitoring writes exactly one Proof/history activity record and no Communication, Investigation, or Work Item.
   - Preserves source email evidence in D1.

   Changes in 7.24.0:
   - Adds Information routing to Universal Email Intake human disposition.
   - Information creates one Communication/history record and no Investigation or Work Item.
   - Requires explicit client selection and keeps source evidence in D1.

   Changes in 7.23.0:
   - Requires explicit confirmation for Universal Email Intake no-action writes.
   - Exposes Email Intake Disposition 1.1.0.
   - Prevents unconfirmed requests from reaching D1.

   Changes in 7.22.0:
   - Adds route-email-intake-disposition for durable human routing.
   - Phase 1 supports Delete — No Action Required only.
   - Preserves the email_intake evidence row and creates zero downstream OS records.
   - Makes no Gmail API call.

   Changes in 7.21.0:
   - Adds the read-only get-email-intake-queue route.
   - Reads ready_for_review email_intake rows directly from D1.
   - Does not scan Gmail or mutate intake records.
   - Preserves the live Cloudflare Email Routing handler unchanged.

   Changes in 7.20.0:
   - Adds a Cloudflare Email Routing email() handler.
   - Receives operational email directly into durable D1 email_intake records.
   - Uses postal-mime for provider-independent MIME parsing.
   - Requires an active email_intake_addresses record before accepting mail.
   - Deduplicates by Internet Message-ID, with SHA-256 fallback.
   - Performs no AI classification and no Gmail API reads during receipt.
   - Preserves every existing HTTP production route unchanged.

   Changes in 7.19.8:
   - Adds direct Client Workspace Investigation creation.
   - Routes create-investigation to investigationProcessing.js v7.6.0.
   - Preserves every existing production route unchanged.

   Changes in 7.19.7:
   - Adds privacy-minimized prospect-concept-view tracking to the Worker router.
   - Records personalized concept-page engagement against the exact Radar or
     promoted Prospect relationship without storing visitor PII.
   - Preserves current Radar outreach dates and Next Action cadence.

   Changes in 7.19.0:
   - Adds prospect-crm to the Worker action allowlist and router.
   - Connects routes/prospectCrm.js v1.0.0 without changing Prospect Intelligence.
   - Preserves every verified Gmail, Calendar, Historical Rehabilitation,
     Operating Session, Mission Control, Media, Work, and Investigation route.

   Changes in 7.18.0:
   - Adds read-only Gmail direct-Work candidate evaluation.
   - Adds human-approved Gmail Communication + direct Work Item creation.
   - Adds Delete — No Action Required, which moves Gmail to Trash with 0 OS writes.
   - Adds Keep as Information, which creates one Communication and no Work/Investigation.
   - Preserves Calendar, Historical Rehabilitation, Operating Sessions,
     Mission Control, Media, Work, and all existing production behavior.

   Changes in 7.17.0:
   - Adds calendar-operations to the Worker action allowlist.
   - Routes Calendar list/snapshot synchronization to calendarOperations.js v1.0.0.
   - Preserves Historical Rehabilitation, Operating Sessions, Gmail,
     Mission Control, Media, Work, and all existing production behavior.
   ========================================================= */

import {
  VERSION,
  API_CONTRACT_VERSION,
  ACTIONS,
  corsHeaders
} from "./shared/config.js";

import {
  clean,
  safeErrorMessage,
  logWorkerError,
  jsonResponse
} from "./shared/http.js";

import { handleCommunicationAnalysis } from "./routes/communicationAnalysis.js";
import { handleSourceEvidenceArchive, SOURCE_EVIDENCE_ACTION } from "./routes/sourceEvidenceArchive.js";
import { handleSocialPublishingOperations, SOCIAL_PUBLISHING_OPERATIONS_ACTION, SOCIAL_PUBLISHING_OPERATIONS_VERSION } from "./routes/socialPublishingOperations.js";
import { runSourceEvidenceRetention } from "./routes/sourceEvidenceRetention.js";
import { handleProspectIntelligence } from "./routes/prospectIntelligence.js";
import {
  handleProspectCrm,
  PROSPECT_CRM_ACTION
} from "./routes/prospectCrm.js";
import {
  handleProspectConceptView,
  PROSPECT_CONCEPT_VIEW_ACTION
} from "./routes/prospectConceptTracking.js";
import { handleClientWorkspace } from "./routes/clientWorkspace.js";
import { handleClientFindings, CLIENT_FINDINGS_VERSION } from "./routes/clientFindings.js";
import { handleClientDirectory } from "./routes/clientDirectory.js";
import { handleCommitOperationalDecision } from "./routes/operationalDecision.js";
import { handleMissionControl } from "./routes/missionControl.js";
import {
  handleCalendarOperations,
  CALENDAR_OPERATIONS_ACTION
} from "./routes/calendarOperations.js";
import {
  handleFinanceOperations,
  FINANCE_OPERATIONS_ACTION
} from "./routes/financeOperations.js";
import {
  handleScheduleOperations,
  SCHEDULE_OPERATIONS_ACTION,
  SCHEDULE_OPERATIONS_VERSION
} from "./routes/scheduleOperations.js";
import {
  handleMeasurementObservations,
  MEASUREMENT_OBSERVATIONS_ACTION,
  MEASUREMENT_OBSERVATIONS_VERSION
} from "./routes/measurementObservations.js";
import {
  handleCommercePerformance,
  COMMERCE_PERFORMANCE_ACTION,
  COMMERCE_PERFORMANCE_VERSION
} from "./routes/commercePerformance.js";
import {
  handleGrowthReviewIssueSelection,
  GROWTH_REVIEW_ISSUE_SELECTION_ACTION,
  GROWTH_REVIEW_ISSUE_SELECTION_VERSION
} from "./routes/growthReviewIssueSelection.js";
import {
  handleGrowthReviewInterpretation,
  GROWTH_REVIEW_INTERPRETATION_ACTION,
  GROWTH_REVIEW_INTERPRETATION_VERSION
} from "./routes/growthReviewInterpretation.js";
import {
  handleForwardLookOperations,
  FORWARD_LOOK_OPERATIONS_ACTION,
  FORWARD_LOOK_OPERATIONS_VERSION
} from "./routes/forwardLookOperations.js";
import { handleCreateInvestigation, handleProcessInvestigation } from "./routes/investigationProcessing.js";
import { handleGuidedInvestigation } from "./routes/guidedInvestigation.js";
import { handleProcessWorkItem, handleCreateRequestedWork, CREATE_REQUESTED_WORK_ACTION } from "./routes/workItemProcessing.js";
import { handleMediaOperations } from "./routes/mediaOperations.js";
import { handleOperationalReviews } from "./routes/operationalReviews.js";
import {
  handleAgencyCommand,
  AGENCY_COMMAND_ACTION
} from "./routes/agencyCommand.js";
import {
  handleIntelligenceProcessing,
  INTELLIGENCE_PROCESSING_ACTION
} from "./routes/intelligenceProcessing.js";
import {
  handleActivityIntelligence,
  ACTIVITY_INTELLIGENCE_ACTION
} from "./routes/activityIntelligence.js";
import {
  handleCommunicationIntelligence,
  COMMUNICATION_INTELLIGENCE_ACTION
} from "./routes/communicationIntelligence.js";
import {
  handleIntelligenceRefresh,
  INTELLIGENCE_REFRESH_ACTION
} from "./routes/intelligenceRefresh.js";
import {
  handleIntelligenceBacklog,
  INTELLIGENCE_BACKLOG_ACTION
} from "./routes/intelligenceBacklog.js";
import {
  handleHistoricalRehabilitation,
  handleHistoricalRehabilitationProposals,
  handleHistoricalRehabilitationBulk,
  HISTORICAL_REHABILITATION_ACTION,
  HISTORICAL_REHABILITATION_PROPOSAL_ACTION,
  HISTORICAL_REHABILITATION_BULK_ACTION
} from "./routes/historicalRehabilitation.js";

import { handleGmailGet, handleGmailAction } from "./routes/gmailIntegration.js";
import {
  handleGmailWorkRequests,
  GMAIL_WORK_REQUEST_ACTIONS
} from "./routes/gmailWorkRequests.js";
import {
  handleGmailDispositions,
  GMAIL_DISPOSITION_ACTIONS
} from "./routes/gmailDispositions.js";
import {
  handleOperatingSessions,
  OPERATING_SESSION_ACTION_LIST
} from "./routes/operatingSessions.js";
import {
  handleOperatingSessionIntake,
  PREPARE_OPERATING_SESSION_ACTION
} from "./routes/operatingSessionIntake.js";
import {
  handleInboundEmail,
  EMAIL_INTAKE_VERSION
} from "./routes/emailIntake.js";
import {
  handleEmailIntakeQueue,
  EMAIL_INTAKE_QUEUE_VERSION
} from "./routes/emailIntakeQueue.js";
import {
  handleEmailIntakeDisposition,
  EMAIL_INTAKE_DISPOSITION_VERSION
} from "./routes/emailIntakeDisposition.js";
import {
  handleEmailIntakeFinding,
  EMAIL_INTAKE_FINDING_VERSION
} from "./routes/emailIntakeFinding.js";
import {
  handleGoogleReviewQuickAction,
  GOOGLE_REVIEW_QUICK_ACTION_VERSION
} from "./routes/googleReviewQuickAction.js";
import {
  handleGmailIntakeSync,
  GMAIL_INTAKE_SYNC_VERSION
} from "./routes/gmailIntakeSync.js";

const WORKER_FILE_VERSION = "7.44.5";

const SUPPORTED_ACTIONS = [
  ACTIONS.ANALYZE_COMMUNICATION,
  ACTIONS.ANALYZE_PROSPECT_INTELLIGENCE,
  PROSPECT_CRM_ACTION,
  SOURCE_EVIDENCE_ACTION,
  SOCIAL_PUBLISHING_OPERATIONS_ACTION,
  PROSPECT_CONCEPT_VIEW_ACTION,
  ACTIONS.GET_CLIENT_WORKSPACE,
  ACTIONS.GET_CLIENT_FINDINGS,
  ACTIONS.GET_CLIENT_DIRECTORY,
  ACTIONS.COMMIT_OPERATIONAL_DECISION,
  ACTIONS.GET_MISSION_CONTROL,
  CALENDAR_OPERATIONS_ACTION,
  SCHEDULE_OPERATIONS_ACTION,
  FORWARD_LOOK_OPERATIONS_ACTION,
  MEASUREMENT_OBSERVATIONS_ACTION,
  COMMERCE_PERFORMANCE_ACTION,
  GROWTH_REVIEW_ISSUE_SELECTION_ACTION,
  GROWTH_REVIEW_INTERPRETATION_ACTION,
  FINANCE_OPERATIONS_ACTION,
  ACTIONS.GET_GUIDED_INVESTIGATION,
  ACTIONS.CREATE_INVESTIGATION,
  ACTIONS.PROCESS_INVESTIGATION,
  ACTIONS.PROCESS_WORK_ITEM,
  CREATE_REQUESTED_WORK_ACTION,
  ACTIONS.GET_MEDIA_OPERATIONS,
  ACTIONS.OPERATIONAL_REVIEWS,
  AGENCY_COMMAND_ACTION,
  INTELLIGENCE_PROCESSING_ACTION,
  ACTIVITY_INTELLIGENCE_ACTION,
  COMMUNICATION_INTELLIGENCE_ACTION,
  INTELLIGENCE_REFRESH_ACTION,
  INTELLIGENCE_BACKLOG_ACTION,
  HISTORICAL_REHABILITATION_ACTION,
  HISTORICAL_REHABILITATION_PROPOSAL_ACTION,
  HISTORICAL_REHABILITATION_BULK_ACTION,
  ACTIONS.GET_GMAIL_STATUS,
  ACTIONS.PREVIEW_GMAIL_INBOX,
  ACTIONS.APPROVE_GMAIL_MONITORING,
  ACTIONS.APPROVE_GMAIL_INVESTIGATION,
  ACTIONS.CREATE_GMAIL_DRAFT,
  ACTIONS.GET_EMAIL_INTAKE_QUEUE,
  ACTIONS.SAVE_EMAIL_INTAKE_FINDING,
  ACTIONS.ROUTE_EMAIL_INTAKE_DISPOSITION,
  ACTIONS.GOOGLE_REVIEW_QUICK_ACTION,
  ACTIONS.SYNC_GMAIL_INTAKE,
  ...GMAIL_WORK_REQUEST_ACTIONS,
  ...GMAIL_DISPOSITION_ACTIONS,
  PREPARE_OPERATING_SESSION_ACTION,
  ...OPERATING_SESSION_ACTION_LIST
].filter(Boolean);

export default {
  async fetch(request, env) {
    const requestId = crypto.randomUUID();
    const requestStartedAt = Date.now();

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method === "GET") {
      const gmailResponse = await handleGmailGet(request, env, requestId);
      if (gmailResponse) return gmailResponse;
      return jsonResponse({
        ok: true,
        status: "online",
        system: "GCM OS Operational Worker",
        version: VERSION,
        workerFileVersion: WORKER_FILE_VERSION,
        emailIntakeVersion: EMAIL_INTAKE_VERSION,
        emailIntakeQueueVersion: EMAIL_INTAKE_QUEUE_VERSION,
        emailIntakeDispositionVersion: EMAIL_INTAKE_DISPOSITION_VERSION,
        emailIntakeFindingVersion: EMAIL_INTAKE_FINDING_VERSION,
        googleReviewQuickActionVersion: GOOGLE_REVIEW_QUICK_ACTION_VERSION,
        gmailIntakeSyncVersion: GMAIL_INTAKE_SYNC_VERSION,
        clientFindingsVersion: CLIENT_FINDINGS_VERSION,
        scheduleOperationsVersion: SCHEDULE_OPERATIONS_VERSION,
        forwardLookOperationsVersion: FORWARD_LOOK_OPERATIONS_VERSION,
        socialPublishingOperationsVersion: SOCIAL_PUBLISHING_OPERATIONS_VERSION,
        measurementObservationsVersion: MEASUREMENT_OBSERVATIONS_VERSION,
        commercePerformanceVersion: COMMERCE_PERFORMANCE_VERSION,
        growthReviewIssueSelectionVersion: GROWTH_REVIEW_ISSUE_SELECTION_VERSION,
        growthReviewInterpretationVersion: GROWTH_REVIEW_INTERPRETATION_VERSION,
        contractVersion: API_CONTRACT_VERSION,
        sprint: "Universal Email Intake — Cloudflare Email Routing",
        architecture:
          "Modular production router with Universal Email Intake, Prospect CRM, Prospect Concept Tracking, Agency Command, Calendar Operations, Gmail operator decisions, Historical Rehabilitation, Intelligence Backlog, Intelligence Refresh, Communication Intelligence, Activity Intelligence, Intelligence Processing, Prospect Intelligence, Communications analysis, Guided Investigation, and operational processing.",
        actions: SUPPORTED_ACTIONS,
        engines: [
          "universal-email-intake",
          "prospect-crm",
          "prospect-concept-tracking",
          "agency-command",
          "calendar-operations",
          "schedule-operations",
          "forward-look-operations",
          "social-publishing-operations",
          "measurement-observations",
          "commerce-performance",
          "growth-review-issue-selection",
          "growth-review-interpretation",
          "gmail-work-requests",
          "gmail-dispositions",
          "historical-rehabilitation",
          "intelligence-backlog",
          "intelligence-refresh",
          "communication-intelligence",
          "activity-intelligence",
          "intelligence-processing",
          "prospect-intelligence",
          "communications-review-adapter",
          "notification-detection",
          "evidence-extraction",
          "business-meaning",
          "operational-routing",
          "consultant-summary",
          "client-workspace",
          "client-directory",
          "operational-decision-commit",
          "mission-control",
          "guided-investigation",
          "investigation-processing",
          "work-item-processing",
          "media-operations",
          "operational-reviews"
        ],
        modules: {
          shared: ["config", "http", "database", "ai"],
          routes: [
            "email-intake",
            "prospect-crm",
            "prospect-concept-tracking",
            "agency-command",
            "calendar-operations",
            "schedule-operations",
            "measurement-observations",
            "commerce-performance",
            "growth-review-issue-selection",
            "growth-review-interpretation",
            "gmail-work-requests",
            "gmail-dispositions",
            "historical-rehabilitation",
            "intelligence-backlog",
            "intelligence-refresh",
            "communication-intelligence",
            "activity-intelligence",
            "intelligence-processing",
            "prospect-intelligence",
            "communication-analysis",
            "client-workspace",
            "client-directory",
            "operational-decision",
            "mission-control",
            "guided-investigation",
            "investigation-processing",
            "work-item-processing",
            "media-operations",
            "operational-reviews"
          ]
        },
        requestId
      });
    }

    if (request.method !== "POST") {
      return jsonResponse({
        ok: false,
        requestId,
        error: "Method not allowed."
      }, 405);
    }

    let body;

    try {
      body = await request.json();
    } catch (error) {
      logWorkerError({
        requestId,
        route: "request-parser",
        stage: "request_validation",
        error
      });

      return jsonResponse({
        ok: false,
        requestId,
        error: "The request body must contain valid JSON.",
        details: safeErrorMessage(error)
      }, 400);
    }

    const action = clean(body?.action);

    try {
      if (action === PREPARE_OPERATING_SESSION_ACTION) {
        return await handleOperatingSessionIntake(body, env, requestId, request);
      }
      if (OPERATING_SESSION_ACTION_LIST.includes(action)) {
        return await handleOperatingSessions(body, env, requestId, request);
      }
      if (GMAIL_WORK_REQUEST_ACTIONS.includes(action)) {
        return await handleGmailWorkRequests(body, env, requestId);
      }
      if (GMAIL_DISPOSITION_ACTIONS.includes(action)) {
        return await handleGmailDispositions(body, env, requestId);
      }
      switch (action) {
        case ACTIONS.GET_EMAIL_INTAKE_QUEUE:
          return await handleEmailIntakeQueue(body, env, requestId);

        case ACTIONS.SAVE_EMAIL_INTAKE_FINDING:
          return await handleEmailIntakeFinding(body, env, requestId);

        case ACTIONS.ROUTE_EMAIL_INTAKE_DISPOSITION:
          return await handleEmailIntakeDisposition(body, env, requestId);

        case ACTIONS.GOOGLE_REVIEW_QUICK_ACTION:
          return await handleGoogleReviewQuickAction(body, env, requestId, request);

        case ACTIONS.SYNC_GMAIL_INTAKE:
          return await handleGmailIntakeSync(body, env, requestId);

        case ACTIONS.GET_GMAIL_STATUS:
        case ACTIONS.PREVIEW_GMAIL_INBOX:
        case ACTIONS.APPROVE_GMAIL_MONITORING:
        case ACTIONS.APPROVE_GMAIL_INVESTIGATION:
        case ACTIONS.CREATE_GMAIL_DRAFT:
        case ACTIONS.CONFIRM_PROSPECT_GMAIL_SEND:
          return await handleGmailAction(body, env, requestId);

        case AGENCY_COMMAND_ACTION:
          return await handleAgencyCommand(body, env, requestId);

        case INTELLIGENCE_PROCESSING_ACTION:
          return await handleIntelligenceProcessing(body, env, requestId);

        case ACTIVITY_INTELLIGENCE_ACTION:
          return await handleActivityIntelligence(body, env, requestId);

        case COMMUNICATION_INTELLIGENCE_ACTION:
          return await handleCommunicationIntelligence(body, env, requestId);

        case INTELLIGENCE_REFRESH_ACTION:
          return await handleIntelligenceRefresh(body, env, requestId);

        case INTELLIGENCE_BACKLOG_ACTION:
          return await handleIntelligenceBacklog(body, env, requestId);

        case HISTORICAL_REHABILITATION_ACTION:
          return await handleHistoricalRehabilitation(body, env, requestId);

        case HISTORICAL_REHABILITATION_PROPOSAL_ACTION:
          return await handleHistoricalRehabilitationProposals(body, env, requestId);

        case HISTORICAL_REHABILITATION_BULK_ACTION:
          return await handleHistoricalRehabilitationBulk(body, env, requestId);

        case ACTIONS.ANALYZE_PROSPECT_INTELLIGENCE:
          return await handleProspectIntelligence(body, env, requestId);

        case PROSPECT_CRM_ACTION:
          return await handleProspectCrm(body, env, requestId);

        case SOURCE_EVIDENCE_ACTION:
          return await handleSourceEvidenceArchive(body, env, requestId, request);

        case SOCIAL_PUBLISHING_OPERATIONS_ACTION:
          return await handleSocialPublishingOperations(body, env, requestId, request);

        case PROSPECT_CONCEPT_VIEW_ACTION:
          return await handleProspectConceptView(body, env, requestId);

        case ACTIONS.ANALYZE_COMMUNICATION:
          return await handleCommunicationAnalysisWithReviewAdapter(
            body,
            env,
            requestId
          );

        case ACTIONS.GET_CLIENT_WORKSPACE:
          return await handleClientWorkspace(body, env, requestId);

        case ACTIONS.GET_CLIENT_FINDINGS:
          return await handleClientFindings(body, env, requestId);

        case ACTIONS.GET_CLIENT_DIRECTORY:
          return await handleClientDirectory(body, env, requestId);

        case ACTIONS.COMMIT_OPERATIONAL_DECISION:
          return await handleCommitOperationalDecision(body, env, requestId);

        case ACTIONS.GET_MISSION_CONTROL:
          return await handleMissionControl(body, env, requestId);

        case CALENDAR_OPERATIONS_ACTION:
          return await handleCalendarOperations(body, env, requestId);

        case SCHEDULE_OPERATIONS_ACTION:
          return await handleScheduleOperations(body, env, requestId);

        case FORWARD_LOOK_OPERATIONS_ACTION:
          return await handleForwardLookOperations(body, env, requestId);

        case MEASUREMENT_OBSERVATIONS_ACTION:
          return await handleMeasurementObservations(body, env, requestId);

        case COMMERCE_PERFORMANCE_ACTION:
          return await handleCommercePerformance(body, env, requestId);

        case GROWTH_REVIEW_ISSUE_SELECTION_ACTION:
          return await handleGrowthReviewIssueSelection(body, env, requestId);

        case GROWTH_REVIEW_INTERPRETATION_ACTION:
          return await handleGrowthReviewInterpretation(body, env, requestId);

        case FINANCE_OPERATIONS_ACTION:
          return await handleFinanceOperations(body, env, requestId);

        case ACTIONS.GET_GUIDED_INVESTIGATION:
          return await handleGuidedInvestigation(body, env, requestId);

        case ACTIONS.CREATE_INVESTIGATION:
          return await handleCreateInvestigation(body, env, requestId);

        case ACTIONS.PROCESS_INVESTIGATION:
          return await handleProcessInvestigation(body, env, requestId);

        case ACTIONS.PROCESS_WORK_ITEM:
          return await handleProcessWorkItem(body, env, requestId);

        case CREATE_REQUESTED_WORK_ACTION:
          return await handleCreateRequestedWork(body, env, requestId);

        case ACTIONS.GET_MEDIA_OPERATIONS:
          return await handleMediaOperations(body, env, requestId);

        case ACTIONS.OPERATIONAL_REVIEWS:
          return await handleOperationalReviews(body, env, requestId);

        default:
          return jsonResponse({
            ok: false,
            requestId,
            version: VERSION,
            workerFileVersion: WORKER_FILE_VERSION,
            error: action
              ? `Unsupported action: ${action}`
              : "An action is required.",
            supportedActions: SUPPORTED_ACTIONS
          }, 400);
      }
    } catch (error) {
      logWorkerError({
        requestId,
        route: action || "unknown",
        stage: "request_handler",
        error
      });

      return jsonResponse({
        ok: false,
        requestId,
        version: VERSION,
        workerFileVersion: WORKER_FILE_VERSION,
        processingStatus: "failed",
        error: safeErrorMessage(error),
        executionTimeMs: Date.now() - requestStartedAt
      }, 500);
    }
  },

  async email(message, env, ctx) {
    return await handleInboundEmail(message, env, ctx);
  },

  // Cloudflare Cron Trigger: expire only closed Radar advertising images
  // past the approved 30-day period, with R2 / D1 client-sharing checks.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runSourceEvidenceRetention(env).catch(error => {
      console.error("Private advertising evidence retention failed", String(error?.message || error));
    }));
  }
};

async function handleCommunicationAnalysisWithReviewAdapter(
  body,
  env,
  requestId
) {
  const response = await handleCommunicationAnalysis(body, env, requestId);

  if (!response || typeof response.json !== "function") {
    return response;
  }

  let payload;

  try {
    payload = await response.json();
  } catch {
    return response;
  }

  if (
    response.ok &&
    payload?.ok === true &&
    payload?.analysis &&
    typeof payload.analysis === "object"
  ) {
    payload.analysis = buildCommunicationsReviewAnalysis(payload);
    payload.reviewAdapter = {
      applied: true,
      version: "1.0.0",
      workerFileVersion: WORKER_FILE_VERSION
    };
  }

  return jsonResponse(payload, response.status);
}

function buildCommunicationsReviewAnalysis(payload) {
  const original = payload.analysis || {};
  const classification = payload.classification || {};
  const recognition = payload.reportRecognition || {};
  const evidence = payload.evidence || {};
  const meaning = payload.businessMeaning || {};
  const wwPowd = payload.wwPowdAnalysis || {};
  const consultant = payload.consultantSummary || {};
  const clientObject =
    payload.client && typeof payload.client === "object"
      ? payload.client
      : {};

  const source = firstMeaningful(
    original.source,
    sourceForNotificationType(classification.notificationType),
    sourceForPlatform(classification.platform),
    sourceForPlatform(recognition.platform),
    evidence.visibleSource
  ) || "Unknown";

  const communicationType = firstMeaningful(
    original.communicationType,
    typeForNotificationType(classification.notificationType),
    humanize(recognition.reportType),
    classification.notificationFamily
  ) || "General Communication";

  const title = firstMeaningful(
    original.title,
    buildReviewTitle({
      source,
      communicationType,
      label: meaning.operationalLabel
    }),
    evidence.visibleSubject
  ) || "Client communication";

  const operationalSummary = firstMeaningful(
    original.operationalSummary,
    wwPowd.operationalSummary,
    meaning.operationalSummary,
    consultant.summary,
    buildEvidenceSummary(evidence, classification)
  ) || "The communication was received and requires human review.";

  const businessImpact = firstMeaningful(
    original.businessImpact,
    wwPowd.businessImpact,
    meaning.businessImpact
  ) || "Business impact has not yet been verified.";

  const recommendedAction = firstMeaningful(
    original.recommendedAction,
    wwPowd.nextAction,
    meaning.recommendedAction,
    consultant.nextAction
  ) || "Review and retain the communication.";

  const reasoning = firstMeaningful(
    original.reasoning,
    wwPowd.reasoning,
    meaning.reasoning,
    evidence.uncertainty
  ) || "The recommendation is based on the strongest structured evidence returned by the analysis pipeline.";

  return {
    ...original,
    client: firstMeaningful(
      original.client,
      original.clientName,
      clientObject.name
    ),
    clientName: firstMeaningful(
      original.clientName,
      original.client,
      clientObject.name
    ),
    clientCode: firstMeaningful(
      original.clientCode,
      original.clientId,
      clientObject.id
    ),
    source,
    communicationType,
    title,
    operationalSummary,
    businessImpact,
    recommendedAction,
    reasoning,
    evidenceSummary: buildEvidenceSummary(evidence, classification),
    reviewEvidence: {
      visibleSource: evidence.visibleSource || null,
      visibleSubject: evidence.visibleSubject || null,
      visibleFacts: Array.isArray(evidence.visibleFacts)
        ? evidence.visibleFacts
        : [],
      visibleMetrics: Array.isArray(evidence.visibleMetrics)
        ? evidence.visibleMetrics
        : [],
      confidence: evidence.confidence || null,
      notificationType: classification.notificationType || null,
      notificationFamily: classification.notificationFamily || null,
      reportType: recognition.reportType || null,
      reportFamily: recognition.reportFamily || null
    }
  };
}

function firstMeaningful(...values) {
  for (const value of values) {
    const text = clean(value);
    if (!text) continue;
    if (isWeakFallback(text)) continue;
    return text;
  }
  return "";
}

function isWeakFallback(value) {
  const normalized = clean(value).toLowerCase();
  return [
    "unknown",
    "general communication",
    "client communication",
    "an unknown communication was received.",
    "a unknown communication was received.",
    "the communication was received.",
    "review the communication."
  ].includes(normalized);
}

function sourceForNotificationType(value) {
  const sources = {
    position_tracking: "SEMrush",
    backlink_audit: "SEMrush",
    site_audit: "SEMrush",
    page_indexing_resolution: "Google Search Console",
    merchant_listing_structured_data: "Google Search Console",
    disavow_file_update: "Google Search Console",
    search_performance: "Google Search Console",
    business_profile: "Google Business Profile",
    analytics: "Google Analytics"
  };
  return sources[clean(value).toLowerCase()] || "";
}

function sourceForPlatform(value) {
  const platforms = {
    semrush: "SEMrush",
    google_search_console: "Google Search Console",
    google_business_profile: "Google Business Profile",
    google_analytics: "Google Analytics",
    google_merchant_center: "Google Merchant Center",
    client_email: "Client",
    vendor_email: "Vendor"
  };
  return platforms[clean(value).toLowerCase()] || humanize(value);
}

function typeForNotificationType(value) {
  const types = {
    position_tracking: "SEO Ranking Alert",
    page_indexing_resolution: "Page Indexing Resolution Confirmation",
    backlink_audit: "SEO Backlink Alert",
    site_audit: "Technical SEO Audit Alert",
    merchant_listing_structured_data:
      "Merchant Listings Structured Data Alert",
    search_performance: "Search Performance Notification",
    business_profile: "Local Presence Notification",
    analytics: "Analytics Notification",
    client_request: "Client or Human Communication",
    vendor_notice: "Vendor Notice",
    billing_notice: "Billing Notice",
    access_security: "Access Alert"
  };
  return types[clean(value).toLowerCase()] || "";
}

function buildReviewTitle({ source, communicationType, label }) {
  const cleanLabel = clean(label);
  if (cleanLabel) return `${source} ${communicationType} — ${cleanLabel}`;
  if (source && communicationType) return `${source} — ${communicationType}`;
  return source || communicationType || "";
}

function buildEvidenceSummary(evidence, classification) {
  const values = [];

  if (evidence?.visibleSubject) {
    values.push(clean(evidence.visibleSubject));
  }

  const facts = Array.isArray(evidence?.visibleFacts)
    ? evidence.visibleFacts
    : [];

  const metrics = Array.isArray(evidence?.visibleMetrics)
    ? evidence.visibleMetrics
    : [];

  for (const item of [...metrics, ...facts]) {
    const text = evidenceItemToText(item);

    if (text && !values.some(existing =>
      existing.toLowerCase() === text.toLowerCase()
    )) {
      values.push(text);
    }
  }

  if (!values.length && classification?.notificationFamily) {
    values.push(clean(classification.notificationFamily));
  }

  return values.slice(0, 12).join("; ");
}

function evidenceItemToText(item) {
  if (item === null || item === undefined) return "";
  if (typeof item === "string" || typeof item === "number") return clean(item);
  if (typeof item !== "object") return "";

  const label = clean(
    item.label ||
    item.key ||
    item.name ||
    item.metric ||
    item.category
  );

  const value = clean(
    item.displayValue ||
    item.display_value ||
    item.value ||
    item.statement ||
    item.evidence ||
    item.text
  );

  if (label && value) return `${label}: ${value}`;
  return label || value;
}

function humanize(value) {
  const text = clean(value);
  if (!text || text.toLowerCase() === "unknown") return "";
  return text
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, character => character.toUpperCase());
}
