/* =========================================================
   Global Concepts Media Operating System
   File: tests/workDueDate.test.js
   Version: 1.1.8
   Status: Production Regression Test
   Source: tests/workDueDate.test.js 1.1.1
   Purpose: Verify the durable Work due-date contract and the Work Queue
            visibility contract stay wired in production.
   Change notes — 1.1.8:
   - Verifies the cycle-scoped checklist, non-destructive evidence reset and durable authorization history.

   Change notes — 1.1.7:
   - Adds sequential Investigation Work creation guard and response-handling assertions.

   Change notes — 1.1.6:
   - Locks independent Work Item and Investigation lifecycle, including the UI confirmation.

   Change notes — 1.1.5:
   - Aligns the superseded-disposition assertion with the production array-membership implementation.

   Change notes — 1.1.4:
   - Updates the Work Item processing route version lock to 7.7.0 after adding the
     superseded / duplicate reconciliation disposition.
   - Verifies the new disposition remains no-proof and does not reuse completion fields.

   Change notes — 1.1.3:
   - Recognizes shared/work-due-date.js 1.0.1 as the intentional Safari isolation build.
   - Keeps durable D1 due-date, Work route, navigation attention, and queue-visibility
     assertions active while the Work-only browser enhancement remains disabled.

   Change notes — 1.1.2:
   - Replaces the stale exact Work page version lock with a 1.9.x release-family check.
   - Keeps this regression test focused on the durable due-date and queue visibility behavior it owns.

   Change notes — 1.1.1:
   - Updates the Work page production version lock from 1.9.17 to 1.9.18 after the external-validation monitoring UI release.
   - Preserves the complete durable due-date and queue visibility contract.

   Change notes — 1.1.0:
   - Preserves every existing Work due-date contract assertion.
   - Requires the main Open Work Items panel to show all open work for the
     current client filter instead of hiding unrelated work when an
     Investigation is selected.
   - Requires a selected Investigation to prioritize its linked Work Item
     without filtering direct requested work or other open Work Items away.
   ========================================================= */

import assert from "node:assert/strict";
import fs from "node:fs";

function read(path) {
  return fs.readFileSync(
    new URL(`../${path}`, import.meta.url),
    "utf8"
  );
}

const migration =
  read("migrations/0007_work_item_due_date.sql");

const route =
  read("routes/workItemProcessing.js");

const enhancement =
  read("shared/work-due-date.js");

const shell =
  read("shared/gcm-shell.js");

const navAttention =
  read("routes/navAttention.js");

const workPage =
  read("work.html");

assert.match(
  migration,
  /ALTER TABLE work_items ADD COLUMN due_date TEXT/i
);

assert.match(
  route,
  /Version: 7\.7\.1/
);

assert.match(
  route,
  /body\?\.dueDate \|\| body\?\.due_date/
);

assert.match(
  route,
  /expected_impact, due_date,/
);

assert.match(
  route,
  /dueDate:r\.due_date/
);

assert.match(
  route,
  /dueDate must be a valid calendar date in YYYY-MM-DD format/
);

assert.match(
  route,
  /const isSuperseded=\["superseded","duplicate","superseded_duplicate"\]\.includes\(disposition\)/
);

assert.match(
  route,
  /proofOfWorkEligible:false/
);

assert.match(
  route,
  /Superseded \/ Duplicate\. No completion claim was recorded\./
);

assert.match(
  enhancement,
  /Version: 1\.0\.1/
);

assert.match(
  enhancement,
  /Status: Temporary Isolation Candidate/
);

assert.match(
  enhancement,
  /temporarily disabled for Safari navigation isolation/
);

assert.match(
  shell,
  /shared\/work-due-date\.js\?v=1\.0\.0/
);

assert.match(
  navAttention,
  /source\(\s*"work_items",\s*\[\s*"due_at",\s*"due_date",\s*"deadline",\s*"scheduled_for",\s*"review_due_at"\s*\]/
);

assert.match(
  workPage,
  /Version: 1\.9\.\d+/
);

assert.match(
  workPage,
  /const visibleWorkItems=workItems\.filter\(item=>/
);

assert.match(
  workPage,
  /const linkedToSelectedInvestigation=item=>/
);

assert.doesNotMatch(
  workPage,
  /const linkedWorkItems=selectedInvestigation\s*\?/
);

assert.match(
  workPage,
  /No open Work Items match this view\./
);

console.log(
  "PASS Work durable due-date and queue visibility contracts"
);

// Independent Investigation lifecycle: no Work disposition may mutate parent status.
assert.doesNotMatch(route, /UPDATE\s+investigations\b/i);
assert.match(route, /UPDATE work_items SET description=\?,status=\x27completed\x27/);
assert.match(route, /INSERT INTO evidence/);
assert.match(route, /alreadyCompleted:true/);
assert.doesNotMatch(workPage, /and close its linked Investigation\?|completed and its linked Investigation closed\./);
assert.match(workPage, /Review its linked Investigation separately\./);
console.log("PASS Work completion preserves independent Investigation status");

// A completed action is retained as history. Only duplicate titles or active work block a new action.
const investigationRoute = fs.readFileSync(new URL("../routes/investigationProcessing.js", import.meta.url), "utf8");
assert.match(investigationRoute, /AND NOT EXISTS \(\s*SELECT 1 FROM work_items/);
assert.match(investigationRoute, /lower\(trim\(title\)\) = lower\(trim\(\?\)\)/);
assert.match(investigationRoute, /AND changes\(\) = 1/);
assert.match(investigationRoute, /updated: false,\s*outcome: "specific_work_required", workItemCreated: false/);
assert.match(workPage, /response\?\.workItemCreated!==true/);
console.log("PASS distinct sequential Work Items preserve duplicate protection");

// Multi-cycle history and explicit Investigation closure.
assert.match(workPage, /function currentEvidenceCycle\(item\)/);
assert.match(workPage, /function evidenceHistoryKey\(item\)\{return evidenceHistoryBaseKey\(item\)\+evidenceCycleSuffix\(item\);\}/);
assert.doesNotMatch(workPage, /localStorage\.removeItem\(evidenceHistoryKey\(item\)\)/);
assert.match(workPage, /archivedEvidenceHistory\(item\)/);
assert.match(workPage, /Prior Work — D1 History/);
assert.match(workPage, /Operator-reviewed next action:/);
assert.match(investigationRoute, /progressStatus:"specific_work_authorized"/);
assert.match(investigationRoute, /Investigation closure requires no active linked Work Items/);
console.log("PASS multi-cycle history and explicit Investigation closure contracts");
