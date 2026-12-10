# TOBY Music — Project Knowledge

> Central operational knowledge for the student platform repository `tobywpictuers3/tobymusic`.
> Do not place API keys, tokens, passwords, cookies, or secret environment values in this file.

## Sources of truth

- Student platform source code: this GitHub repository, branch `main` after reviewed merges.
- Production student data: latest versioned JSON persisted through the existing Dropbox Worker flow.
- The browser keeps application state in memory; existing storage export/import dynamically persists `musicSystem_*` buckets.
- Lovable is a development interface, not the authoritative copy after GitHub connection.

## Production deployment

- The live student domain is `students.tobymusic.club` and the Cloudflare Worker/assets deployment name is `tobymusic-students-site`.
- The production deploy job lives in `tobywpictuers3/tobymusic-club-repo` on `main1`, in `.github/workflows/deploy.yml`, and checks out this repository's default `main` before building.
- `students.tobymusic.club` already has an externally managed DNS record. Do not delete, replace, or recreate that DNS record automatically.
- The Worker is attached over the existing DNS with a Cloudflare Worker Route: `students.tobymusic.club/*` in zone `tobymusic.club`. Do not use `custom_domain: true` for this hostname unless the DNS architecture is intentionally migrated first; that mode attempts to create/manage DNS and previously failed with Cloudflare code `100117`.
- A students deployment is successful only when the live-domain verification confirms that the HTML served by `students.tobymusic.club` references the exact main Vite asset produced by the current build and that asset is fetchable. A successful Worker upload alone is not sufficient proof of production deployment.
- The routing change was live-verified on 2026-08-11: the Worker Route deployed successfully and `students.tobymusic.club` served `/assets/index-EFa00CsQ.js`, the exact asset built from student-platform `main` at validation commit `afb853b1244532da55e6ac15f43df9dcc5ba4f55`.

## Data safety

- Do not delete historical lessons/payments during migrations.
- Prefer additive, backward-compatible records and idempotent operations.
- Any year rollover must be safe to run repeatedly and must not create duplicate archives or duplicate transfers.
- Existing versioned Dropbox backup/history remains the recovery path.

## Developer sandbox and fake clock

- `/dev-admin` is an isolated developer environment. It activates `devMode`, which uses the in-memory `devData` store and does not sync changes to the Worker/Dropbox.
- A real downloaded JSON may be loaded into the developer environment for rehearsal without writing it back to production.
- `src/lib/devFakeClock.ts` provides a developer-only fake clock. It is installed only while `/dev-admin` is mounted and restores the native browser clock when leaving that route.
- In fake-clock mode, zero-argument `new Date()` and `Date.now()` use the selected simulated day; explicit date parsing keeps native behaviour.
- The fake date is stored only in `sessionStorage` and must never become a production configuration or be persisted into Dropbox data.
- Changing the fake date remounts the admin dashboard but deliberately keeps the isolated `devData` in memory, so a loaded JSON can be tested across 30.8, 31.8, 1.9 and 2.9 without re-importing it.
- The primary rollover rehearsal is: load JSON -> 30.8 no rollover -> 31.8 annual report available -> 1.9 rollover -> run 1.9 again and verify idempotency -> 2.9 verify stable post-rollover state.

## Critical persistence guards (August 2026)

### Explicit local JSON restore

- Importing a backup is a replacement transaction for application data, not an overlay on top of the currently loaded buckets.
- Authentication/session state is outside the application-data replacement and must not be copied from or removed by a backup import.
- In `/dev-admin`, a local JSON import is written directly into isolated `devData`. It must never call the Worker/Dropbox and must never reload the browser page, because a reload would destroy the in-memory rehearsal data. A PII-free browser event remounts the admin dashboard so all tabs re-read the imported dev data.
- In normal admin mode, loading a local JSON enters a staged local-draft session. Before replacing memory, the app pauses future automatic Dropbox uploads/full download+merge syncs and waits for any already-running sync to finish.
- Loading the JSON itself never writes it to Dropbox. The imported data may be inspected and edited across admin tabs while the global sync remains paused.
- While a staged JSON is active, the global save button changes to `שמור JSON ל-Dropbox`; ordinary automatic save/sync calls remain local-only, and manual Dropbox download is disabled so the staged data cannot be silently replaced.
- Pressing the global save button uploads the current complete snapshot, reads the latest Worker/Dropbox snapshot back, and verifies equality. If data changed while the save was running, the app repeats with the newest snapshot before resuming normal sync.
- Automatic Dropbox sync resumes only after read-back verification succeeds. If upload or verification fails, the staged data remains in memory, sync remains paused, and the UI must show a warning rather than claim durable success.
- Leaving/reloading a page with an unsaved staged JSON triggers a browser warning. Reloading discards the in-memory draft and normal startup then returns to Dropbox as the production source of truth.
- Older JSON backups remain supported; missing optional buckets receive safe empty defaults rather than causing the restore to fail.

### Financial durability

- Ordinary money-related work must remain fast in the UI; do not add confirmation dialogs or blocking waits to every payment action.
- `src/lib/financialDurability.ts` captures the loaded financial baseline and detects changes to recurring payments, one-time payments, per-lesson payments/ledger, performance financial data, school-year financial records, prior-year balance settlement records, and student billing fields.
- The existing fast save path runs normally. After a detected financial mutation, the app verifies the financial projection against the canonical latest Worker/Dropbox snapshot in the background.
- Historical Dropbox fallback versions are recovery/read-only data and must never satisfy financial verification.
- During the sync cutover, the financial durability layer is verifier-only. If canonical verification fails, it keeps the verification pending and shows a warning; it must not perform a second full-snapshot repair upload that bypasses the canonical sync path.
- When offline, financial verification remains pending and retries after connectivity returns. The UI must not silently claim verified cloud durability when verification has not succeeded.
- A staged local JSON session takes precedence over financial background verification: no financial verifier may write to Dropbox while local JSON sync is intentionally paused.
- Tithe/maaser uses the stronger append-only event mechanism below in addition to general financial protection.

### Sync cutover safety — September 2026

- `beforeunload` may warn about pending cloud changes, but it must not issue a `sendBeacon` or any other best-effort full-snapshot upload. Local durable state is retained and the normal authenticated sync/retry path resumes later.
- `workerApi.downloadLatest()` explicitly distinguishes canonical latest from a historical fallback. A historical fallback may be displayed for recovery, but it is read-only and must never become the base for an automatic merge-and-upload.
- Background full merge sync must stop rather than upload when the remote read is a historical fallback.
- Tombstones are not garbage-collected by a fixed client-side age such as 30 days. Client wall-clock age is not proof that all long-offline clients have observed a deletion. Tombstones remain until a server/revision/generation-aware GC protocol is implemented.
- The generic manager credential must not be removed from legacy request formats until the live Dropbox Worker authentication behavior is verified. Once header-only support is live-verified for a path, prefer the header and remove the credential from the URL/query string for that path.
- The feature-branch build runs `scripts/patch-sync-cutover-legacy-writers.mjs` in predev/prebuild and fails closed if the legacy unload writer, tombstone TTL, historical-fallback write path, or financial full-snapshot bypass survives.

### Tithe / maaser durability

- `musicSystem_tithePaid` remains the backward-compatible baseline used by historical JSON backups.
- New tithe changes also append an immutable event to `musicSystem_titheHistory`. Each event contains only `id`, `monthKey`, `paid`, and `updatedAt`; it contains no student PII.
- Current tithe state is derived by starting from legacy `tithePaid` and applying `titheHistory` in deterministic timestamp/id order. Therefore a backup with no history still behaves exactly as before.
- `titheHistory` is merged as an append-only union by event id. The merge guard is installed before the first Worker load so an older whole-map snapshot cannot erase a newer tithe event.
- In `/dev-admin`, tithe changes are local to `devData` only.
- In normal mode, a tithe change is not considered durably saved merely because it was queued. The application performs an immediate cloud write and reads the latest Worker/Dropbox snapshot back; the UI may say the change is verified only when the newly created history event is present in that read-back.
- Critical tithe writes are serialized. Before creating a new history event, the app waits for an already-running sync to become idle and temporarily quiesces new full download+merge syncs until the exact event has been read back from Dropbox. This prevents a full sync that captured an older snapshot from applying it after a newly verified tithe write.
- If the cloud write or verification fails, the UI must show an explicit warning and must not claim the tithe state is safely persisted.

## School-year model (introduced August 2026)

### Year boundaries

- A school year runs from September 1 through August 31.
- `schoolYear=2026` means `2025-09-01..2026-08-31`.
- `schoolYear=2027` means `2026-09-01..2027-08-31`.
- The first automated rollover is the close of school year 2026 on/after `2026-09-01`.

### Standard annual contract

- Standard annual students have a 38-lesson full-year contract.
- Per-lesson students (`paymentType='per_lesson'`) are excluded from the 38-lesson rollover logic.
- **Attendance policy confirmed 2026-10-09:** A lesson marked `status='completed'` counts as a delivered/numbered/billable lesson even if the note says `תלמידה נעדרה`. Do not subtract such lessons or recalculate refunds based only on an absence note; cancelled lessons remain excluded.
- Closed-year refunds for inactive/former students remain payable and must appear prominently in the year-end closing and annual reports, regardless of current active status. Highlight *unsettled* positive balances before long scrollable tables; do not change financial snapshots to fix visibility.

### Critical rule: numbering is not billing

`startingLessonNumber` is a numbering/comparison baseline. Billing depends on the reason for that baseline.

- `regular`: starts at #1 and is billed for 38 lessons.
- `midyear_join`: a student who actually joins late is billed only for the remaining numbered lessons through #38. Example: starts at #3 => 36 billable lessons; base target = full annual amount × 36/38.
- `carryover_credit`: a student who starts at #3 because two extra lessons were carried from the previous year is still billed for 38 new-year lessons. The #3 start is numbering only.

This distinction is stored in the per-student `schoolYearRecords` bucket and must never be inferred from the number alone once an explicit year record exists.

### Annual price

The manager enters the full 38-lesson annual price. Mid-year proration is calculated automatically from the start reason and starting lesson number. A prior-year financial credit/debt is recorded separately at close and does not affect the new-year amount until the manager explicitly confirms its settlement method. It does not change the 38-lesson entitlement for a regular/carryover year.

### Bank time

Historical bank time is backward-compatible with lesson notes in the form `בנק זמן: +/-N דקות`.

- 5 minutes = 1/6 lesson.
- 30 minutes = 1 full lesson.
- Year-end calculations use integer sixths / 5-minute units to avoid floating-point drift.
- Historical notes are not deleted.

### Year-end report

From August 31, annual students have a live report containing:

- completed lessons in that school year;
- bank time and effective lesson sixths;
- expected lessons;
- original/base annual target;
- year-end reduction for undelivered lessons;
- final target;
- Sep–Aug payment details and total paid;
- closing financial debt/credit;
- excess lessons/bank time to carry forward.

If fewer lessons were delivered, the contractual lesson value is `baseTarget / expectedLessons`; the shortage value reduces that same year's final payment target. The resulting `paid + openingBalance - finalTarget` becomes the financial credit/debt.

### September 1 rollover

`ensureSchoolYearRollover()` is date-gated and idempotent. No new Cron is required; the admin application invokes it during normal admin loading.

On rollover it:

1. freezes the prior-year snapshot in `schoolYearRecords` as `closed`;
2. preserves all historical lessons and payments;
3. creates the new open annual record for active annual students;
4. carries excess whole lessons and residual bank minutes into new-year numbering;
5. records the signed financial closing balance for settlement, but does not leave a non-zero monetary opening balance active until the manager explicitly chooses how to settle it;
6. updates legacy student payment/numbering fields so existing screens remain compatible;
7. persists the changes through the existing sync flow.

Inactive students receive the archive but no new annual card.

`FinancialYearGate` wraps the normal admin route. The application has already completed `hybridSync.loadDataOnInit()` before this gate runs. The gate completes the date-gated rollover, materializes `musicSystem_priorYearBalances`, converts non-zero automatic settlement decisions into a pending state, neutralizes any transient automatic monetary opening balance in the new annual card, syncs, and verifies canonical Dropbox latest before editable admin screens are unlocked. The historical approved 2026 migration is not a dependency of every admin startup.

Per-lesson prior-year price, completed-lesson count, due total, paid total, verified opening balance and signed close remain frozen before the editable admin UI is unlocked. This prevents a new-year price edit after September 1 from rewriting the finished year's close. The Payments shell keeps an idempotent fallback.

### Lesson numbering

`src/lib/lessonNumbering.ts` is the central school-year-aware numbering source. Numbering counts completed lessons only within the lesson's Sep–Aug school year and uses the corresponding year record's starting number. A marked prior-year debt-makeup lesson is excluded from current-year numbering.

## Payments UI

The payment data model already contains all 12 academic months, September through August. The annual payments viewport must allow horizontal access to August rather than clipping it.

### Prior-year debt / credit settlement — September 2026

- `musicSystem_priorYearBalances` is the operational settlement bucket for balances brought from the immediately preceding school year.
- Sign convention is from the student's perspective: positive means money/value owed to the student; negative means debt owed by the student.
- The settlement table is shown prominently at the top of the Payments screen for both annual and per-lesson students. It shows the payment track, signed balance, frozen source details, current settlement status and the available manager actions. Positive/credit cells are green; negative/debt cells are red.
- A non-zero calculated balance starts as **pending**. The system must never decide automatically that a monetary debt/credit is carried to lessons. Existing pre-policy automatic `lessons + settled` rows without a manager confirmation marker are normalized back to pending before the admin UI opens.
- Zero balances are considered balanced and require no action. Rows that cannot be calculated reliably remain `requiresVerification=true`; they cannot be settled until the manager explicitly verifies/edits the amount.
- Each new school year gets a clean Sep–Aug payment view. Historical recurring and per-lesson payment rows remain preserved, but active calculations and filters are scoped to the selected school year and do not mix old rows into the new year.
- Explicit **transfer to next year** sets `settlementMethod='lessons'`, records a manager confirmation marker, and only then applies the verified signed balance to the next-year annual card or per-lesson ledger as an opening value. It does not copy prior-year payment rows into the new year.
- Explicit **cash settlement** requires an execution date. Student debt creates positive teacher income; student credit/refund creates a negative `oneTimePayments` cash flow. The deterministic cash row uses the actual execution date for both `paidDate` and month attribution, so monthly, daily and yearly reports count the action on the date it actually happened even though it settles an older school year.
- The cash action label follows the sign: debt is marked `שולם`; credit is marked `הוחזר`. Reopening a settlement removes the deterministic cash row or removes the monetary carry-forward and returns the row to pending.
- Editing the signed closing amount manually clears any prior settlement decision and returns the row to pending. The row becomes `source='manual'` and `requiresVerification=false` only because the manager supplied the amount explicitly.
- Every explicit prior-year settlement action performs a normal sync and then reads **canonical Dropbox latest** back. The UI may display `נשמר ואומת` only when the settlement row, deterministic cash row (when applicable), and annual opening balance effect all match the intended action. Historical fallback data never satisfies this verification.
- The deterministic cash row id is scoped by target school year and student, so repeated edits update the same settlement instead of creating duplicates.
- The Dropbox Worker has a server-side merge guard for `musicSystem_priorYearBalances` inside the serialized `PlatformWriteGate`, so a later whole-snapshot upload cannot silently erase a newer settlement row. Client read-back verification remains required for manager actions.
- Per-lesson closing is snapshotted from completed lessons, the lesson price in force at close, year-scoped payments and any verified opening balance. The snapshot stores source lesson price, completed-lesson count, opening balance, due, paid totals, provenance and cutoff so later price changes cannot rewrite the historical close.
- Special 2026 rule: `/Apps/lovale db/backups/2026/08/30.json` is the approved historical source for per-lesson pricing and activity for school year 2026 (`2025-09-01..2026-08-31`). The migration must never reconstruct 2026 from a current/2027 lesson price and must not use or reconsider `31.json`.
- The approved 2026 migration computes `sourceTotalDue = completed lessons in 2026 × sourceLessonPrice`, filters per-lesson payments to the exact 2026 date range (using `paymentDate` when present), includes an opening balance only when that opening is independently verified, and computes `signedBalance = opening + paid - due`.
- Reliable 2026 rows are written with `requiresVerification=false` and provenance `approved_2026_snapshot`. Only a specific record whose inputs cannot be verified may remain `requiresVerification=true`; the system must not turn all 2026 per-lesson rows into legacy/manual rows.
- The approved 2026 snapshot is calculation input only. Before any production mutation, the migration reads canonical Dropbox latest and creates an identical versioned backup. It then modifies only the operational prior-year-balance bucket on top of current live data, syncs through the canonical path, and reads canonical latest back to verify the migrated values. Current 2027 data must never be replaced by the historical `30.json` snapshot.
- The 2026 migration is idempotent and must not overwrite a manually verified close, an already-settled cash close, or a row already proven to come from the approved snapshot.
- The approved 2026 per-lesson migration was completed in production on 2026-09-09 for 11 records; all 11 were verified and none required verification. Those migration-created default `lessons` states are historical automatic defaults, not manager decisions, and are normalized to pending by the new settlement gate unless an explicit manager confirmation exists.
- From school year 2027 onward, normal admin rollover freezes the same per-lesson source fields with `live_rollover` provenance before the admin can edit the new year's price/terms.
- If a prior per-lesson opening balance is itself unresolved, the next closing remains unresolved rather than compounding an invented value.
- Payment-method changes and payment-method filters are scoped to the selected school year; they must never rewrite or infer from arbitrary historical payment rows.
- Payment business dates generated by the payment screen use `Asia/Jerusalem`, not UTC day boundaries.
- Signed negative `תשלומים אחרים` must stay visible in annual, monthly and daily summaries rather than disappearing behind positive-only rendering.
- `priorYearBalances` is part of the financial-durability projection and must be verified against canonical Dropbox latest like other financial state.

## Student lessons, discounts and practice reports (2026-10-08)

- Each student card now has a labelled lesson-report action. It shows completed lessons by academic year (Sep 1–Aug 31), including older years, for annual and per-lesson students. Source records and closed school-year snapshots remain unchanged.
- In the individual student editor, the annual discount is entered as a manual fixed NIS amount (`annualDiscountAmount`) and reduces the standard full-year price unless the manager explicitly sets a manual annual price. Historical percent-only student records are converted for editing using the configured annual base, without rewriting closed-year snapshots. Cohort-discount settings remain a separate existing mechanism.
- Practice registration previously triggered cloud sync twice: internally in `addPracticeSession` and again in the student component. The duplicate sync trigger was removed, and the practice form checks the new session exists locally before reporting a local registration. The UI no longer calls the queued upload a confirmed cloud save; confirmation is represented only by the canonical-sync status. Practice dates now use Asia/Jerusalem rather than UTC.
- Cloud durability of practice writes is controlled by the canonical dirty-bucket read-back checks in `scripts/patch-sync-runtime-efficiency.mjs`. Real production student-account add/edit/delete/reload/multidevice tests remain required before claiming end-to-end certainty.

## Annual tenure discounts in NIS (2026-10-14)

- Tuition cohort discounts are **fixed NIS amounts**, not percentages. The discount is computed by the current Sep–Aug school year relative to the student's original start date. Per-lesson students are excluded.
- Configurable defaults: `priorYearDiscount=200` NIS (joined the preceding year), `additionalYearDiscount=100` NIS per earlier joining year, `maxTenureDiscount=500` NIS. Joined this year or later: zero. The effective discount is capped by the full annual rate.
- In school year 2027: joined in school year 2027 → 0; 2026 → 200; 2025 → 300; 2024 → 400; 2023 or earlier → 500 NIS.
- Existing legacy `cohortDiscounts` values were **percentages** and must never be reinterpreted as shekel amounts. Stored student annual prices, individual fixed discounts, current annual terms and closed-year financial snapshots are preserved. A manager must explicitly click “Apply calculated price” for an existing student.


## TOBY PLAY music training (feature branch, 2026-10-18)
- First TOBY PLAY slice was merged from `feature/toby-play-music-training-20261018` at student-repo commit `cbf07c2051d7e70994f2270d5280ffd9b04eae97` and deployed on 2026-10-18 via website-repo Actions run `39137512409`. The `deploy-students` job successfully verified the exact built asset on `students.tobymusic.club`; the unchanged public website deploy job was skipped.
- Admin assigns `Student.musicPlaySettings` via the new "רמות אימון" control inside each student card; it uses the existing `updateStudent` storage/Dropbox synchronization mechanism. The highest opened level unlocks all lower levels; all higher levels are disabled for the student. An unconfigured student defaults to level 1.
- The 6 initial tiers are: basic treble, continuous treble, extended treble, bass, grand staff, and grand staff with multiple noteheads. Each exercise is constrained by the student's treble/bass natural-note range, approved rhythmic durations and steps/mixed motion. Four 4/4 bars are generated as exact beat sums.
- Student dashboard adds `TOBY PLAY` with a horizontal notation strip: current event highlighted, subsequent events visible, progress moves after the event's beat duration, and metronome offers four count-in beats. Touch, computer keys and supported Web MIDI are prototype inputs; microphone pitch recognition is **not implemented**.
- Individual event evaluation compares expected and played pitches and onsets. Recent attempts (max 30) are stored additively in the student's data object; this is a preliminary client-side write, **not a verified multi-device append-only receipt protocol**. Don't claim cloud durability until actual production sync read-back is verified.
- Current notation is a simple SVG prototype (individual eighth flags; no beaming, rests, accidentals or imported scores). Full engraving, polyphonic timing calibration and double-staff refinements still need quality checks and real-instrument tests.
- Initial GitHub checks (`npm run test:music`, `npx tsc --noEmit`, `npm run build`) passed before release. The teacher studio is now available for interactive product review, but real-instrument/browser tests, multi-device Dropbox read-back checks for recorded attempts, and professional engraving/notation checks are **still pending**. Do not describe these unverified capabilities as production-complete.

- Music rules regression tests are available via `npm run test:music` and run in the PR validation workflow before the production build.

- Admin dashboard has an isolated TOBY PLAY sandbox with 3 presets, pitch/rhythm/BPM/chord controls. It uses a synthetic student and `preview` mode, which MUST never write to student records or Dropbox. Teacher can try it before assigning levels to real students.

- Student TOBY PLAY tab is only visible after the manager explicitly configures `musicPlaySettings`; other students are not exposed to the beta. Admin preview deep link: `/admin#music-play`, or the equivalent normal authenticated admin route. Rhythm mode evaluates onset taps (screen, Space, or MIDI) and deliberately does not score note duration yet.

- The teacher studio includes local-only feedback notes and a clipboard report (configuration + feedback, no PII) for iterative improvements. No database writes are made by this panel.

- Generated exercises offer reference playback via a cancellable Web Audio context that plays event pitches and durations separately from scoring.

## TOBY PLAY — melodic ear memory (feature branch, 2026-10-18)
- The next playable exercise is **מנגינה סודית**: five short ear-memory rounds per session. Students listen to a generated natural-note melody and reproduce its pitch sequence from two to four on-screen choices or keyboard digits 1–4. The game shows progression, correct-note rate, and perfect-round stars; teacher preview remains write-free.
- Generation is constrained by the student's currently unlocked tier and configured treble/bass ranges. The generator refuses a clef with fewer than two approved notes, and does not expand the teacher-approved pitch limits merely to make the game playable. Levels 4–6 may use the bass clef; at levels 5–6 the game chooses one eligible clef per round (not polyphonic hearing).
- Audio is synthesized in the browser, with replay enabled and no raw audio uploaded. This is an **ear-memory prototype**, not a calibrated pitch-transcription assessment. Its result has `mode='ear'`; timing is explicitly not measured (`timing=0`).
- Five-round completion appends one attempt using the existing student update path (max 30 attempts); cross-device persistence remains **unverified**, and the UI must not claim verified cloud storage. No score history is written in teacher preview mode.
- The feature is limited to an extra game, not a replacement of the existing continuous note-reading/rhythm games. Microphone input, complete notation, real-instrument audio checks, and Dropbox read-back QA remain open.

## TOBY PLAY — 2026-10-18 teacher feedback corrections (feature)
- Teacher-reported note highlight obscured staff: highlight background is behind staff lines; active rectangle becomes transparent outline.
- TOBY PLAY separates **שליפת תווים** (two full beats per event, accept correct pitches anywhere in its window) from **נגינה מדויקת במקצב** (pitches and onsets BOTH must match). The existing independent rhythm tapping and ear-memory modes remain.
- Strict play requires an eight-click human-response calibration in the selected input mode, at least five distinct matched taps; measured mean response offset is corrected and a one-sample-standard-deviation timing tolerance is applied with a minimum 50ms device-jitter floor. Calibration with >180ms SD is rejected. Treat it as in-browser human/device calibration, NOT externally validated clinical response norms or accredited musical assessment.
- Names on buttons/reports use Israeli octave terminology: `C4=דו ראשון`, `A4=לה ראשון=440Hz`, `C5=דו שני`, `C3=דו קטן`, `C2=דו גדול`; MIDI values remain unmodified.
- PC note-key instructions explicitly ask to switch keyboard layout to English (EN).
- Continuous React notation state updates are rate-limited (~8 fps while audio timing is on the Web Audio clock), and the teacher sandbox no longer forces remount through `key={revision}`. No global app reload or sync behavior is changed. Browser-level reload, actual tablet input jitter, and student score persistence still require production/manual verification.

## TOBY PLAY performance stability follow-up (2026-10-18)
- Teacher's earlier fixes (note highlight behind staff, two beats for recall, calibrated exact-onset performance, English keyboard instruction, and Israeli octave names anchored to A4=440Hz) are already in production source and were preserved.
- Progress animation no longer triggers periodic React score renders. Playback timing and judgement remain on the Web Audio clock; only cursor/event changes update React, with an SVG ref for in-note progress. Count-in updates only when the visible integer changes.
- The active-note marker is now a small triangle away from the staff, not a frame crossing stave lines; the pale background is painted *behind* five staff lines and notes.
- Browsers receive a beforeunload warning during active playing/calibration, and when the ear game is listening/answering. This cannot force a browser to block reload, but prevents many accidental interruptions.
- Code/CI checks must be green; user-device audio, tablet performance, and unrelated extension/browser-triggered reloads remain to be tested with the teacher.


## Audited correction after deletion of duplicated lessons (2026-10-18)

- A manually deleted completed lesson changes source records, not a previously frozen annual close automatically. Reconciliation must not overwrite payments, financial receipts, settlement decisions, or student profile fields.
- \`scripts/reconcile-closed-lessons.mjs\` audits the input JSON and can generate a separate proposal. Export requires an explicit \`--student-id\` for every targeted student and is blocked while any duplicate completed student+date+start/end slot remains.
- Proposed changes are limited to closed annual year calculation fields and rollover opening lesson/bank values only where they still exactly match the previous auto-generated carryover. Customized opening terms are preserved.
- Any difference between the recalculated financial close and \`priorYearBalances\` is reported for manager review, without changing a settled amount or issuing cash/refund changes. Never infer the 2026 annual tuition rate from the 2027 student card.
- It is not invoked at startup and performs no Dropbox writes. Validate with \`node --test scripts/reconcile-closed-lessons.test.mjs\`. An operator must compare against canonical current Dropbox data, reconcile cash receipts, and verify a safe import through the existing staged JSON workflow.

## TOBY PLAY — per-student recall progression (2026-10-18, feature draft)
- Recall levels are an **append-only per-student sequence**, stored in `Student.musicPlaySettings.recallLevels`. The first teacher-approved profile is that student's level 1; saving a changed teaching profile explicitly adds level 2, 3, etc., preserving earlier assignments and attempts. The old fixed six-tier settings are kept only for compatibility with other legacy performance/rhythm games.
- Teacher controls independent exact natural-note allowlists for treble and bass, created either from an inclusive note range or by explicit note selection; allowed diatonic motion (unison, second through octave, or free); number/location of staff(s); simultaneous notes per event (1–4) and placement (treble, bass, split, randomized); and minimum number of notation events. Generator refuses impossible ranges/intervals/chords instead of silently widening teacher-approved note sets.
- Recall notation uses hollow noteheads without stems on correct clefs. Recall supports two answer styles: **play the pitch** (on-screen note keys, computer keyboard, Web MIDI, optional monophonic microphone detection), and **speak the note name** (screen labels or browser Web Speech Recognition when available). Speech services may process audio externally; never imply browser speech is offline or that speech recognition is always supported. Monophonic microphone pitch detection is an experimental browser-local input, explicitly disabled for multiple simultaneous pitches.
- Student chooses extra events beyond teacher's minimum (0–48), BPM 40–180, and either a two-beat metronome window for each event or an elapsed-time-only, response-advanced exercise. Student preferences live in `musicPlaySettings.recallPreferences`; teacher preview never writes them.
- Virtual piano highlights approved notes only when the allowed range is sufficiently small and within one clef; for large ranges or two staves the highlight is intentionally suppressed rather than misleading.
- Personal level scores record level sequence and stable profile id; results are local updates on the existing sync path, **not verified multi-device receipts**. Microphone and Hebrew speech require real-device manual QA. Preexisting school/finance data, other game scores and Dropbox sync are not migrated or rewritten.

## TOBY PLAY recall input and staff feedback (2026-10-18)
- A recall note entered up to **0.25 beat before** its target window may be accepted; routing prefers an unfinished current note when appropriate and otherwise assigns to the next note if its pitch matches. A note entered earlier than the configured pickup is not treated as a correctly timed next note. This is deliberately a forgiving recall rule; strict timed-playing still uses individual reaction calibration and must not borrow the recall tolerance.
- SVG staff lines are painted again **above hollow noteheads**, preserving a visible continuous line through line-based pitches such as G. Active state does not mask stave lines, even with multiple staves.
- Verify on a real touchscreen, computer keyboard and microphone before claiming device-level completion; these code changes are not clinical reaction-time calibration.

## TOBY PLAY — accessible computer key map for recall (2026-10-19)
- Personal recall shows a pitch-to-computer-key legend **directly below the on-screen answer pads**, between the score staff and the optional piano illustration. It stays visible in both note-playing and spoken-note-name answer modes, including before starting and while exercising.
- Key letters A/S/D/F/G/H/J/K/L (with English keyboard layout) map in displayed allowed-note order for pitch-playing; keys 1–9 map the same order for note-name mode. Each keycap displays the precise Hebrew pitch and octave. On-screen pads mirror the same labels.
- Only the first nine notes have computer-key shortcuts; any additional allowed pitches are explicitly labelled as screen/MIDI-only, with no misleading keyboard mapping. Changes are presentation/keyboard routing only; no changes to student records, score persistence, Dropbox or timing/scoring rules.
- Real browser/tablet keyboard and screen-height validation remain pending until end-to-end device review.

## TOBY PLAY — pitch-aligned recall buttons and computer keyboard (2026-10-19)
- Per teacher UX request, removed the organ/piano illustration from personalized recall. On-screen touch answer pads appear in an ascending pitch staircase: lower notes are physically lower on the screen, with higher notes rising from left to right. The strip scrolls horizontally when needed, keeping touch targets reachable.
- Before an exercise starts (or after it ends/stops) and only if the allowed pitch set has 1–9 notes, the area directly beneath touch pads displays illuminated *computer* keycaps and pitch/octave labels. This guidance is hidden **while running** to prioritize reading notation.
- Playing mode maps physical A S D F G H J K L positions identically in English and Hebrew (ש ד ג כ ע י ח ל ך), including fallback from key labels. Name-reading mode retains physical number keys 1–9. Keyboard shortcuts are enabled only for 1–9 allowed notes; when there are **more than nine** approved pitches, no computer-key shortcut or keyboard diagram is available at all. Screen touch, MIDI and microphone/speech where supported remain available.
- No changes to student assignments, game timing/evaluation, attempts, Dropbox sync or public website. CI and live student-only deployment must be verified; real-device layout, hardware keyboards and audio QA are still pending.

## TOBY PLAY — separate name-recall and performance-recall input surfaces (2026-10-19)
- The student's personal recall module now presents two explicitly selectable answer modes (persisted in the existing optional `recallPreferences.answer`, no schema migration): **שליפה בהקראה** (speak a note name into browser Hebrew Web Speech microphone, or press the note-name button; physical computer number keys 1–9 are available only when there are at most nine approved notes) and **שליפה בנגינה** (monophonic local mic pitch estimate, Web MIDI keyboard, *interactive screen piano* or *interactive flute fingering*). These are distinct input surfaces and do not alter scoring: both resolve to the teacher-allowed MIDI note identity. The strict timed-performance game remains separate.
- In play mode the screen piano is newly interactive (replaces previous decorative organ), supports horizontal scrolling and physically positioned white/black keys, and enables only teacher-approved notes. Above 9 approved notes there is still no computer-key shortcut (legacy policy), but the clickable on-screen instrument, MIDI, and supported microphone remain usable. The physical EN/HE keycap cheat sheet remains hidden during an active exercise; this is distinct from the interactive on-screen piano which remains available while answering.
- Screen concert flute offers a simplified Boehm closed-G# flute fingering interface for **natural notes C4–C6 only**, with left/right finger pads, thumb, Eb pinky, low-C foot key, and an explicit register selector (a flute fingering by itself cannot identify its sounding octave). Students press/release keys and submit fingering; unmatched, unsupported or out-of-assignment notes are rejected rather than mapped to invented pitches. No audio/synthetic blowing from the graphical flute. This is an educational first version, not an exhaustive manufacturer-validated fingering chart; verify higher registers/alternates before widening. Reference: Yamaha flute fingering guide and Tunable flute chart (standard concert flute).
- Browser speech recognition must remain separate from microphone pitch detection. Speech uses he-IL and restarts in supported browsers if the recognition service ends mid-exercise, with a stop/error guard. Monophonic pitch detection ignores held notes until a fresh onset/pitch change to prevent repeatedly grading the same sustained sound. Speech recognition may require a browser service sending audio externally; this is disclosed to users.
- Teacher preview mode must never write student data, and the existing score/store/Dropbox semantics are unchanged (cloud durability still unverified). Real microphone/speech/MIDI testing on the user's hardware and mobile browsers is **required** before claiming device-level completion.


## Sight-reading exercise generator — feature branch (2026-10-20)

- Branch: `feature/sight-reading-local-engraving-20261020`; **not production-ready; do not deploy or merge until engraving and CI are verified.**
- Teacher's MXL `מקצבים מכל הסוגים על 2 פעמות.mxl` yielded 74 approved two-quarter-beat templates. Canonical typed compact representation in `src/lib/sightReadingPatterns.ts`; all templates must sum to 8 sixteenth-note units.
- `buildRhythmBar` constructs 2/4, 3/4, 4/4 and 5/4 from *only* approved patterns. For odd beats, a half template is permitted only at an existing exactly-one-quarter boundary; no note or rest may be split.
- `src/components/admin/SightReadingWorkspace.tsx` is a first-stage teacher-only tab integrated in `AdminDashboard.tsx`. It creates 16 rows with configurable bar count, key signature, clef, pitch classes and range, and MusicXML download.
- **Unfinished**: exact graphic rhythm selector reproducing source beaming, per-pitch temporary accidentals, local Verovio/Bravura bundling, professional live score preview, PDF, exercises archive/search, assignment/email sending, and visual verification. Do not claim these are implemented.
- Next integration should bundle the Verovio WASM via Vite and a lockfile-pinned package, run local and filtered-browser checks, ensure notation rendering on every staff including system clef/time/key, and preserve the source MXL beaming metadata (the currently stored canonical patterns retain durations and rests only).
- Student assignments should reuse the existing master/assignment mechanism and canonical Dropbox JSON merge path, never use unverified parallel persistence.

## Inline sight-reading preview (2026-10-20)

- Teacher admin `קריאה מהדף` now includes a self-contained SVG renderer (`src/components/admin/SightReadingNotation.tsx`) for all 74 rhythm choices **without staves** and for generated 16-line scores **on staves** within the admin tab; it does not need to load external libraries at runtime.
- This is an operational first-pass notation preview, not a verified Finale/MuseScore-equivalent engraving engine. Visual spacing, detailed beams, accidentals, layout and print/PDF require further expert QA. MusicXML export remains available.
- Do not claim the renderer reproduces all original MXL beam groupings: the library currently preserves event order, rests and note lengths, not MXL beam metadata.

## Exact source-beam and local professional engraving (October 2026, feature PR #57)

- Teacher's original 74-measure MXL and corresponding `מקצבים.pdf` are authoritative for rhythmic grouping. Every measure has source-specific primary/secondary `<beam>` instructions, including partial-beam hooks. These are encoded as `SOURCE_BEAMS` alongside durations in `src/lib/sightReadingPatterns.ts`; do not recalculate beam groupings based on beat boundaries or note values.
- Source beam directives are included in each generated MusicXML note in `SightReadingWorkspace.tsx`. Preserve originals even when concatenating two patterns per 4/4 bar. Half-pattern slices need special caution regarding beams crossing the slicing point.
- New `SightReadingVerovio.tsx` uses locally bundled npm `verovio@6.3.0` and the included SMuFL Bravura font to render on-page SVG scores and pattern previews. Avoid any external CDN at runtime. The previous hand-drawn SVG notation in `SightReadingNotation.tsx` must not be used as a musical engraving source.
- Regression script `scripts/test-sight-reading-engraving.mjs` verifies the 74 rhythm/beam alignments and native Verovio SVG output; PR CI includes it.
- **Not yet production-verified**: filtered-browser module loading, on-screen SVG sanitization, visual alignment and print layout, graphical catalog rest-beams and hidden staff settings. Do not deploy or claim Finale-identical glyphs without browser inspection; Finale Maestro is not distributed by this project.

## Verovio SVG glyph preservation — 2026-10-20

- The teacher observed staves and beams with missing noteheads, clefs and time-signature glyphs. Earlier component `SightReadingVerovio.tsx` passed SVG through DOMPurify before injecting with `dangerouslySetInnerHTML`; this can strip Verovio SMuFL symbol definitions/references. Exact browser-side cause still needs visual confirmation.
- New rendering uses full trusted Verovio SVG as an isolated `data:image/svg+xml` image, preserving glyph definitions without injecting arbitrary SVG markup into the DOM. Keep teacher-controlled text XML-escaped and do not reintroduce SVG HTML sanitization/injection for this renderer.
- `scripts/test-sight-reading-engraving.mjs` checks source beams, native Verovio SVG output and isolated image presentation. Browser verification of all glyphs, title, key and time signature is required after deploy.

## Sight-reading extensions — 2026-10-20
- Work branch: `feature/sightreading-pitch-rhythm-catalog-20261020`. Teacher sets exact named pitch endpoints, e.g. G3 (small octave)–C5 (second octave); reference A4=440 Hz. Selected pitch letters additionally filter notes inside the exact endpoints.
- The 74 source patterns are grouped for selection by the shortest value appearing in a template (half, quarter, eighth, sixteenth), keeping original MXL beaming.
- Melodic restrictions: steps only (diatonic difference <=1), steps/thirds (<=2), default max fifth (<=4), optional max octave (<=7), with max 2 successive leaps. Optional consecutive short notes (eighth/sixteenth) on same pitch.
- Every newly generated exercise is given a unique ID, sequence number and automatic title if blank, and appended to the `musicSystem_sightReadingArchive` canonical sync bucket with XML and searchable metadata. The user is explicitly informed that read-back verification of Dropbox durability is not yet implemented, so queueing a sync is not proven cloud persistence.
- Previously generated exercises from earlier versions were not archived; cannot recover them from this new bucket retroactively.
- Teacher may download an A4 PDF or upload a distinct per-student PDF attachment to Dropbox via existing `workerApi.uploadAttachment` and create per-`studentId` `FileEntry` rows in the existing student files area. These operations are guarded against duplicate assignment of the same archived exercise/student pair; per-student physical copies prevent one student's deletion from deleting another student's file, but **student-view verification and canonical Dropbox read-back have not yet been tested**. Do not claim confirmed end-to-end delivery.
- Future work **not implemented**: secure email attachment sending, verified student-device PDF access, two-staff piano authoring and editing. Do not claim these features complete.

## Sight-reading rhythm-group UX and printing (2026-10-20)
- Teacher's 74 original patterns are classified once each into half/quarter/eighth/sixteenth by shortest event duration, then regular / dotted / contains rest subgroups. Group and subgroup selection only filters existing source IDs and never creates new patterns or changes source beams. The selection taxonomy is tested in `scripts/test-sight-reading-rhythm-filters.mjs` and CI.
- Archived sight-reading exercises offer PDF download and a print action that opens the browser's PDF viewer (print there or Ctrl+P); PDF generation uses the existing local Verovio rendering. Print completion is controlled by the browser, not verified by the app.
- Selected student email addresses may be used to open a mail client draft while downloading the PDF. This DOES NOT attach the PDF or send a message. User must attach and send it manually. Never label this automatic mail delivery; build authenticated backend outbound-email service and delivery receipts before promising it.
- Teacher PDF assignment via per-student Dropbox file uploads remains a preliminary feature; canonical storage read-back and student login verification are pending.

## Compact sight-reading administration and Hebrew semantic search (2026-10-20)
- Teacher requested reducing vertical scrolling. Source-pattern selection now shows four collapsed rhythm-family summaries by default, with subgroups and individual engraved templates nested under expandable sections. Main notation preview is collapsed initially; primary actions for PDF, printing, XML and student sharing appear next to Generate.
- `src/lib/sightReadingSearch.ts` parses Hebrew metadata queries such as `שמיניות`, `רבעים`, and `מדו עד סול`, combining supported rhythm-family and named-note range filters. This is deterministic structured parsing, not free-form AI. Searches against actual used pattern IDs for newly generated items; older archive items may have recorded approved IDs, not actual ones.
- PDF print/download and student-area assignment are available on current created exercise without first scrolling to/choosing the archive. Email still only prepares a mailto draft with **manual** PDF attachment; no authenticated backend send or verified student cloud persistence yet.

## Sight-reading PDF A4 pagination — 2026-10-20
- Teacher requests readable notation on printed A4 with normal margins and **at most 8 notated systems per page**, inspired by the previously supplied rhythm pattern PDF. The previous PDF exporter reused a small 42-scale score and shrank many rows into a single sheet.
- `src/lib/sightReadingPrintLayout.ts` now splits the existing 16-system MusicXML solely for printing into source-consistent chunks of <=8 systems, reinserting original clef/time/key attributes into each new page's first measure. **Full MusicXML download is not split or modified.**
- `makeSightReadingPdf` renders each chunk separately using local Verovio/Bravura with A4 dimensions (2100×2970 internal units), standard margins and enlarged initial scale 65, stepping down only if eight rows would overflow one sheet. Final PDF places this in A4 with ~15 mm margins, preserving aspect ratio; same PDF function serves browser printing, download, and student PDF assignments.
- CI regression `scripts/test-sight-reading-print-pages.mjs` verifies 16 rows divide into 2 eight-row chunks with key/time/clef on the second chunk and tests Verovio render. Browser PDF visual/print QA still needed; no claim of pixel-identical Finale layout.

## Sight-reading A4 vertical justification, student preview and Gmail (2026-10-20)
- User's sample `TOBY-reading-7 (1).pdf` showed eight systems on each A4 page but squeezed into the upper portion, with large unused whitespace. Verovio A4 PDF export now enables `justifyVertically=true`, `justificationMaxVertical=1`, `justificationSystem=1`, retaining max eight systems, margin parameters and fallback musical scale selection. Verify rendered PDF visually in a browser; CI-only output validation does not establish visual quality.
- The student's existing `StudentFiles` component now offers inline PDF iframe expansion for sight-reading assignments (`description` marker `sight-reading:`), plus external viewer/download fallback, scoped to that student's own file records. Dropbox external URLs may disallow framing; actual student-session test is mandatory.
- SightReadingWorkspace now uses the pre-existing `sendMessageViaGmail` / `workerApi.gmailSendAndAdd` pipeline for explicit teacher-triggered email to selected student addresses after each has an assigned Dropbox PDF. Sent email includes student-specific HTTPS PDF link and text pointing to the personal area, **not a binary attachment** (existing Gmail converter does not forward binary attachments). Successful service response creates a sent message in the platform mailbox. Duplicate prevention checks existing per-student subject in the sent mailbox; unresolved timeouts require manual verification of sent receipts before retry.
- Never claim end-to-end delivery without Gmail sent-log read-back, Dropbox canonical persistence, and student-login viewing verification.

## Student native sight-reading display — October 2026
- StudentDashboard uses StudentFiles for private per-student file rows. For assigned sight-reading PDFs (description marker `sight-reading:<exerciseId>`), expanding the record now resolves matching `getSightReadingArchive()` source MusicXML and renders it directly with `EngravedScore` (local Verovio/Bravura, exactly as in teacher view). PDF iframe remains a fallback if archive metadata isn't present, and external file link remains available for download.
- Verify a real student login shows only the intended file row and that canonical Dropbox latest includes both archive XML and assigned FileEntry. Cross-origin embedded Dropbox PDFs may not frame; native XML rendering avoids dependence when archive exists.

## Sight-reading print/mailing fixes — 2026-10-20 late
- User identified that eight score rows occupy too little page height and asked for larger notation/staves at the expense of vertical whitespace. The PDF generator now renders each original notated system separately into eight regular full-width print slots per A4 page (preserving aspect ratio), rather than justifying whole-page SVG; this enlarges staff/music scale without non-uniform stretching. PDF, download, print and assignment all call this renderer.
- The user approved the original **colored** TOBY blank on 2026-10-19, represented by `TOBY_music_בלנק_סופי_אחרון_צבעוני(1).pdf` (gold frame, top-right inscription, bottom-left TOBY logo, right-side footer). The current client generator **reconstructs its decoration** using canvas primitives and the repo's existing TOBY logo asset on each A4 page; exact binary compositing with the original PDF was not implemented because the asset is not yet in the repository. Do not claim pixel-identical original letterhead until original binary is committed and merged directly.
- The old Gmail action required manual per-student PDF assignment first; now the explicit send action automatically performs missing per-student PDF uploads and file association before invoking existing `sendMessageViaGmail` to send a **link (not binary attachment)** and create the internal mailbox message. Uncertain Gmail sends require sent-mail verification to avoid duplicates. No real student was mailed during CI.

## PDF generation outage and student assignment — 2026-10-21
- User reports no PDF generated and no sight-reading exercise visible in student's Files. Teacher screenshot shows zero sent messages. This is a blocking failure of the PDF-to-assignment pipeline, not evidence of successful delivery.
- Fix in `fix/sightreading-pdf-generation-student-20261021`: per-row PDF exporter previously used a 420-unit Verovio page with scale 82 and strictly required one internal page, causing overflow on dense rows. Use a 1500-unit page with `adjustPageHeight`, breaks none, and scale 76. The letterhead previously rejected if logo request failed; use graceful fallback so one missing decorative asset does not block all PDF output.
- Expanded `scripts/test-sight-reading-print-pages.mjs` actually runs all 16 production-style single-row Verovio renders and asserts one internal page each. This is **not** yet a headless browser PDF Blob/Dropbox end-to-end test. Do not claim PDF/assignment fixed in student's session without testing. No email was sent as part of fix.

## 2026-10-21: True printed staff size and student file sync gate
- PDF: previous 8-slot A4 renderer fitted the entire tall Verovio **page SVG** (including blank page whitespace) into each 28mm slot, making actual notation tiny. Raster PDF export now scans dark ink bounds, crops all surrounding blank space with safety padding, and preserves aspect ratio while fitting actual staff/notes to a maximum 185mm width and slot height. No stretching. Needs browser PDF visual verification.
- File assignment: prior teacher UI displayed success as soon as in-memory FileEntry was appended, while the canonical Dropbox JSON update was asynchronous. After upload and addFile, both assignment-only and email workflows now await `hybridSync.manualSync()` and refuse to confirm assignment/email if the canonical upload fails. This confirms upload acknowledgement, NOT read-back from a student session.
- Gmail sends remain gated on assignment success and existing receipts. No live email/student-session test in CI. Do not claim full delivery until checked.

## 2026-10-21: Sight-reading `Failed to fetch` diagnostics
- User reports for exercise #11: zero email messages sent and generic `Failed to fetch` after clicking PDF assignment/send. The error can originate from external Worker uploads (Dropbox), versioned JSON sync, or Gmail. Screenshots alone do not identify the failing endpoint; do not assume successful delivery or invent which call failed.
- SightReadingWorkspace now labels the current phase of the outbound workflow, shows a safe human-readable network error for that phase, and provides an explicit read-only `downloadLatest` connectivity check. No credentials or URL query parameters are revealed; avoid automatic retries after an uncertain Gmail response to prevent duplicates. The connectivity check only covers one Worker action and does not attest upload/Gmail health.
- Still pending: real browser network trace, student account read-back and Gmail sent receipt verification; the app's network response is authoritative. The platform's worker target is configured in `src/lib/workerApi.ts`; evaluate whether a same-origin gateway is appropriate only after testing the configured live Worker/CORS and filtering behavior.

## Gmail delivery CORS change — 2026-10-21
- Live student-side screenshots: Dropbox `download_latest` connectivity returns success, but `gmail_send_and_add` fails with a browser-level `Failed to fetch`. This is compatible with a CORS preflight failure, but not conclusive proof without browser Network logs. The Gmail send request previously used `Content-Type: application/json` plus `X-Sonata-Manager-Code`, which triggers cross-origin OPTIONS.
- The student client now issues **only `gmail_send_and_add`** as a CORS-simple one-attempt POST with `Content-Type: text/plain;charset=UTF-8` and the same JSON body; the existing query-based manager credential remains unchanged. All other Worker actions preserve existing headers/behavior. The Worker must accept JSON parsing independent of content type and query authentication; browser and live endpoint verification remain mandatory. **No automatic retries** when POST delivery status is unknown, to prevent duplicate emails.
- `scripts/test-student-gmail-simple-post.mjs` checks the targeted request path. This is not proof that the live Worker accepts the request; verify explicit Gmail send receipt and student mailbox readback before declaring delivery successful.

## 2026-10-21: Sight reading Gmail runtime ReferenceError
- Teacher screenshot confirmed `readStudentMailMode is not defined` on sending a reading assignment. Cause: `SightReadingWorkspace.tsx` called the exported `readStudentMailMode` from `workerApi.ts` but failed to import it, a runtime ReferenceError that Vite build did not detect because TS diagnostics are continue-on-error in CI.
- Corrected named import and added a dedicated import regression check in PR CI. This repair only gets the policy preflight executing; it does not enable Gmail delivery outside the Worker's controlled test mode. No student email was sent as part of the fix.

## Dedicated teacher Gmail sender — staging October 22, 2026
- The legacy Gmail bridge remains in restricted test mode. New dedicated Worker actions (`teacher_direct_status`, `teacher_direct_send`, `teacher_direct_receipt`) are isolated from its cron/historic queue. The new sender is **disabled by default** until a controlled Gmail OAuth pilot and explicit enablement.
- The sight-reading UI queries the separate sender's live readiness. On successful authorization only, it ensures per-student PDF assignment, verifies Dropbox sync, calls receipt-verified server send (no client retries), then creates a local internal mailbox message with the Gmail message ID and verifies sync.
- For `unknown` server receipt status, the UI blocks re-sends and requires manual Gmail Sent review. For a confirmed `sent` receipt, a repeated click can repair a missing internal message without resending Gmail.
- The new Worker feature code is in `tobywpictuers3/tobymusic-workers-ci` (isolated sender module plus Durable Object storage); by default it sends **zero** mail. The sender's rollout flag must never be conflated with `EMAIL_BRIDGE_MODE` or old queue processing.
- Live student/Gmail end-to-end test and actual rollout flag are not yet complete; do not claim that outgoing Gmail is available to every student.

## TOBY PLAY — name recall speech preflight and vertical note choices (2026-10-22)
- The *name-reading* recall mode offers an explicit **microphone activate/test button before exercise start**; it stays armed on "התחלת אימון" instead of being stopped by exercise reset. Switching answer mode, leaving the screen or stopping the exercise stops the recognizer and clears pending restart timers. Preflight never grades or writes attempts.
- Web Speech `he-IL` now exposes recognizer startup, mic-audio availability, speech-start events, interim text, full final transcript, recognized note names and user-actionable errors (permission denied, audio capture, language unsupported, recognition-service network unavailable). 'Microphone permitted' is not claimed to mean 'speech was decoded'. The session restarts on browser end events even in preflight; fatal errors stop the retry loop. Browser recognition can transmit audio to a browser service and may fail due to filtering; do not promise it works offline or on every device.
- Transcript decoding is in `src/lib/recallSpeech.ts`: Hebrew diacritic removal, whole-word note matching to the **current teacher-approved notes**, explicit octave when duplicate note names exist, and rejection of mismatched octave/unapproved pitches. Interim transcripts are **displayed only**, final transcripts alone submit answers when a live exercise exists. This is deterministic label matching, NOT an independently hosted ASR service.
- On-screen name-answer buttons are now **one vertical column**, highest pitch at top and lowest at bottom, with accessible scrolling for long ranges. The 1–9 computer shortcut mapping retains the original ascending-note numbering even though the visual order is descending. Other games and the played-pitch on-screen piano/flute remain unchanged.
- Speech recognition latency can affect metronome-timed responses; elapsed-time exercises are preferable for a first voice test. CI / browser and permission QA needed; code coverage alone is not proof that the user's particular NetFree-filtered browser can deliver Hebrew Web Speech results.

## TOBY PLAY — compact name recall beside staff and fast speech acceptance (2026-10-22)
- Follow-up to teacher's browser screenshot: name-recall UI is now a **side-by-side staff + narrow vertical note-key rail** (106px–148px wide on responsive sizes) in the same viewport; a compact recording/status row stays with the staff, and secondary BPM/count controls are folded under a disclosure. Note buttons have short touch targets in descending register (highest on top); the original screen-piano and flute in played-pitch mode are preserved.
- Hebrew speech: speaking just `דו` / `רה` / `מי` etc. is sufficient, even if multiple octaves are part of the student's teacher-approved note range. The current expected event resolves an otherwise ambiguous octave; explicit octave names are still checked when spoken. Limited ASR variants (`ראה` for `רה`, `לא` for isolated `לה`, etc.) are mapped conservatively. Do not treat arbitrary prose as an answer.
- Short isolated interim Web Speech transcripts may be used without waiting for final ASR result. A Set keyed by browser recognition result index prevents double grading from interim+final updates; reset it on new recognizer sessions. Use the standard engine `addAnswer` route (not display-only status) to record and judge each allowed spoken answer, and provide positive feedback only when `addAnswer` accepted a pitch.
- External browser ASR transcript delays can exceed two metronome beats. When speech is armed, the current exercise runs **response-paced without an onset deadline**, irrespective of previous metronome preference; enabling speech while running also makes that attempt response-paced. This is announced in the UI and leaves persisted preferences unchanged. Do not claim hardware microphone response latency or ASR network performance is solved without real-device tests.
- No student record schema changes and no background audio recording/PII logging. Student preview remains non-writing. Real end-to-end voice + touch QA remains necessary to confirm Web Speech in the user's Chrome/filter combination; a successful bundle or CI test cannot prove ASR provider behavior.

## Mandatory Lovable parity and publication verification (2026-10-25)

- After every student-platform code change, compare the resulting GitHub revision with the connected Lovable project, including relevant UI behavior and changed files. Report verified parity and any gaps; do not claim parity without evidence.
- Check Lovable publication status and the published revision independently. A project being marked published does not prove the newest edit is live.
- Verify production deployment on `students.tobymusic.club` using the exact built asset hash and a fetch of that asset, as specified above. Do not claim deployment from a successful upload alone.
- GitHub `main` remains authoritative; never overwrite newer GitHub changes with a stale Lovable publication. Preserve existing functionality and student data.
- Include the parity, Lovable publication, CI, and production verification outcomes in every completion report. Mark unverified items explicitly.
- Shared student weekly timetable cards must show the lesson time alongside each student's name, using existing lesson start/end fields without changing schedule data.

## 2026-10-27: Pricing moved to Payments, non-blocking year gate, Ayala Alpha lesson attribution
- Students tab no longer renders TuitionSettingsCard; pricing lives only in Payments › תמחור. Student form highlights the original start date with a read-only tenure-discount preview (existing NIS mechanism in tuitionSettings.ts). Applying a calculated price requires an explicit confirm preview; nothing is rewritten automatically.
- FinancialYearGate blocks only until the current school year's rollover is verified once (localStorage `toby_year_close_verified_<year>`); later entries open normally and re-run the idempotent check in background with a banner on failure.
- Lesson.countedInSchoolYear overrides date-based year counting in calculateStudentYearSnapshot; Lesson.correctionAudit records approved re-attributions.
- lessonAttributionCorrection(.core).ts: preview-first, idempotent re-attribution (AYALA_ALPHA_CORRECTION: lesson mta9jhzskkn6onmv7lj, mta9j48yncgyygkpbgm → mtiqnlocbewy2afa217, counted in 2027, date preserved). Blocks on missing source, duplicate slot, owner mismatch, closed target year. Payments are never moved; the 1600 Sept 2026 payment and other old-card lessons are listed as report-only exceptions. UI: Payments › שנים קודמות וסגירת שנה. Tests: scripts/lesson-attribution-correction.test.ts (bun test).

## Piano sight-reading — teacher trial (2026-10-27)
- Teacher sight-reading workspace now has a two-staff piano mode. Top staff = right hand, G clef by default; bottom = left hand, F clef by default. Separate clef, range, allowed notes, leap policy, repeated-short policy, and source rhythm-pattern selections for each staff. Original one-staff generator is retained.
- Generator `src/lib/pianoSightReading.ts` outputs a single piano MusicXML part with two staff numbers, independent voices, and measure backups. Coordinated constraints include no overlap, matching rhythm, minority hand (approx. 10% of note onsets), and common melodic direction. A shared rhythm timeline is based on patterns permitted by BOTH staves, and incompatible settings throw visible errors; never silently drop a constraint.
- Preview of newly generated notation is immediately open in the teacher screen, with the existing XML, PDF, archive and per-student assignment flow. The PDF exporter uses 4 two-staff systems/A4 page (keeps 8 for existing single-staff scores).
- `scripts/test-piano-sight-reading.mjs` is included in PR validation. GitHub CI green is a source/build gate, not browser/visual/Dropbox/Gmail end-to-end proof. Do not claim student delivery until canonical read-back plus actual student login verification. Teacher Gmail direct sender rollout remains separately gated.
- For the October teacher trial the source is GitHub main and deployment is the existing Cloudflare students Worker; Lovable parity and publication require separate verification.

## 2026-10-27 — Ayala Alfa full-year attribution (merged-source repair)
- The owner has approved assigning all identifiable Ayala Alfa lesson/payment records to school year 2027, regardless of original recording date, while preserving actual event dates and financial cash-flow dates. The 1600 NIS paid on 2026-09-22 is already in 2027; the historical 2026-08-30 backup has no student-linked payments for the obsolete student ID. Never invent an absent payment.
- The live student id is `mtiqnlocbewy2afa217`; the previous record id is `mta9j48yncgyygkpbgm`. The Aug 26 2026 completed lesson `mta9jhzskkn6onmv7lj` (18:10-18:40) exists in the Aug 30 source snapshot but not current canonical JSON. Only this exact record may be recovered from historical backup, never a full-snapshot restore.
- Other obsolete-card lessons are Sep 1 completed `mti96cdrqxtnu5qb0d` and Sep 2 cancelled `mtia7ee1a0yk934tp05`. The Sep 1 session overlaps a completed lesson already on the new card; preserve its original ID and audit marker, assign it to the current ID/2027, and mark it `mergedDuplicateOf` so accounting and numbering count it only once. Never turn cancelled lessons into billable lessons.
- `lessonAttributionCorrection.core.ts` performs explicit idempotent, audit-marked reassignment for these three records. The runtime restores only the approved missing August record, syncs canonically, and verifies all three lessons in a canonical Dropbox read-back. The admin UI provides preview before application. This repair has not yet been applied to live JSON and is not a confirmed data migration.
- After significant site changes, verify GitHub/Lovable parity, Lovable published revision, and Cloudflare students-worker asset on live domain; do not equate GitHub CI passing with completed publication.

## 2026-10-27: Piano engraving readability correction
- Teacher screenshot of generated grand-staff reading score showed excessive sixteenth rests in the inactive hand, visually broken/floating beams from copied rhythm-pattern metadata, tight four-bars-per-system spacing, and doubled barlines after each system.
- `normalizePianoNotation` in `src/lib/pianoSightReading.ts` now consolidates consecutive rests (including whole-measure rests), preserving the exact aggregate duration and a sixteenth-note timeline. Rest consolidation is bounded by quarter-note beats where needed; no rest is silently omitted.
- Beams are generated only from adjacent sounding eighths/sixteenths within beat groups. Original pattern beams are never reused after hand assignment; standalone notes use flags. Keep no beam spanning a rest, beat, or barline. Piano gets a double barline only at the end of the exercise.
- Checking piano mode defaults to two bars/system; the standard one-staff mode continues with four. Teacher can subsequently choose another value.
- Added regression checks for per-staff meter totals, actual note onsets, no-overlap, 90/10, matched rhythm, beam group endings, compact rests and final double barline. The screenshot was a visual bug report, not a verified pixel-for-pixel expected layout; real browser/PDF validation still required after deployment.

## 2026-10-27 — PDF student assignment receipt and piano enlargement
- Teacher reported a student did not receive sight-reading PDF despite teacher UI showing synced Dropbox files. The previous UI confirmed hybridSync.manualSync() without reading back each FileEntry's studentId+exercise marker+attachment path from the latest canonical JSON; the student files refresh button only incremented a local UI state counter.
- SightReadingWorkspace now requires `downloadCanonicalDropboxLatest()` to confirm every selected student has a `musicSystem_files` association for the exercise ID with a valid Dropbox path and viewing URL, before showing confirmed association or permitting teacher-direct Gmail. It does not claim verified student login or actual Gmail delivery.
- StudentFiles refresh now calls `hybridSync.pullCanonicalLatest()` (with pending dirty-write protection) and auto-refreshes when canonical sync is applied. Preserve exact studentId filtering; do not expose another student's files.
- Piano-specific score preview scales from 42 to 48.3 (+15%), PDF engraving toolkit scale from 76 to 87.4 (+15%), with 3 grand-staff systems/A4, narrowed page margins, 195mm max ink width instead of 185mm, and 13mm–262mm vertical notation region. Other single-staff PDF metrics remain unchanged; physical size may be capped by A4 printable width, so verify actual PDF visuals.
- Re-run CI and Cloudflare live asset verification. Lovable project's GitHub-connected commit and separate published deployment must be checked independently. No SMTP/Gmail sender settings changed.

## 2026-10-27 evening — Year close must not lock the whole admin
- Live manager report showed a year-close loading/error screen prevented entering both administration and payment repair. The old FinancialYearGate blocked rendering children whenever settlement readback failed, so the repair screen itself was unreachable. Render admin children regardless of gate status, with a persistent amber warning on failed verification and an explicit retry; do not claim that settlement is saved without the existing canonical readback in each settlement mutation. Run rollover/settlement checks asynchronously after hydration.
- The prior-year balance table previously used `getStudentsForCurrentYearLists()` and excluded inactive/former students, hiding settled and pending historical rows. Use `getStudents()`, keep every saved balance row visible, and show historical-only labels if a student card is unavailable.
- As of canonical Dropbox latest read at 2026-10-27 19:56Z: Ayala's three approved legacy lesson IDs were ALREADY successfully reconciled and audit-marked in live data at 18:20Z. The corrected August lesson and September original are in the active card; September overlapping record is marked `mergedDuplicateOf`. Her Sep 2026 payment of NIS 1600 is on the current school year; no verified older payment was found in Aug 30 archive.
- Balances currently record 15 `lessons/settled` rows but **none has a nonzero signed balance**. Nonzero balances use cash (settled or pending) and must not be silently reclassified into 2027 tuition. Closed cash settlements are historical cash-flow receipts; `lessons` settlement is the only confirmed financial credit/debit carried into an annual current-year opening. Expose the historical and pending rows, do not invent transferred money.
- CI passing is not sufficient proof of production behavior; verify final Cloudflare asset, Lovable parity and current Dropbox data after deployment.

## 2026-11-01 — Verified outstanding 2026 close approvals (pending canonical repair)
- The real canonical latest JSON at 2026-11-01T03:34Z still does not include most manager-approved Oct 14 2026 corrections. The manager's archived CSV `TOBY_דוח_תיקוני_מעבר_שנה_14-10-2026.csv` has 26 edits; source record-by-record verification found 13 mismatching 2027 year fields among 14 tested. DO NOT upload the old full JSON backup over newer student data.
- `approved2026CloseReconciliation.ts` applies the exact 20 year/profile field corrections for cohort carryover lessons, time-bank minutes and first lesson number, with old-value guards to protect later changes. It also records the manager's approved 2027 credit transfers (not cash transactions): student ids `meu4b7gdtw6fhk8r6cl` = +255.28 NIS, `meu4l7fdpse9511pmt` = +103.86 NIS. Each transfer is recorded as `settlementMethod=lessons, settled=true` with the already documented 2026-10-14 manager approval. Existing 2027 openings equal these amounts; keep them correctly as credit, not as duplicate cash receipts.
- A pre-existing 421 NIS 2026-09-23 cash receipt for `mle4l7wymb16dhqcqtk` conflicts with the recorded Oct 8 settlement date. Restore the settlement date from the original verified receipt while preserving its original manager confirmation timestamp, rather than creating another cash transaction.
- The admin year-close gate executes the approved reconciliation only during year 2027 after canonical hydration and before preparing prior-year balances. It requires exact old or already-correct values, rejects unexpected changes and existing transfer cash receipts, serializes concurrent calls, and verifies the changes by reading canonical Dropbox latest back. It does NOT alter frozen 2026 closing snapshots, import backups wholesale or create any cash payment/refund row.
- **Not automatically marked paid:** Manager approved completed cash refunds for multiple students but source transaction dates/receipt amounts are missing or contradictory. Current oneTimePayments contains a -1101 NIS 2026-10-09 expense for Shira Gwili, while the stored closing credit remains +1942.18 NIS; never create a second expense or declare the entire balance settled without a reconciliation record. Libi Fisher has a +443.73 closing credit but no identified cash receipt. Additional rows manually marked zero may need supporting cash evidence. Naama Dubrovitzer was explicitly designated untreated; do not settle her credit automatically.
- For Bati Cohana: archived manager-approved 2026 annual price 6120 NIS and expected closing charge 2335.26 NIS currently conflict with the canonical student profile annual amount 2295 NIS and frozen financial target 936.22 NIS. Do not silently rewrite this major financial discrepancy without reconciling historical payment provenance.
- `preparePriorYearSettlementRowsDurably` must never call a local no-op “verified”; a canonical read-back and field-level comparison are required even if no in-memory mutation occurred.
- Production migration remains **unverified until a canonical Dropbox read-back shows every approved field and both transfers**. GitHub CI/Cloudflare deploy alone are not accounting proof.

## Student files workspace — production release 2026-11-10

### Release evidence
- GitHub PR #86 squash-merged into student repository `main` at commit `a8bc47824933fc7379d148cce96ecdb8ca7de6b0`.
- GitHub "Validate Platform PR" CI passed (including workspace regression, TypeScript diagnostic and Vite build).
- Student Worker+Assets deployed through club-repo main1 release trigger `8f74088e0471ae1c34eb51ad50df0e025977a578`, workflow run `42817066438`; deploy-students succeeded, public-site deploy was skipped.
- Deployment pipeline verified `https://students.tobymusic.club` served exact Vite main asset `/assets/index-CdsxyO1b.js`. This verifies delivery, **not** end-to-end authenticated save/download/microphone/permissions on each target browser.

### Features and data model
- The student "My files" list defaults to newest first and supports search and sort by date/name/subject/type. Actions include create page, upload, in-browser recording, and (for admin) import from the existing sight-reading archive.
- Every file offers editor/device-open/download. PDF editing uses locally bundled PDF.js 4.10.38 with a bundled worker; multi-page ink tools include pencil, pen, marker, eraser, white pen, text, colors, widths, undo/redo and A4 PDF export/print. Source file remains unmodified and editor save creates an A4 PDF as a new attachment record. Non-editable audio and links open/download instead.
- Canvas page templates: blank, ordinary staff and piano grand staff. Drawn with official PAPER brand palette. Exact original approved template **files** were not found in GitHub/brand-assets or connected Dropbox/Drive; this reconstruction needs visual user review.
- Optional backward-compatible file fields: `subject`, `tags`, `sourceFileId` and `parentFileId` for metadata, reusable source and document-associated recording. Existing `musicSystem_files` remains the student-assignment collection.
- Dedicated additive `musicSystem_teacherFileMasters` persists teacher master metadata independently of student assignment deletion, without copying Dropbox media bytes. `getTeacherFileMasters` exposes both stored and legacy record metadata; `ensureTeacherFileMasters` performs additive, idempotent import on teacher-library load. `addFile`, `updateFile`, `deleteFile` upsert master; delete only removes assignment and never calls Worker delete_attachment.
- Creation, metadata updates, assignments and audio saves call `hybridSync.manualSync()` and verify canonical Dropbox latest; until verified UI must not report a durable save.
- Teacher catalog offers search/sort, assignments of existing attachments to additional students and importing archived notation PDFs. The email bridge was intentionally not modified.

### Remaining verification
- An authenticated operator/student must test actual file uploads, recordings, PDF annotation and print, teacher master preservation after removing a student assignment, and cross-device persistence including NetFree tablet. Live Worker permissions and browser download/open behaviour are **not verified solely by CI or the domain asset check**.
- A future email integration may reuse durable file metadata but requires a separate explicitly approved change.

### Follow-up security gate — 2026-11-10

- **Critical finding:** `src/lib/workerApi.ts` upload_attachment/other mutation methods supply `X-Sonata-Manager-Code: getManagerCode()`. `getManagerCode()` deliberately returns empty for users of type `student`, whose personal login stores only `{type:'student',studentId}`. Previous release had no working verified student cloud-write path; a green build did not guarantee successful uploads.
- Follow-up branch `fix/student-file-save-auth-20261110` fails closed for student cloud mutations: editor save downloads an A4 PDF to the device; recordings download as audio; upload, metadata edit and delete require admin credential. UI tells students explicitly this is **local only**. No admin credentials are granted to students.
- **Outstanding architectural work:** implement a server-side *student-scoped* authentication mechanism for uploads, metadata mutations and canonical Dropbox persistence; the current personal-code login is client-side and must not be accepted as proof of secure backend identity. Do not call student cloud-file saving complete until actual authorized student upload and read-back succeeds on production.
- No site Worker or Dropbox Worker secret changed by this local-fallback patch. Email link integration still deferred.

### Local-export security patch deployed — November 10, 2026
- Follow-up PR #87 merged to `main` at `f0fb48558b6a915f64959e35636a7f583bd94cf9`; its `Validate Platform PR` check succeeded.
- Site repo deployment trigger commit `cca00cb85a494b7e93e9d6cec43eb835fdb14b9f` was cancelled by a newer simultaneous unrelated main1 deployment; **do not claim that cancelled run deployed anything**.
- The newer workflow run `42829165341` succeeded and verified that `students.tobymusic.club` serves `/assets/index-1DrhzP4x.js`. That workflow checked out current student `main`, which includes PR #87. The public site also redeployed during this unrelated main1 push; this was not caused by the student's release trigger.
- `getManagerCode()` intentionally returns an empty string for `student` sessions. Cloud write endpoints still use manager authorization; no user-specific backend write credential/endpoint is implemented. Consequently students can annotate locally and download A4 PDF/recorded audio but **cannot yet persist new files to Dropbox or teacher library**. The UI explains this rather than falsely reporting a cloud save.
- Student cloud file operations require a new authenticated scoped server API with server-side student identity, per-student authorization, idempotent object writes, canonical JSON concurrency protection and post-write readback verification. Existing client-side personalCode is not proof of a secure backend identity. Do not send an admin code to students or put it in public URLs.
- Browser-level save/open/recording and full multi-user permission tests remain `נדרש אימות`. This release is a safety correction, not feature-completion sign-off.

### Manager-only file editing / student downloads — 2026-11-10

- New approved policy: **students may only see and download files assigned to them**. They may not create pages, upload, record, edit, annotate, rename, tag, delete, or write file metadata.
- The student personal dashboard uses `StudentFileDownloads` (read-only, date-descending list with search/sort and download). It filters on current `studentId` and checks the current local UI session ownership. Legacy link records remain a read-only destination.
- All file creation/editing/microphone/annotation and metadata changes are in the **admin** tab `ספריית קבצים` via a student picker which mounts the existing `StudentFiles` editor with the selected `studentId`. `StudentFiles` additionally denies rendering to non-admin sessions as a safety guard.
- The admin library keeps independent **global** metadata search by name, student, topic, free-text description, type, tags and file date. Filter controls support student, type, tag and date interval separately, without changing the currently selected editing student.
- Existing canonical `musicSystem_files` assignments and `musicSystem_teacherFileMasters` stay unchanged; no migration or Dropbox/Worker secret change is required for this permission/UI change.
- **Security limitation:** client-side session filtering and read-only controls are not a server-side access policy. Existing shared download links/whole-JSON read visibility must be reviewed separately before claiming cryptographic per-student isolation. No admin upload credential is exposed to student sessions; Dropbox upload/edit remains manager-only.
- CI and deployment verification recorded in the follow-up release note after merge; browser/download behavior must be tested with student and admin sessions.

### Verified manager-only files release — 2026-11-10

- User-approved policy supersedes the earlier proposal of direct student file uploads: **file creation, annotation, recordings, uploads, renaming, deletion, and tagging belong to the manager account only**. Student personal area is a **download-only** view of assignments. Building a student-scoped write API is no longer required for this workflow.
- Student repo PR #88 (branch `feature/admin-only-file-workspace-20261110`) was squash-merged to `main` at `ad787b27f7e78250df07de712a95a09565cefa0e`. The `Validate Platform PR` workflow passed, including two new download-vs-admin UI boundary tests, TypeScript diagnostics and a Vite production build.
- Site repository `main1` release trigger `a0e871ec112d7a3839cd2b24037ba33536bdafc0` ran workflow `42832419995`: `deploy-students` succeeded, public site `deploy` was skipped, and the live `https://students.tobymusic.club` page was verified serving exact asset `/assets/index-0vR7WHtS.js`.
- The student dashboard imports `StudentFileDownloads` instead of the editor component. The download view enforces the local session's `studentId` at the UI layer; displays only the matching student's records; search and newest-first sort are retained. Legacy links are read-only navigation. No student editing/upload/recording/deletion controls are present.
- The manager tab `ספריית קבצים` now has a separate student selector that mounts the original full `StudentFiles` workspace for the chosen student. The global teacher index is independent and supports free-text metadata search plus student/type/tag/from-to date filters.
- Neither a live student login/download nor an admin-to-Dropbox upload and cross-device readback was exercised in this release; **runtime behavior remains נדרש אימות**. Existing whole-JSON access and shared-link security are unchanged; UI gating alone does not provide server-side per-student confidentiality. If stronger file privacy is required, scope the server download/read paths separately, without granting student upload permissions.


## 2026-11-15 — Ten persistent synthetic students in isolated developer demo

- `src/lib/mockData.ts` now defines **exactly 10** fictional student fixtures with stable `demo-student-01..10` IDs, invalid `example.invalid` addresses, a non-routable phone placeholder and synthetic codes. It includes representative current-year completed/upcoming lessons, 8 annual and 2 per-lesson tracks, payments, a weekly timetable, a swap request and practice sessions.
- `src/lib/storage.ts` seeds cloned fixtures into the pre-existing `devData` in-memory store. `/dev-admin` continues to require the existing developer authentication, and no fixture is written to the production `inMemoryStorage`, the Cloudflare Worker or Dropbox.
- The fixtures are permanent **in source** and reappear after each browser reload, but edits to the developer copy are intentionally ephemeral. Do not implement demo persistence using production JSON/Dropbox.
- `/dev-admin` is **not** a public marketing demo. A visitor-facing trial should be a separately audited, isolated route or deployment with no production credentials, no external sends/uploads, user-session reset, safe rate limits and a prominent “נתוני הדגמה” label; do not make existing developer credentials or internal endpoints public.
- Source changes require GitHub CI, Lovable parity/published-revision checks and a live Cloudflare student-asset verification before declaring deployment complete.


## 2026-11-15 — Public marketing demo without production connections

- `public/demo/index.html` is a **standalone static HTML+JS** interactive sampler that is packaged by the existing Vite production build and served from `/demo/index.html`. It intentionally does not mount `AdminDashboard`, `hybridSync`, or `workerApi`, authenticate users, or load canonical Dropbox JSON.
- The demo presents exactly 10 synthetic students with stable IDs; visitors can select student records, inspect and update the lesson journal, change pending payments, view the weekly schedule, add fictitious practice minutes, and preview a student area. All state lives in a JavaScript variable; reload or reset reconstructs the seed. No data is stored between sessions.
- HTML CSP sets `connect-src 'none'` and `default-src 'none'`, disallowing network/XHR/WebSocket calls by construction. No uploads, email, billing, credentials, phone calls, data import, or real client records.
- This is deliberately a limited **self-contained demo of representative workflows**, not an unlocked instance of the privileged manager app. A more complete trial requires an independent audited backend/security boundary; never expose `/dev-admin` or production credentials.
- `scripts/test-public-demo.mjs` executes demo script in an isolated mocked DOM, verifies 10 fixtures, key interactions/reset and lack of backend APIs. It is now part of the repository's `prebuild` command.
- The public site `tobywpictuers3/tobymusic-club-repo` links to `https://students.tobymusic.club/demo/index.html` from its /platform and /students system sections, not from the home page.
- Both student endpoints `https://students.tobymusic.club` (Cloudflare) and `https://tobymusic.lovable.app` (Lovable) refer to the platform. Lovable code parity, Lovable's published version and the Cloudflare asset each require independent verification.


## 2026-12-10 — Preserve admin editing during canonical sync

- Root cause: NormalAdminRoute keyed AdminDashboard by a generation incremented on each canonical data event; this reset the active tab and destroyed unsaved forms. The prebuild sync patch also reintroduced that remount.
- Canonical sync now keeps AdminDashboard mounted. PaymentManagement, FixedScheduleTab and LessonJournal refresh saved collections in place without resetting drafts, dates, selected tabs or filters. The existing Dropbox writer, dirty-key journal and verification are unchanged.
- Other views can be refreshed explicitly via the updates-available button, which warns about unsaved forms; switching tabs also mounts the newly selected view normally. Explicit refresh keeps the top-level selected tab but resets its view-local state. No automatic dashboard remount is allowed by prebuild.
- Payment array writes use the current storage collections rather than stale rendered lists. Schedule edits detect a concurrent change to the same template and retain the draft rather than overwriting it. No production data migration.
- Required regression: leave an income form, lesson edit and fixed timetable edit open across multiple canonical events; confirm text, active tab and dialog remain, save and verify canonical readback. CI and live asset verification required before production completion; authenticated browser test remains separate.
