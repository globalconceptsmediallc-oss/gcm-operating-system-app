/* =========================================================
   Global Concepts Media Operating System
   File: shared/today-email-intake.js
   Version: 2.8.1
   Status: Production Road-Test Candidate
   Sprint: Google Review Quick Action
   Purpose:
   Keep Today lightweight. Incoming email is a signal title only until Andy
   chooses Ready for Review. Client and reporting period are inferred from
   source metadata when the evidence supports them. The operator must explicitly
   choose the durable route before the reviewed finding can be saved to D1.

   Changes — 2.8.1:
   - Restricts multiple-review actions to genuine notification subjects with Google source evidence.
   - GitHub pull-request titles and generic review mentions stay in normal intake.

   Changes — 2.8.0:
   - Adds Log Multiple Reviews and a client-scoped review ledger with secure operator sign-in.
   - Keeps the existing single-review and full-review paths unchanged.
   - Uses individually verified source details, not guessed review text or dates.

   Changes — 2.7.0:
   - Adds Reply in Gmail to standard Universal Email Intake review cards when the source is a live Gmail message.
   - Creates a review-only draft in the exact Gmail thread using the preserved sender, thread ID, and Internet Message-ID.
   - Does not route, close, or mutate the intake record when preparing a reply.

   Changes — 2.6.1:
   - Fixes Reporting Period false positives where ordinary prose such as “may negatively affect” was interpreted as the month May.
   - Uses explicit month/year evidence first, then falls back to the source email date.

   Changes — 2.6.0:
   - Save & Route now immediately asks the Worker to clear that exact finalized source message from Gmail Inbox.
   - Google Review Count & Close uses the same exact-intake cleanup path.
   - Gmail cleanup failure does not roll back a successful D1 save; the operator gets a clear pending-cleanup status.
   - Reporting Period now falls back to the source email date when the historical intake body does not contain a readable month/year.

   Changes — 2.5.0:
   - Refresh Inbox & Intake scans Gmail in small paged Worker calls so Cloudflare subrequest limits are not exceeded.
   - Processed Gmail messages are collected during scan, then trashed in separately verified batches.
   - Improves client prefill by matching compact client names and website roots such as A1actionsafeandlock, Northfloridasafes, Hbguns, and Sesafes.

   Changes — 2.4.2:
   - Distinguishes Gmail authorization failures from D1 reconciliation failures.
   - Reconnect Gmail is shown only for actual Google authorization problems.
   - D1/SQL sync failures report as sync errors without falsely telling the operator to reconnect Gmail.

   Changes — 2.4.1:
   - Gmail authorization failure no longer blocks the durable D1 Signal Review queue.
   - Shows Reconnect Gmail when Google reports an expired or revoked token.
   - Keeps Refresh Inbox & Intake available while Gmail is disconnected so already-staged D1 signals remain reviewable.

   Changes — 2.4.0:
   - Refresh Intake now reconciles the live Global Concepts Media Gmail Inbox against D1 before rendering the queue.
   - Newly arrived Inbox messages are staged into Universal Intake.
   - Gmail messages are moved to Trash only when the matching D1 intake record is already processed.
   - The refresh status reports how many messages were staged and how many processed messages were cleared.

   Changes — 2.3.0:
   - Adds an editable suggested response to the Google review Quick Action card.
   - Renames the review link to Open Review so the operator remains in control of posting.
   - Keeps Mark Responded & Count Review as the final completion action.

   Changes — 2.2.2:
   - Fixes Google review detection for notifications whose preserved body does not expose a parseable star rating.
   - The review-subject pattern is enough to use Quick Action unless the source explicitly shows a rating below 4 stars.
   - Keeps explicitly low-rated reviews in the full review workflow.

   Changes — 2.2.0:
   - Detects routine positive Google Business Profile review notifications.
   - Replaces the full analysis form with a compact Reply Now + Mark Responded & Count Review workflow.
   - Shows the client's recorded review count for the source month.
   - Routine review completion creates no Finding, Communication, Investigation,
     Work Item, or Proof row; the durable email_intake source remains evidence.
   - Keeps a Use Full Review escape hatch for reviews that need operational judgment.

   Changes — 2.1.2:
   - Moves Decision / Route below Decision / next action so routing is the final human choice.
   - Keeps Client and Reporting period first, then Details, What we learned, Decision,
     and only then the final route selection before source evidence and Save & Route.

   Changes — 2.1.1:
   - Preserves the route success confirmation after the queue refreshes.
   - Keeps the processed card removed while leaving the exact Finding / Communication /
     Investigation / Work Item confirmation visible in Morning Command.
   - Applies the same durable confirmation behavior to Delete — No Action Required.

   Changes — 2.1.0:
   - Restores an explicit Decision / Route control to Signal Review.
   - Requires Monitoring, Information, Investigation, or Work Item before save.
   - Saves the three reviewed finding fields with the selected route in one action.
   - Keeps Delete — No Action Required as a separate two-step safety action.

   Changes — 2.0.4:
   - Prefills weekly Semrush reporting periods from explicit Date lines such as
     "Date: Sep, 1-8, 2026".
   - Keeps reporting-period extraction limited to source metadata only.

   Changes — 2.0.3:
   - Signal Review client selection now includes the full D1 client directory,
     including inactive/historical clients, so older reports such as South
     Florida Safes can still be reviewed and recorded accurately.
   - Non-active client statuses are labeled in the dropdown instead of hidden.

   Changes — 2.0.2:
   - Infers month-only report subjects such as "Your August Search performance"
     using the source email year, so historical Search Console reports prefill
     August 2026 instead of forcing manual entry.
   - Preserves human-led analysis and the existing Finding workflow.

   Changes — 2.0.1:
   - Prefills Client from the durable client directory by matching the source
     subject/body to the client's website domain or exact client name.
   - Prefills Reporting period from explicit source text first, then from a
     month/year named in the subject.
   - These are metadata conveniences only; they do not make business decisions.
   ========================================================= */

(() => {
  "use strict";

  const FILE_VERSION = "2.8.1";
  const WORKER_URL =
    "https://gcm-business-intelligence-worker.globalconceptsmediallc.workers.dev/";
  const QUEUE_ACTION = "get-email-intake-queue";
  const SYNC_GMAIL_ACTION = "sync-gmail-intake";
  const SAVE_FINDING_ACTION = "save-email-intake-finding";
  const DISPOSITION_ACTION = "route-email-intake-disposition";
  const CLIENT_DIRECTORY_ACTION = "get-client-directory";
  const GOOGLE_REVIEW_ACTION = "google-review-quick-action";
  const CREATE_GMAIL_DRAFT_ACTION = "create-gmail-draft";
  const MAX_VISIBLE_EMAILS = 25;

  let previewButton = null;
  let preview = null;
  let statusCopy = null;
  let connectButton = null;
  let gmailSyncWarning = "";
  let gmailReconnectRequired = false;
  let busy = false;
  let clientDirectory = [];

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function injectStyles() {
    if (document.getElementById("gcm-signal-review-style")) return;

    const style = document.createElement("style");
    style.id = "gcm-signal-review-style";
    style.textContent = `
      .gcm-signal-card{border:1px solid var(--border,#dbe2ec);border-radius:14px;background:#fff;overflow:hidden}
      .gcm-signal-row{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:14px 16px}
      .gcm-signal-title{margin:0;color:var(--gcm-navy-950,#071426);font-size:.9rem;line-height:1.35;font-weight:850}
      .gcm-signal-review-button{flex:0 0 auto;min-height:36px;padding:0 13px;border:1px solid #b9d3f5;border-radius:9px;background:#f3f8ff;color:#1f5fae;font-weight:850;cursor:pointer}
      .gcm-signal-review-button:hover,.gcm-signal-review-button:focus-visible{background:#eaf3ff;outline:none}
      .gcm-review-panel{padding:16px;border-top:1px solid var(--border,#dbe2ec);background:#fbfcfe}
      .gcm-review-context{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;color:var(--text-muted,#637083);font-size:.72rem}
      .gcm-review-grid{display:grid;grid-template-columns:minmax(220px,.8fr) minmax(220px,.8fr);gap:12px}
      .gcm-review-field{display:grid;gap:6px}
      .gcm-review-field.gcm-review-wide{grid-column:1/-1}
      .gcm-review-label{color:var(--text-soft,#8290a3);font-size:.64rem;font-weight:900;text-transform:uppercase;letter-spacing:.08em}
      .gcm-review-input,.gcm-review-select,.gcm-review-textarea{width:100%;border:1px solid var(--border,#dbe2ec);border-radius:9px;background:#fff;color:var(--text,#132238);font:inherit;font-size:.78rem}
      .gcm-review-input,.gcm-review-select{min-height:38px;padding:0 10px}
      .gcm-review-textarea{min-height:118px;padding:10px 11px;line-height:1.5;resize:vertical}
      .gcm-review-route-note{margin:0;color:var(--text-muted,#637083);font-size:.7rem;line-height:1.45}
      .gcm-review-source{margin:12px 0;border:1px solid var(--border,#dbe2ec);border-radius:10px;background:#fff}
      .gcm-review-source summary{padding:10px 12px;cursor:pointer;color:var(--gcm-navy-900,#0b1d33);font-size:.75rem;font-weight:850}
      .gcm-review-body{max-height:360px;overflow:auto;margin:0;padding:12px;border-top:1px solid var(--border,#dbe2ec);white-space:pre-wrap;overflow-wrap:anywhere;color:var(--text,#132238);font-family:inherit;font-size:.75rem;line-height:1.5}
      .gcm-review-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px}
      .gcm-review-save{min-height:38px;padding:0 14px;border:0;border-radius:9px;background:var(--gcm-blue-600,#1f68d8);color:#fff;font-weight:900;cursor:pointer}
      .gcm-review-secondary{min-height:38px;padding:0 13px;border:1px solid var(--border,#dbe2ec);border-radius:9px;background:#fff;color:var(--gcm-navy-900,#0b1d33);font-weight:850;cursor:pointer}
      .gcm-review-no-action{min-height:38px;padding:0 13px;border:1px solid #e5bcbc;border-radius:9px;background:#fff7f7;color:#9d3030;font-weight:850;cursor:pointer}
      .gcm-review-no-action[data-confirm-armed="true"]{background:#ffe8e8;border-color:#d78484;color:#7f2020}
      .gcm-review-status{color:var(--text-muted,#637083);font-size:.72rem;font-weight:750}
      .gcm-review-quick{display:grid;gap:14px}
      .gcm-review-quick-summary{display:grid;grid-template-columns:minmax(220px,1fr) minmax(180px,.65fr);gap:12px}
      .gcm-review-quick-card{border:1px solid var(--border,#dbe2ec);border-radius:11px;background:#fff;padding:14px}
      .gcm-review-quick-kicker{margin:0 0 5px;color:var(--text-soft,#8290a3);font-size:.64rem;font-weight:900;text-transform:uppercase;letter-spacing:.08em}
      .gcm-review-quick-value{margin:0;color:var(--gcm-navy-950,#071426);font-size:1rem;font-weight:900;line-height:1.35}
      .gcm-review-count{font-size:1.55rem}
      .gcm-review-quick-note{margin:5px 0 0;color:var(--text-muted,#637083);font-size:.72rem;line-height:1.45}
      .gcm-review-reply{display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:0 14px;border-radius:9px;background:var(--gcm-blue-600,#1f68d8);color:#fff;text-decoration:none;font-weight:900}
      .gcm-review-count-button{min-height:38px;padding:0 14px;border:0;border-radius:9px;background:#0b7a46;color:#fff;font-weight:900;cursor:pointer}
      .gcm-review-full-button{min-height:38px;padding:0 13px;border:1px solid var(--border,#dbe2ec);border-radius:9px;background:#fff;color:var(--gcm-navy-900,#0b1d33);font-weight:850;cursor:pointer}
      .gcm-intake-empty{padding:18px;border:1px dashed var(--border,#dbe2ec);border-radius:12px;background:#fbfcfe;color:var(--text-muted,#637083);font-size:.8rem;text-align:center}
      .gcm-gmail-reconnect{display:inline-flex;align-items:center;justify-content:center;min-height:38px;padding:0 14px;border:1px solid var(--border,#dbe2ec);border-radius:9px;background:#fff;color:var(--gcm-navy-900,#0b1d33);text-decoration:none;font-weight:900}
      @media(max-width:760px){.gcm-signal-row{align-items:flex-start}.gcm-review-grid{grid-template-columns:1fr}}
    `;

    document.head.appendChild(style);
  }

  async function post(action, extra = {}) {
    const response = await fetch(WORKER_URL, {
      method:"POST",
      headers:{
        "Content-Type":"application/json",
        Accept:"application/json"
      },
      body:JSON.stringify({action,...extra})
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok || payload?.ok !== true) {
      throw new Error(
        typeof payload?.error === "string"
          ? payload.error
          : payload?.error?.message || `HTTP ${response.status}`
      );
    }

    return payload;
  }

  async function cleanupProcessedIntake(intakeId) {
    try {
      return await post(SYNC_GMAIL_ACTION,{
        operation:"trash_intake",
        workspaceKey:"gcm",
        intakeId
      });
    } catch (error) {
      return {
        ok:false,
        cleanupError:String(error?.message || error || "Gmail cleanup failed.")
      };
    }
  }

  function gmailCleanupMessage(result) {
    if (Number(result?.movedToTrash || 0) === 1) {
      return " Gmail source moved to Trash.";
    }
    if (result?.verifiedProcessed === true && result?.wasInInbox === false) {
      return " Gmail source was already out of Inbox.";
    }
    if (result?.cleanupError) {
      return ` Gmail cleanup pending: ${result.cleanupError}`;
    }
    return "";
  }

  function formatReceivedAt(value) {
    if (!value) return "Received time unavailable";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? String(value)
      : date.toLocaleString();
  }

  function normalizeHost(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const url = /^https?:\/\//i.test(raw) ? new URL(raw) : new URL(`https://${raw}`);
      return String(url.hostname || "").toLowerCase().replace(/^www\./,"");
    } catch {
      return raw.toLowerCase()
        .replace(/^https?:\/\//,"")
        .replace(/^www\./,"")
        .split("/")[0]
        .trim();
    }
  }

  function inferClientId(record) {
    const existing = Number(record?.client?.id);
    if (Number.isInteger(existing) && existing > 0) return existing;

    const haystack = [
      record?.subject,
      record?.bodyText,
      record?.sender?.name,
      record?.sender?.address
    ].map(value => String(value || "").toLowerCase()).join("\n");

    for (const client of clientDirectory) {
      const host = normalizeHost(client?.website);
      if (host && haystack.includes(host)) return Number(client.id);
    }

    for (const client of clientDirectory) {
      const name = String(client?.name || "").trim().toLowerCase();
      if (name && name.length >= 4 && haystack.includes(name)) return Number(client.id);
    }

    const compactHaystack = haystack.replace(/[^a-z0-9]/g,"");
    for (const client of clientDirectory) {
      const compactName = String(client?.name || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g,"");
      const hostRoot = normalizeHost(client?.website)
        .split(".")[0]
        .replace(/[^a-z0-9]/g,"");

      if (compactName.length >= 5 && compactHaystack.includes(compactName)) {
        return Number(client.id);
      }
      if (hostRoot.length >= 5 && compactHaystack.includes(hostRoot)) {
        return Number(client.id);
      }
    }

    return null;
  }

  function inferReportingPeriod(record) {
    const body = String(record?.bodyText || "");
    const subject = String(record?.subject || "");

    const explicit = body.match(/(?:reporting\s*period|performance\s*period)\s*:\s*([^\n\r]+)/i);
    if (explicit?.[1]) {
      const value = explicit[1].trim().replace(/[.;]+$/,"");
      if (value) return value;
    }

    const semrushDate = body.match(/^Date:\s*([A-Za-z]{3,9}),?\s*([^\n\r]+)/im);
    if (semrushDate?.[1] && semrushDate?.[2]) {
      const months = {jan:"January",january:"January",feb:"February",february:"February",mar:"March",march:"March",apr:"April",april:"April",may:"May",jun:"June",june:"June",jul:"July",july:"July",aug:"August",august:"August",sep:"September",sept:"September",september:"September",oct:"October",october:"October",nov:"November",november:"November",dec:"December",december:"December"};
      const month = months[String(semrushDate[1]).toLowerCase()];
      if (month) return `${month} ${semrushDate[2].trim()}`;
    }

    const monthPattern = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})/i;
    const subjectMonth = subject.match(monthPattern);
    if (subjectMonth) {
      return `${subjectMonth[1][0].toUpperCase()}${subjectMonth[1].slice(1).toLowerCase()} ${subjectMonth[2]}`;
    }

    const bodyMonth = body.match(monthPattern);
    if (bodyMonth) {
      return `${bodyMonth[1][0].toUpperCase()}${bodyMonth[1].slice(1).toLowerCase()} ${bodyMonth[2]}`;
    }

    const sourceDate = new Date(record?.sourceDate || record?.receivedAt || "");
    if (!Number.isNaN(sourceDate.getTime())) {
      return sourceDate.toLocaleString("en-US",{
        month:"long",
        year:"numeric"
      });
    }

    return "";
  }

  function buildClientOptions(selectedId) {
    const selected = Number(selectedId);
    return [
      '<option value="">Choose client…</option>',
      ...clientDirectory.map(client => {
        const value = Number(client?.id);
        const baseLabel = client?.name || client?.clientCode || `Client #${value}`;
        const status = String(client?.status || "").toLowerCase();
        const label = status && status !== "active"
          ? `${baseLabel} (${client?.statusLabel || status})`
          : baseLabel;
        return `<option value="${escapeHtml(value)}"${selected === value ? " selected" : ""}>${escapeHtml(label)}</option>`;
      })
    ].join("");
  }

  function parseGoogleReview(record) {
    const subject = String(record?.subject || "");
    const body = String(record?.bodyText || "");
    const subjectMatch = subject.match(/^(.+?)\s+left a review for\s+(.+)$/i);

    if (!subjectMatch) return null;

    const ratingMatch = body.match(/new\s+([1-5])-star review/i);
    const rating = Number(ratingMatch?.[1] || 0);
    const replyMatch =
      body.match(/\[Reply to review\]\((https?:\/\/[^)\s]+)\)/i) ||
      body.match(/(https?:\/\/business\.google\.com\/[^\s)]+)/i);

    const dateValue = String(record?.sourceDate || record?.receivedAt || "");
    const directDateMatch = dateValue.match(/^(\d{4})-(\d{2})/);
    const parsedDate = new Date(dateValue);
    const reviewMonth = directDateMatch
      ? `${directDateMatch[1]}-${directDateMatch[2]}`
      : !Number.isNaN(parsedDate.getTime())
        ? `${parsedDate.getUTCFullYear()}-${String(parsedDate.getUTCMonth() + 1).padStart(2,"0")}`
        : "";
    const reviewMonthLabel = reviewMonth
      ? new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric",timeZone:"UTC"})
          .format(new Date(`${reviewMonth}-01T00:00:00Z`))
      : "Review month";

    const reviewer = subjectMatch[1].trim();
    const business = subjectMatch[2].trim();
    const reviewText = extractGoogleReviewText(body, reviewer);

    return {
      reviewer,
      business,
      rating,
      replyUrl:replyMatch?.[1] || "",
      reviewText,
      reviewMonth,
      reviewMonthLabel
    };
  }

  function extractGoogleReviewText(body, reviewer) {
    const normalized = String(body || "").replace(/\u200d|\u200c|\u200b|\ufeff/g,"").trim();
    if (!normalized) return "";

    const reviewerIndex = normalized.toLowerCase().indexOf(String(reviewer || "").toLowerCase());
    if (reviewerIndex < 0) return "";

    const afterReviewer = normalized.slice(reviewerIndex + String(reviewer || "").length).trim();
    const replyIndex = afterReviewer.indexOf("[Reply to review]");
    return (replyIndex >= 0 ? afterReviewer.slice(0,replyIndex) : afterReviewer).trim();
  }

  function buildGoogleReviewSuggestedResponse(review) {
    const firstName = String(review?.reviewer || "").trim().split(/\s+/)[0] || "Thank you";
    const business = String(review?.business || "").trim();
    const reviewText = String(review?.reviewText || "").toLowerCase();

    if (/40 years|decades|many years|for years/.test(reviewText)) {
      return `${firstName}, thank you for your continued support over the years and for sharing your connection to Harry. We truly appreciate you continuing to choose ${business}. It means a lot to our team, and we look forward to seeing you again.`;
    }

    return `${firstName}, thank you for taking the time to leave a review. We truly appreciate your support of ${business} and are grateful you chose us. We look forward to seeing you again.`;
  }

  function renderGoogleReviewRecord(record, review) {
    const article = document.createElement("article");
    article.className = "gcm-signal-card";
    article.dataset.intakeId = String(record?.id || "");

    const inferredClientId = inferClientId(record);
    const stars = review.rating > 0 ? "★".repeat(review.rating) : "Google review";
    const suggestedResponse = buildGoogleReviewSuggestedResponse(review);

    article.innerHTML = `
      <div class="gcm-signal-row">
        <h3 class="gcm-signal-title">${escapeHtml(record?.subject || "(No subject)")}</h3>
        <button class="gcm-signal-review-button" type="button" data-gcm-ready-review>
          Quick Action
        </button>
      </div>
      <div class="gcm-review-panel" data-gcm-review-panel hidden>
        <div class="gcm-review-context">
          <span>Google Business Profile review</span>
          <span>·</span>
          <span>${escapeHtml(formatReceivedAt(record?.receivedAt))}</span>
        </div>

        <div class="gcm-review-quick">
          <label class="gcm-review-field">
            <span class="gcm-review-label">Client</span>
            <select class="gcm-review-select" data-gcm-review-client>
              ${buildClientOptions(inferredClientId)}
            </select>
          </label>

          <div class="gcm-review-quick-summary">
            <div class="gcm-review-quick-card">
              <p class="gcm-review-quick-kicker">New review</p>
              <p class="gcm-review-quick-value">${escapeHtml(stars)} · ${escapeHtml(review.reviewer)}</p>
              <p class="gcm-review-quick-note">${escapeHtml(review.business)} · ${escapeHtml(review.reviewMonthLabel)}</p>
            </div>
            <div class="gcm-review-quick-card">
              <p class="gcm-review-quick-kicker">${escapeHtml(review.reviewMonthLabel)} reviews recorded</p>
              <p class="gcm-review-quick-value gcm-review-count" data-gcm-review-month-count>—</p>
              <p class="gcm-review-quick-note">Only the monthly count is preserved as the business metric.</p>
            </div>
          </div>

          <label class="gcm-review-field">
            <span class="gcm-review-label">Suggested response</span>
            <textarea class="gcm-review-textarea" data-gcm-review-response>${escapeHtml(suggestedResponse)}</textarea>
          </label>

          <div class="gcm-review-actions">
            ${review.replyUrl
              ? `<a class="gcm-review-reply" href="${escapeHtml(review.replyUrl)}" target="_blank" rel="noopener">Open Review</a>`
              : ""}
            <button class="gcm-review-count-button" type="button" data-gcm-count-review>
              Mark Responded &amp; Count Review
            </button>
            <button class="gcm-review-full-button" type="button" data-gcm-full-review>
              Use Full Review
            </button>
            <span class="gcm-review-status" data-gcm-review-status>
              Use the suggested response, open the review, post it, then count the review. No Finding, Communication, Investigation, Work Item, or Proof record will be created.
            </span>
          </div>
        </div>
      </div>
    `;

    const ready = article.querySelector("[data-gcm-ready-review]");
    const panel = article.querySelector("[data-gcm-review-panel]");
    const countButton = article.querySelector("[data-gcm-count-review]");
    const fullReview = article.querySelector("[data-gcm-full-review]");

    ready?.addEventListener("click", async () => {
      panel.hidden = false;
      ready.hidden = true;
      setStatus("Routine Google review: use the suggested response, open the review, post it, then count it for the client month.");
      article.querySelector("[data-gcm-review-client]")?.focus();
      await loadGoogleReviewMonthCount(article, review);
    });

    article.querySelector("[data-gcm-review-client]")?.addEventListener("change", () => {
      loadGoogleReviewMonthCount(article, review);
    });

    countButton?.addEventListener("click", () => countGoogleReview(article, countButton, review));

    fullReview?.addEventListener("click", () => {
      const replacement = renderRecord(record,{forceStandard:true});
      article.replaceWith(replacement);
      replacement.querySelector("[data-gcm-ready-review]")?.click();
    });

    attachMultipleReviewAction(article, record);
    return article;
  }

  async function loadGoogleReviewMonthCount(card, review) {
    const clientId = Number(card.querySelector("[data-gcm-review-client]")?.value);
    const count = card.querySelector("[data-gcm-review-month-count]");
    const status = card.querySelector("[data-gcm-review-status]");

    if (!Number.isInteger(clientId) || clientId <= 0 || !review.reviewMonth) {
      if (count) count.textContent = "—";
      return;
    }

    try {
      const result = await post(GOOGLE_REVIEW_ACTION,{
        operation:"get_month_count",
        workspaceKey:"gcm",
        clientId,
        reviewMonth:review.reviewMonth
      });
      if (count) count.textContent = String(Number(result?.monthlyCount || 0));
    } catch (error) {
      if (count) count.textContent = "—";
      if (status) status.textContent = `Could not load the monthly review count: ${error.message}`;
    }
  }

  async function countGoogleReview(card, button, review) {
    if (busy || !card || !button) return;

    const intakeId = Number(card.dataset.intakeId);
    const clientId = Number(card.querySelector("[data-gcm-review-client]")?.value);
    const status = card.querySelector("[data-gcm-review-status]");

    if (!Number.isInteger(clientId) || clientId <= 0) {
      if (status) status.textContent = "Choose the client before counting the review.";
      card.querySelector("[data-gcm-review-client]")?.focus();
      return;
    }

    busy = true;
    button.disabled = true;
    button.textContent = "Counting…";
    if (status) status.textContent = "Closing the review intake and updating the monthly review count.";

    try {
      const result = await post(GOOGLE_REVIEW_ACTION,{
        operation:"count_and_close",
        workspaceKey:"gcm",
        intakeId,
        clientId,
        reviewMonth:review.reviewMonth
      });

      if (
        result?.evidenceRetained !== true ||
        result?.findingCreated !== false ||
        result?.communicationCreated !== false ||
        result?.activityRecordCreated !== false ||
        result?.investigationCreated !== false ||
        result?.workItemCreated !== false
      ) {
        throw new Error("Google review quick-action safety check failed.");
      }

      busy = false;
      const monthLabel = review.reviewMonthLabel || result?.reviewMonth || "this month";
      const gmailCleanup = await cleanupProcessedIntake(intakeId);
      const successMessage =
        `${result?.clientName || "Client"} — ${monthLabel} reviews recorded: ${Number(result?.monthlyCount || 0)}. Review counted and intake closed.${gmailCleanupMessage(gmailCleanup)}`;

      await refreshQueue({preserveStatus:true});
      setStatus(successMessage);
    } catch (error) {
      busy = false;
      button.disabled = false;
      button.textContent = "Mark Responded & Count Review";
      if (status) status.textContent = `Review quick action failed: ${error.message}`;
      setStatus(`Review quick action failed: ${error.message}`);
    }
  }

  function isRoutineGoogleReview(review) {
    if (!review) return false;
    return review.rating === 0 || review.rating >= 4;
  }

  function renderRecord(record, options = {}) {
    const googleReview = parseGoogleReview(record);
    if (googleReview && !options.forceStandard && isRoutineGoogleReview(googleReview)) {
      return renderGoogleReviewRecord(record, googleReview);
    }

    const article = document.createElement("article");
    article.className = "gcm-signal-card";
    article.dataset.intakeId = String(record?.id || "");

    const inferredClientId = inferClientId(record);
    const inferredReportingPeriod = inferReportingPeriod(record);

    article.innerHTML = `
      <div class="gcm-signal-row">
        <h3 class="gcm-signal-title">${escapeHtml(record?.subject || "(No subject)")}</h3>
        <button class="gcm-signal-review-button" type="button" data-gcm-ready-review>
          Ready for Review
        </button>
      </div>
      <div class="gcm-review-panel" data-gcm-review-panel hidden>
        <div class="gcm-review-context">
          <span>${escapeHtml(record?.sender?.name || record?.sender?.address || "Unknown sender")}</span>
          <span>·</span>
          <span>${escapeHtml(formatReceivedAt(record?.receivedAt))}</span>
        </div>

        <div class="gcm-review-grid">
          <label class="gcm-review-field">
            <span class="gcm-review-label">Client</span>
            <select class="gcm-review-select" data-gcm-review-client>
              ${buildClientOptions(inferredClientId)}
            </select>
          </label>

          <label class="gcm-review-field">
            <span class="gcm-review-label">Reporting period</span>
            <input class="gcm-review-input" data-gcm-review-period value="${escapeHtml(inferredReportingPeriod)}" placeholder="Example: August 2026" />
          </label>

          <label class="gcm-review-field gcm-review-wide">
            <span class="gcm-review-label">Details to preserve</span>
            <textarea class="gcm-review-textarea" data-gcm-review-details placeholder="The important facts, measurements, comparisons, gains, declines, pages, queries, products, or other details we learned during review."></textarea>
          </label>

          <label class="gcm-review-field gcm-review-wide">
            <span class="gcm-review-label">What we learned</span>
            <textarea class="gcm-review-textarea" data-gcm-review-analysis placeholder="The business meaning or pattern supported by the details."></textarea>
          </label>

          <label class="gcm-review-field gcm-review-wide">
            <span class="gcm-review-label">Decision / next action</span>
            <textarea class="gcm-review-textarea" data-gcm-review-decision placeholder="What we decided after the review. Leave blank if this is only a recorded finding."></textarea>
          </label>

          <label class="gcm-review-field gcm-review-wide">
            <span class="gcm-review-label">Final Decision / Route</span>
            <select class="gcm-review-select" data-gcm-review-route>
              <option value="">Choose route…</option>
              <option value="monitoring">Monitoring / Finding</option>
              <option value="investigation">Investigation</option>
              <option value="requested_work">Work Item</option>
              <option value="information">Information / Communication</option>
            </select>
            <p class="gcm-review-route-note">
              Choose this last, after reviewing the evidence and writing the decision. Monitoring saves the finding only. Investigation creates a Communication + Investigation. Work Item creates a Communication + Work Item. Information creates a Communication/history record.
            </p>
          </label>
        </div>

        <details class="gcm-review-source">
          <summary>Source email</summary>
          <pre class="gcm-review-body">${escapeHtml(String(record?.bodyText || "").trim() || "[No readable message body was preserved.]")}</pre>
        </details>

        <div class="gcm-review-actions">
          <button class="gcm-review-save" type="button" data-gcm-save-finding>Save &amp; Route</button>
          ${String(record?.provider || "").toLowerCase()==="gmail_live_sync" && record?.providerThreadId ? '<button class="gcm-review-secondary" type="button" data-gcm-reply-gmail>Reply in Gmail</button>' : ""}
          <button class="gcm-review-secondary" type="button" data-gcm-close-review>Close Review</button>
          <button class="gcm-review-no-action" type="button" data-gcm-no-action>Delete — No Action Required</button>
          <span class="gcm-review-status" data-gcm-review-status>Nothing is saved until a route is chosen and the review is complete.</span>
        </div>
      </div>
    `;

    const ready = article.querySelector("[data-gcm-ready-review]");
    const panel = article.querySelector("[data-gcm-review-panel]");
    const close = article.querySelector("[data-gcm-close-review]");
    const save = article.querySelector("[data-gcm-save-finding]");
    const noAction = article.querySelector("[data-gcm-no-action]");
    const replyGmail = article.querySelector("[data-gcm-reply-gmail]");

    ready?.addEventListener("click", () => {
      panel.hidden = false;
      ready.hidden = true;
      setStatus("Review the signal, work the details with your intelligence process, then save only what matters.");
      article.querySelector("[data-gcm-review-client]")?.focus();
    });

    close?.addEventListener("click", () => {
      panel.hidden = true;
      ready.hidden = false;
    });

    save?.addEventListener("click", () => saveFinding(article, save));
    replyGmail?.addEventListener("click", () => prepareGmailReply(article, replyGmail, record));
    noAction?.addEventListener("click", () => handleNoAction(article, noAction));

    if (!options.forceStandard) attachMultipleReviewAction(article, record);
    return article;
  }


  async function prepareGmailReply(card, button, record) {
    if (busy || !card || !button) return;
    const status = card.querySelector("[data-gcm-review-status]");
    const to = String(record?.replyToAddress || record?.sender?.address || "").trim();
    const originalSubject = String(record?.subject || "").trim();
    const subject = /^re:/i.test(originalSubject) ? originalSubject : `Re: ${originalSubject}`;
    const threadId = String(record?.providerThreadId || "").trim();
    const inReplyTo = String(record?.sourceHeaders?.internet_message_id || "").trim();

    if (!to || !threadId) {
      if (status) status.textContent = "This intake record does not contain enough Gmail thread evidence to prepare a safe reply.";
      return;
    }

    const replyBody = window.prompt("Draft your reply. Gmail will open it for review before anything is sent.", "");
    if (replyBody === null) return;
    if (!String(replyBody).trim()) {
      if (status) status.textContent = "Enter a reply before creating the Gmail draft.";
      return;
    }

    busy = true;
    button.disabled = true;
    button.textContent = "Preparing Reply…";
    if (status) status.textContent = "Creating a review-only Gmail draft in the original thread.";

    try {
      const result = await post(CREATE_GMAIL_DRAFT_ACTION,{
        to,
        subject,
        body:String(replyBody).trim(),
        threadId,
        inReplyTo
      });
      if (!result?.draftId) throw new Error("Gmail did not return a draft ID.");
      if (status) status.textContent = "Reply draft created in the original Gmail thread. Review and send it in Gmail; this intake remains open until you route or close it.";
      if (result?.gmailUrl) window.open(result.gmailUrl,"_blank","noopener,noreferrer");
    } catch (error) {
      if (status) status.textContent = `Reply draft failed: ${error.message}`;
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = "Reply in Gmail";
    }
  }

  async function saveFinding(card, button) {
    if (busy || !card || !button) return;

    const intakeId = Number(card.dataset.intakeId);
    const clientId = Number(card.querySelector("[data-gcm-review-client]")?.value);
    const reportingPeriod = String(card.querySelector("[data-gcm-review-period]")?.value || "").trim();
    const disposition = String(card.querySelector("[data-gcm-review-route]")?.value || "").trim();
    const details = String(card.querySelector("[data-gcm-review-details]")?.value || "").trim();
    const analysis = String(card.querySelector("[data-gcm-review-analysis]")?.value || "").trim();
    const decision = String(card.querySelector("[data-gcm-review-decision]")?.value || "").trim();
    const status = card.querySelector("[data-gcm-review-status]");

    if (!Number.isInteger(clientId) || clientId <= 0) {
      if (status) status.textContent = "Choose the client before saving.";
      card.querySelector("[data-gcm-review-client]")?.focus();
      return;
    }

    if (!["monitoring","information","investigation","requested_work"].includes(disposition)) {
      if (status) status.textContent = "Choose the Decision / Route before saving.";
      card.querySelector("[data-gcm-review-route]")?.focus();
      return;
    }

    if (!details) {
      if (status) status.textContent = "Enter the important details we learned before saving.";
      card.querySelector("[data-gcm-review-details]")?.focus();
      return;
    }

    busy = true;
    button.disabled = true;
    button.textContent = "Saving & Routing…";
    if (status) status.textContent = "Saving the reviewed finding and applying the selected route. Source email remains evidence.";

    try {
      const result = await post(SAVE_FINDING_ACTION, {
        workspaceKey:"gcm",
        intakeId,
        clientId,
        reportingPeriod,
        details,
        analysis,
        decision,
        disposition
      });

      if (!Number(result?.findingId) || result?.evidenceRetained !== true) {
        throw new Error("Finding save safety check failed.");
      }

      if (
        disposition === "monitoring" &&
        (
          Number(result?.communicationsCreated || 0) !== 0 ||
          Number(result?.activityRecordsCreated || 0) !== 0 ||
          Number(result?.investigationsCreated || 0) !== 0 ||
          Number(result?.workItemsCreated || 0) !== 0
        )
      ) {
        throw new Error("Monitoring routing safety check failed.");
      }

      if (
        disposition === "information" &&
        (
          !Number(result?.communicationId) ||
          Number(result?.activityRecordsCreated || 0) !== 0 ||
          Number(result?.investigationId || 0) !== 0 ||
          Number(result?.workItemId || 0) !== 0
        )
      ) {
        throw new Error("Information routing safety check failed.");
      }

      if (
        disposition === "investigation" &&
        (
          !Number(result?.communicationId) ||
          !Number(result?.investigationId) ||
          Number(result?.activityRecordsCreated || 0) !== 0 ||
          Number(result?.workItemId || 0) !== 0
        )
      ) {
        throw new Error("Investigation routing safety check failed.");
      }

      if (
        disposition === "requested_work" &&
        (
          !Number(result?.communicationId) ||
          !Number(result?.workItemId) ||
          Number(result?.activityRecordsCreated || 0) !== 0 ||
          Number(result?.investigationId || 0) !== 0
        )
      ) {
        throw new Error("Work Item routing safety check failed.");
      }

      busy = false;
      const routeLabel = {
        monitoring:"Monitoring / Finding",
        information:"Information / Communication",
        investigation:"Investigation",
        requested_work:"Work Item"
      }[disposition] || disposition;

      const linked = [
        result?.communicationId ? `Communication #${result.communicationId}` : "",
        result?.investigationId ? `Investigation #${result.investigationId}` : "",
        result?.workItemId ? `Work Item #${result.workItemId}` : ""
      ].filter(Boolean).join(" + ");

      const gmailCleanup = await cleanupProcessedIntake(intakeId);
      const successMessage =
        `Finding #${result.findingId} saved as ${routeLabel}.${linked ? ` ${linked} linked.` : ""} Source email remains evidence.${gmailCleanupMessage(gmailCleanup)}`;

      await refreshQueue({preserveStatus:true});
      setStatus(successMessage);
    } catch (error) {
      busy = false;
      button.disabled = false;
      button.textContent = "Save & Route";
      if (status) status.textContent = `Finding save failed: ${error.message}`;
      setStatus(`Finding save failed: ${error.message}`);
    }
  }

  async function handleNoAction(card, button) {
    if (busy || !card || !button) return;

    const intakeId = Number(card.dataset.intakeId);
    const status = card.querySelector("[data-gcm-review-status]");

    if (button.dataset.confirmArmed !== "true") {
      button.dataset.confirmArmed = "true";
      button.textContent = "Confirm No Action";
      if (status) status.textContent = "Nothing changed yet. Click Confirm No Action again within 10 seconds.";
      window.setTimeout(() => {
        if (!button.isConnected || button.disabled) return;
        if (button.dataset.confirmArmed !== "true") return;
        button.dataset.confirmArmed = "false";
        button.textContent = "Delete — No Action Required";
        if (status) status.textContent = "Nothing is saved until a route is chosen and the review is complete.";
      },10000);
      return;
    }

    button.dataset.confirmArmed = "false";
    busy = true;
    button.disabled = true;
    button.textContent = "Saving…";

    try {
      const result = await post(DISPOSITION_ACTION, {
        workspaceKey:"gcm",
        intakeId,
        disposition:"delete",
        confirmed:true,
        confirmation:"delete-no-action-required"
      });

      if (result?.evidenceRetained !== true) {
        throw new Error("No-action evidence retention check failed.");
      }

      busy = false;
      const successMessage =
        `Intake #${intakeId} closed with no action. Source evidence remains in D1.`;
      await refreshQueue({preserveStatus:true});
      setStatus(successMessage);
    } catch (error) {
      busy = false;
      button.disabled = false;
      button.textContent = "Delete — No Action Required";
      if (status) status.textContent = `No-action save failed: ${error.message}`;
    }
  }

  function setStatus(text) {
    if (statusCopy) statusCopy.textContent = text;
  }

  function ensureReconnectButton() {
    if (connectButton && document.body.contains(connectButton)) return connectButton;
    const actions = document.querySelector(".morning-command-actions");
    if (!actions) return null;
    const link = document.createElement("a");
    link.id = "gmail-connect-button";
    link.className = "gcm-gmail-reconnect";
    link.textContent = "Reconnect Gmail";
    link.hidden = true;
    actions.appendChild(link);
    connectButton = link;
    return link;
  }

  function showReconnectButton() {
    const button = ensureReconnectButton();
    if (!button) return;
    button.hidden = false;
    button.textContent = "Reconnect Gmail";
    button.href = WORKER_URL + "auth/google?return_to=" + encodeURIComponent(location.href) + "&reauthorize=1";
  }

  function hideReconnectButton() {
    const button = ensureReconnectButton();
    if (!button) return;
    button.hidden = true;
    button.removeAttribute("href");
  }

  function isGmailAuthorizationError(error) {
    const message = String(error?.message || error || "");
    return /expired|revoked|invalid_grant|gmail is not connected|authorization/i.test(message);
  }

  async function loadClientDirectory() {
    const result = await post(CLIENT_DIRECTORY_ACTION);
    clientDirectory = (Array.isArray(result?.clients) ? result.clients : [])
      .filter(client => Number(client?.id) > 0 && (client?.name || client?.clientCode));
  }

  async function refreshQueue({preserveStatus=false} = {}) {
    if (busy || !preview || !previewButton) return;

    busy = true;
    preview.hidden = false;
    previewButton.disabled = true;
    previewButton.textContent = "Loading…";
    if (!preserveStatus) setStatus("Loading unprocessed signals from D1.");

    try {
      if (!clientDirectory.length) {
        await loadClientDirectory();
      }

      let sync = null;
      gmailSyncWarning = "";
      gmailReconnectRequired = false;

      let pageToken = "";
      let pageCount = 0;
      let totalStaged = 0;
      let totalScanned = 0;
      const processedByMessage = new Map();
      let accountEmail = "";

      try {
        do {
          sync = await post(SYNC_GMAIL_ACTION, {
            operation:"scan_page",
            workspaceKey:"gcm",
            scanLimit:20,
            pageToken
          });

          pageCount += 1;
          totalStaged += Number(sync?.newlyStaged || 0);
          totalScanned += Number(sync?.scannedInboxMessages || 0);
          accountEmail = sync?.accountEmail || accountEmail;

          for (const item of Array.isArray(sync?.processedItems) ? sync.processedItems : []) {
            if (item?.gmailMessageId && Number(item?.intakeId) > 0) {
              processedByMessage.set(item.gmailMessageId,{
                gmailMessageId:item.gmailMessageId,
                intakeId:Number(item.intakeId)
              });
            }
          }

          pageToken = String(sync?.nextPageToken || "");
        } while (pageToken && pageCount < 10);

        let movedToTrash = 0;
        const processedItems = [...processedByMessage.values()];
        for (let start = 0; start < processedItems.length; start += 20) {
          const batch = processedItems.slice(start,start + 20);
          const trashResult = await post(SYNC_GMAIL_ACTION, {
            operation:"trash_batch",
            workspaceKey:"gcm",
            items:batch
          });
          movedToTrash += Number(trashResult?.movedToTrash || 0);
        }

        sync = {
          ...(sync || {}),
          newlyStaged:totalStaged,
          movedToTrash,
          scannedInboxMessages:totalScanned,
          accountEmail,
          scanPages:pageCount,
          partialScan:Boolean(pageToken)
        };

        hideReconnectButton();
      } catch (syncError) {
        gmailSyncWarning = String(syncError?.message || syncError || "Gmail sync failed.");
        gmailReconnectRequired = isGmailAuthorizationError(syncError);
        if (gmailReconnectRequired) showReconnectButton();
        else hideReconnectButton();
      }

      const result = await post(QUEUE_ACTION, {
        workspaceKey:"gcm",
        limit:MAX_VISIBLE_EMAILS
      });

      const records = Array.isArray(result?.queue) ? result.queue : [];
      preview.replaceChildren(...records.map(renderRecord));

      if (!records.length) {
        const empty = document.createElement("div");
        empty.className = "gcm-intake-empty";
        empty.textContent = "No email signals are waiting for review.";
        preview.replaceChildren(empty);
        if (!preserveStatus) {
          if (gmailSyncWarning) {
            setStatus(
              gmailReconnectRequired
                ? `Morning Command is clear in D1 · Gmail reconnect required: ${gmailSyncWarning}`
                : `Morning Command is clear in D1 · Gmail sync error: ${gmailSyncWarning}`
            );
          } else {
            const staged = Number(sync?.newlyStaged || 0);
            const cleared = Number(sync?.movedToTrash || 0);
            const account = sync?.accountEmail ? ` · ${sync.accountEmail}` : "";
            const scanNote = sync?.partialScan
              ? ` · scanned first ${Number(sync?.scannedInboxMessages || 0)} inbox messages`
              : "";
            setStatus(`Morning Command is clear · ${staged} new staged · ${cleared} processed cleared from Gmail${account}${scanNote}.`);
          }
        }
      } else {
        const total = Number(result?.counts?.readyForReview || records.length);
        if (!preserveStatus) {
          if (gmailSyncWarning) {
            setStatus(
              gmailReconnectRequired
                ? `${total} signal${total === 1 ? "" : "s"} waiting in D1 · Gmail reconnect required: ${gmailSyncWarning}`
                : `${total} signal${total === 1 ? "" : "s"} waiting in D1 · Gmail sync error: ${gmailSyncWarning}`
            );
          } else {
            const staged = Number(sync?.newlyStaged || 0);
            const cleared = Number(sync?.movedToTrash || 0);
            const account = sync?.accountEmail ? ` · ${sync.accountEmail}` : "";
            const scanNote = sync?.partialScan
              ? ` · scanned first ${Number(sync?.scannedInboxMessages || 0)} inbox messages`
              : "";
            setStatus(
              `${total} signal${total === 1 ? "" : "s"} waiting · ${staged} new staged · ${cleared} processed cleared from Gmail${account}${scanNote}.`
            );
          }
        }
      }
    } catch (error) {
      const failed = document.createElement("div");
      failed.className = "gcm-intake-empty";
      failed.textContent = `Could not load Signal Review: ${error.message}`;
      preview.replaceChildren(failed);
      setStatus(`Signal Review load failed: ${error.message}`);
    } finally {
      busy = false;
      previewButton.disabled = false;
      previewButton.textContent = "Refresh Inbox & Intake";
    }
  }

  function replacePreviewButton() {
    const oldButton = document.getElementById("gmail-preview-button");
    if (!oldButton) return null;

    const replacement = oldButton.cloneNode(true);
    oldButton.replaceWith(replacement);

    replacement.disabled = false;
    replacement.textContent = "Refresh Inbox & Intake";
    replacement.addEventListener("click", refreshQueue);

    return replacement;
  }


  // Individual Google review ledger. New detailed reads/writes use the existing
  // signed GCM OS operator session; the old single-review action remains unchanged.
  const REVIEW_SESSION_KEY = "gcm-social-publishing-session";
  let reviewLedger = null;
  let ledgerSequence = 0;
  function consumeReviewSession() {
    const params = new URLSearchParams(location.hash.replace(/^#/,""));
    const token = params.get("gcm_os_session");
    if (!token) return;
    try { sessionStorage.setItem(REVIEW_SESSION_KEY,token); } catch {}
    params.delete("gcm_os_session");
    history.replaceState(null,"",location.pathname+location.search+(params.size?"#"+params.toString():""));
  }
  function reviewToken() {
    try { return sessionStorage.getItem(REVIEW_SESSION_KEY)||""; } catch { return ""; }
  }
  function signInForReviews() {
    const back = location.origin+location.pathname+location.search;
    location.href = WORKER_URL+"auth/google?os_login=1&return_to="+encodeURIComponent(back);
  }
  async function reviewApi(operation, payload={}) {
    if (!reviewToken()) throw Error("Secure Google operator sign-in is required.");
    const response=await fetch(WORKER_URL,{
      method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+reviewToken()},
      body:JSON.stringify({action:GOOGLE_REVIEW_ACTION,operation,workspaceKey:"gcm",...payload})
    });
    const data=await response.json().catch(()=>({}));
    if (response.status===401) {
      try { sessionStorage.removeItem(REVIEW_SESSION_KEY); } catch {}
      throw Error("Sign in securely to GCM OS, then reopen the review source.");
    }
    if (!response.ok || data.ok!==true) throw Error(data.error||"Review operation could not be confirmed.");
    return data;
  }
  function reviewButton(label, handler, primary=false) {
    const button=document.createElement("button");
    button.type="button";button.textContent=label;
    button.className=primary?"gcm-review-save":"gcm-review-secondary";
    button.addEventListener("click",handler);
    return button;
  }
  function isGoogleReviewNotification(subjectValue,bodyValue,senderValue) {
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
  function isGoogleReviewSource(record) {
    return isGoogleReviewNotification(record?.subject,record?.bodyText,record?.sender?.address);
  }
  function attachMultipleReviewAction(article,record) {
    if (!isGoogleReviewSource(record)) return;
    const button=reviewButton("Log Multiple Reviews",()=>{
      if (article.querySelector("[data-review-batch-editor]")) return;
      const previous=article.querySelector("[data-gcm-review-panel]");
      if (previous) previous.hidden=true;
      article.appendChild(buildReviewBatchEditor(record, inferClientId(record), false, article));
      button.disabled=true;
    });
    article.querySelector(".gcm-signal-row")?.appendChild(button);
  }
  const reviewStatusOptions =
    '<option value="unverified">Publication unverified</option>'+
    '<option value="pending">Response still needed</option>'+
    '<option value="published">Published — I verified the reply</option>';
  function reviewEntry(rows,initial={}) {
    const field=document.createElement("div");
    field.className="gcm-review-quick-card";
    field.setAttribute("data-individual-review","");
    field.innerHTML='<div class="gcm-review-grid">'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Reviewer *</span><input class="gcm-review-input" data-r-name maxlength="200" required></label>'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Rating *</span><select class="gcm-review-select" data-r-rating required><option value="">Choose rating</option>'+
      [5,4,3,2,1].map(n=>'<option value="'+n+'">'+n+' star'+(n===1?'':'s')+'</option>').join("")+'</select></label>'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Actual review date (if known)</span><input class="gcm-review-input" type="date" data-r-date></label>'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Response status</span><select class="gcm-review-select" data-r-status>'+reviewStatusOptions+'</select></label>'+
      '<label class="gcm-review-field gcm-review-wide"><span class="gcm-review-label">Exact review text (blank for rating-only review)</span><textarea class="gcm-review-textarea" data-r-text maxlength="12000"></textarea></label>'+
      '<label class="gcm-review-field gcm-review-wide"><span class="gcm-review-label">Google review ID (optional, if known)</span><input class="gcm-review-input" data-r-id maxlength="500"></label></div>';
    field.querySelector("[data-r-name]").value=initial.reviewer||"";
    field.querySelector("[data-r-rating]").value=initial.rating||"";
    const remove=reviewButton("Remove review",()=>{
      if(rows.children.length>1)field.remove();
    });
    field.appendChild(remove);rows.appendChild(field);
  }
  function buildReviewBatchEditor(record,clientId,historical,article=null) {
    const panel=document.createElement("div");
    panel.className="gcm-review-panel";panel.setAttribute("data-review-batch-editor","");
    panel.innerHTML='<h3>Log Multiple Reviews</h3>'+
      '<p class="gcm-review-route-note">One retained source email; one record per confirmed review. Enter the facts exactly as shown. If the actual review date is unknown, the notification month is used and labeled. A reply is not published until you verify it on Google.</p>'+
      '<div class="gcm-review-actions" data-review-login></div>'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Client *</span><select class="gcm-review-select" data-b-client>'+buildClientOptions(clientId)+'</select></label>'+
      '<details class="gcm-review-source" open><summary>Original source — '+escapeHtml(record?.subject||"Review notification")+'</summary><pre class="gcm-review-body">'+escapeHtml(record?.bodyText||"No source text is available.")+'</pre></details>'+
      '<p class="gcm-review-route-note">Source #'+escapeHtml(record?.id)+' · '+escapeHtml(formatReceivedAt(record?.sourceDate||record?.receivedAt))+'</p>'+
      '<div data-b-rows class="gcm-review-quick"></div>'+
      '<div class="gcm-review-actions" data-b-add></div>'+
      '<details class="gcm-review-source"><summary>Optional: verified Google Business Profile snapshot</summary>'+
      '<div class="gcm-review-panel gcm-review-grid">'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Published Google review total</span><input class="gcm-review-input" type="number" min="0" step="1" data-b-total></label>'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Published Google overall rating</span><input class="gcm-review-input" type="number" min="1" max="5" step="0.1" data-b-rating></label>'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Date observed on Google</span><input class="gcm-review-input" type="date" data-b-observed></label>'+
      '<p class="gcm-review-route-note">This is a separate observed total, never calculated by adding the new reviews.</p></div></details>'+
      '<label class="gcm-review-field"><span><input type="checkbox" data-b-confirm> I verified the client, distinct review entries and any published response against the source / Google.</span></label>'+
      '<div class="gcm-review-actions" data-b-actions></div><p role="status" class="gcm-review-status" data-b-status></p>';
    const rows=panel.querySelector("[data-b-rows]");
    const parsed=parseGoogleReview(record);
    reviewEntry(rows,parsed?{reviewer:parsed.reviewer,rating:parsed.rating||""}:{});
    reviewEntry(rows);
    panel.querySelector("[data-b-add]").appendChild(reviewButton("Add another review",()=>{
      if(rows.children.length<20) reviewEntry(rows);
    }));
    const login=panel.querySelector("[data-review-login]");
    login.appendChild(reviewButton(reviewToken()?"Google operator session available":"Secure Google Sign-In",signInForReviews));
    const client=panel.querySelector("[data-b-client]");
    if(historical)client.disabled=true;
    const status=panel.querySelector("[data-b-status]");
    if(historical)status.textContent="This source was previously counted as one notification. Confirm every distinct review; the historical source remains unchanged.";
    const save=reviewButton("Save reviews & close intake",async()=>{
      if(busy||save.disabled)return;
      if(!panel.querySelector("[data-b-confirm]").checked){status.textContent="Confirm the source and entries before saving.";return;}
      const selected=Number(client.value);
      if(!selected){status.textContent="Choose the correct client.";return;}
      const reviews=[...rows.children].map(row=>({
        reviewer:row.querySelector("[data-r-name]").value,
        rating:row.querySelector("[data-r-rating]").value,
        reviewDate:row.querySelector("[data-r-date]").value,
        reviewText:row.querySelector("[data-r-text]").value,
        responseStatus:row.querySelector("[data-r-status]").value,
        platformReviewId:row.querySelector("[data-r-id]").value
      }));
      if(reviews.some(r=>!r.reviewer.trim()||!r.rating)){status.textContent="Complete every reviewer and rating, or remove an unused row.";return;}
      const total=panel.querySelector("[data-b-total]").value;
      const rating=panel.querySelector("[data-b-rating]").value;
      const observedOn=panel.querySelector("[data-b-observed]").value;
      const profileSnapshot=total||rating||observedOn?{total,rating,observedOn}:null;
      busy=true;save.disabled=true;
      try {
        const result=await reviewApi("log_reviews",{intakeId:Number(record.id),clientId:selected,
          confirmSource:true,reviews,profileSnapshot});
        if(result.evidenceRetained!==true||!Array.isArray(result.reviews)||result.findingCreated!==false||
          result.communicationCreated!==false||result.activityRecordCreated!==false||
          result.investigationCreated!==false||result.workItemCreated!==false)
          throw Error("Review save readback could not be verified.");
        const resultText=(result.duplicate?"Source already logged. ":result.newlyRecorded+" new individual review(s) recorded. ")+
          result.reviews.length+" distinct review(s) linked to source #"+result.intakeId+". "+
          (result.months||[]).map(m=>m.reviewMonth+": "+m.individualCount+" individual + "+m.legacyCount+" legacy").join(" · ");
        status.textContent=resultText;
        if(!historical){
          const cleanup=await cleanupProcessedIntake(Number(record.id));
          busy=false;
          await refreshQueue({preserveStatus:true});
          setStatus(resultText+gmailCleanupMessage(cleanup));
        }else{
          busy=false;setStatus(resultText);
          panel.querySelectorAll("input,select,textarea,button").forEach(node=>node.disabled=true);
        }
        if(reviewLedger&&!reviewLedger.hidden) {
          const filters=reviewLedger.querySelector("[data-ledger-client]");
          filters.value=String(selected);
          if(result.months?.length)reviewLedger.querySelector("[data-ledger-month]").value=result.months[0].reviewMonth;
          await loadReviewLedger();
        }
      }catch(error){status.textContent=error.message;save.disabled=false;busy=false;}
    },true);
    panel.querySelector("[data-b-actions]").appendChild(save);
    panel.querySelector("[data-b-actions]").appendChild(reviewButton("Cancel",()=>{
      panel.remove();
      if(article) {
        const trigger=[...article.querySelectorAll("button")].find(b=>b.textContent==="Log Multiple Reviews");
        if(trigger)trigger.disabled=false;
      }
    }));
    return panel;
  }
  function installReviewLedger() {
    if(reviewLedger||!preview?.parentNode)return;
    consumeReviewSession();
    const panel=document.createElement("section");
    panel.className="gcm-review-panel";
    panel.innerHTML='<h3>Google Review Ledger</h3><p class="gcm-review-route-note">Client reputation and outstanding replies. Legacy notification counts are shown separately from individually recorded reviews.</p>'+
      '<div class="gcm-review-actions" data-ledger-actions></div>'+
      '<div class="gcm-review-grid"><label class="gcm-review-field"><span class="gcm-review-label">Client</span><select class="gcm-review-select" data-ledger-client><option value="">Choose client…</option></select></label>'+
      '<label class="gcm-review-field"><span class="gcm-review-label">Reporting month</span><input class="gcm-review-input" type="month" data-ledger-month></label></div>'+
      '<label><input type="checkbox" data-ledger-outstanding> Outstanding responses across all months</label>'+
      '<p role="status" class="gcm-review-status" data-ledger-status></p>'+
      '<div data-ledger-results class="gcm-review-quick"></div><div data-ledger-recovery></div>';
    panel.querySelector("[data-ledger-month]").value=new Date().toISOString().slice(0,7);
    panel.hidden=true;
    const controls=panel.querySelector("[data-ledger-actions]");
    controls.appendChild(reviewButton("Secure Google Sign-In",signInForReviews));
    controls.appendChild(reviewButton("Load reputation",()=>loadReviewLedger(),true));
    controls.appendChild(reviewButton("Recover previously counted review email",()=>loadLegacyReviewSources()));
    for(const selector of ["[data-ledger-client]","[data-ledger-month]","[data-ledger-outstanding]"]){
      panel.querySelector(selector).addEventListener("change",()=>{
        ledgerSequence++;panel.querySelector("[data-ledger-results]").replaceChildren();
        panel.querySelector("[data-ledger-recovery]").replaceChildren();
        panel.querySelector("[data-ledger-status]").textContent="Load reputation for the selected filters.";
      });
    }
    preview.parentNode.insertBefore(panel,preview.nextSibling);
    reviewLedger=panel;
    const action=reviewButton("Review Ledger",async()=>{
      panel.hidden=!panel.hidden;
      if(panel.hidden)return;
      const select=panel.querySelector("[data-ledger-client]");
      const previous=select.value;
      try{if(!clientDirectory.length)await loadClientDirectory();select.innerHTML=buildClientOptions(previous);}
      catch(error){panel.querySelector("[data-ledger-status]").textContent=error.message;}
    });
    document.querySelector(".morning-command-actions")?.appendChild(action);
  }
  function ledgerFilters() {
    return {clientId:Number(reviewLedger.querySelector("[data-ledger-client]").value),
      reviewMonth:reviewLedger.querySelector("[data-ledger-month]").value,
      outstandingOnly:reviewLedger.querySelector("[data-ledger-outstanding]").checked};
  }
  async function loadReviewLedger(offset=0) {
    if(!reviewLedger)return;
    const selected=ledgerFilters(),status=reviewLedger.querySelector("[data-ledger-status]");
    if(!selected.clientId||!selected.reviewMonth){status.textContent="Choose a client and reporting month.";return;}
    const target=reviewLedger.querySelector("[data-ledger-results]");
    const ticket=++ledgerSequence;
    status.textContent="Loading client review records…";
    try{
      const result=await reviewApi("list_reviews",{...selected,offset});
      if(ticket!==ledgerSequence)return;
      const summary=result.summary;
      if(!offset) {
        target.replaceChildren();
        const card=document.createElement("div");card.className="gcm-review-quick-card";
        card.innerHTML='<strong>'+escapeHtml(summary.reviewMonth)+' reputation</strong><p>'+
          escapeHtml(summary.individualCount)+' individual reviews · '+escapeHtml(summary.legacyCount)+' legacy notification counts · '+escapeHtml(summary.monthlyCount)+' combined recorded count</p>'+
          '<p>Individual average: '+(summary.averageRating==null?"—":escapeHtml(summary.averageRating.toFixed(2)))+
          ' · Verified replies: '+escapeHtml(summary.publishedCount)+' · Outstanding this month: '+escapeHtml(summary.pendingCount+summary.unverifiedCount)+
          ' · Outstanding all months: '+escapeHtml(summary.outstandingAllMonths)+'</p>'+
          '<p>'+escapeHtml(summary.notificationDatedCount)+' individual review(s) use notification month because actual review date is unknown.</p>'+
          '<p>Google Business Profile: '+(summary.profileSnapshot?escapeHtml(summary.profileSnapshot.total)+' reviews · '+escapeHtml(summary.profileSnapshot.rating)+' stars · observed '+escapeHtml(summary.profileSnapshot.observedOn):"No verified snapshot stored")+'</p>'+
          '<p class="gcm-review-route-note">Legacy counts represent emails, not independently verified individual reviews.</p>';
        target.appendChild(card);
      }
      for(const row of result.reviews){
        const card=document.createElement("div");card.className="gcm-review-quick-card";
        card.innerHTML='<strong>'+escapeHtml(row.reviewer)+' · '+escapeHtml(row.rating)+' stars</strong><p>'+
          escapeHtml(row.review_date||row.review_month+" (notification month)")+' · source #'+escapeHtml(row.source_intake_id)+'</p>'+
          '<p style="white-space:pre-wrap">'+escapeHtml(row.review_text||"(Rating only / no text)")+'</p>'+
          '<label class="gcm-review-field"><span class="gcm-review-label">Response status</span><select class="gcm-review-select">'+reviewStatusOptions+'</select></label>'+
          (row.response_verified_at?'<p>Publication verified '+escapeHtml(row.response_verified_at)+' UTC</p>':"");
        const control=card.querySelector("select");control.value=row.response_status;
        const save=reviewButton("Update response status",async()=>{
          if(control.value==="published"&&!window.confirm("Have you verified that this specific reply is published on Google?"))return;
          save.disabled=true;
          try{await reviewApi("update_review_response",{clientId:selected.clientId,reviewId:row.id,responseStatus:control.value,confirmPublished:control.value==="published"});
            await loadReviewLedger();}
          catch(error){status.textContent=error.message;save.disabled=false;}
        });
        card.appendChild(save);target.appendChild(card);
      }
      if(result.hasMore){
        const more=reviewButton("Load more reviews",()=>{more.remove();loadReviewLedger(offset+100);});
        target.appendChild(more);
      }
      status.textContent=result.reviews.length?"Review records loaded.":"No individual reviews match these filters.";
    }catch(error){if(ticket===ledgerSequence)status.textContent=error.message;}
  }
  async function loadLegacyReviewSources(){
    const selected=ledgerFilters(),status=reviewLedger.querySelector("[data-ledger-status]");
    const target=reviewLedger.querySelector("[data-ledger-recovery]");
    if(!selected.clientId||!selected.reviewMonth){status.textContent="Choose a client and month to recover a legacy source.";return;}
    target.replaceChildren();
    try{
      const result=await reviewApi("list_legacy_review_sources",selected);
      if(JSON.stringify(ledgerFilters())!==JSON.stringify(selected))return;
      if(!result.sources.length){status.textContent="No unreconciled legacy review sources in that month.";return;}
      const label=document.createElement("p");label.textContent="Select the original review notification. Nothing is changed until you confirm the individual entries.";target.appendChild(label);
      for(const source of result.sources)target.appendChild(reviewButton("#"+source.id+" · "+source.subject,async()=>{
        try{
          const data=await reviewApi("get_review_source",{clientId:selected.clientId,intakeId:source.id});
          if(JSON.stringify(ledgerFilters())!==JSON.stringify(selected))return;
          target.replaceChildren(buildReviewBatchEditor(data.source,selected.clientId,true));
        }catch(error){status.textContent=error.message;}
      }));
    }catch(error){status.textContent=error.message;}
  }

  function install() {
    if (!/\/today\.html$/i.test(location.pathname)) return;

    injectStyles();

    preview = document.getElementById("gmail-preview");
    statusCopy = document.getElementById("gmail-status-copy");
    connectButton = document.getElementById("gmail-connect-button");
    ensureReconnectButton();
    previewButton = replacePreviewButton();

    if (!preview || !statusCopy || !previewButton) {
      setTimeout(install,200);
      return;
    }

    hideReconnectButton();
    installReviewLedger();

    const title = document.getElementById("morning-command-title");
    if (title) {
      title.textContent = "Incoming signals waiting for review.";
    }

    preview.replaceChildren();
    preview.hidden = false;
    refreshQueue();
  }

  install();

  console.info(`GCM Signal Review Today loader ${FILE_VERSION} active.`);
})();
