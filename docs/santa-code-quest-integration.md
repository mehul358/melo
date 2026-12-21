# Local Santa / Code Quest integration

This branch starts at Code Quest PR #19 head
`e784c9aa2f895cea82ea5a912f346383a85634aa`. The original Santa checkout and
its pending edits remain untouched. Only explicit non-secret Santa, Kids
configuration/build/security tests, CI and relevant documentation were copied.
No dotenv files/templates, credentials, logs, runtime transcripts, generated
public artifacts or unrelated category edits are part of the commit.

## Reconciliation

The launcher retains Code Quest, Hindi and Portugal and adds the Santa card.
All four icon styles and visible-focus behavior are retained. The desktop grid
uses two columns for four cards; the existing phone breakpoint uses one column.
All Code Quest source and reliability fixes remain byte-for-byte at e784c9a.
The Home route to Kids and existing category routes are unchanged.

## Configuration target

For the existing Kids Netlify project only:

- Package directory: **Not set** (deliberate old-branch compatibility).
- Base: `/`, the repository root.
- Build: `node scripts/build-kids.mjs`.
- Publish: `dist/kids`.
- Functions: `netlify/kids-functions`.
- Build Node: UI environment variable `NODE_VERSION=22`.
- Functions Node: UI environment variable `AWS_LAMBDA_JS_RUNTIME=nodejs22.x`.
- Deploy logs: keep the reported private setting.

The project is UI-controlled: nested TOML is ignored, and all paths resolve
from the root base. The build copies the reviewed `_headers` into its artifact.
Old branches missing the script fail the command instead of publishing source. No root Netlify config, dependency install or shared default
functions folder is introduced. Other Melo projects retain their configurations.
The shared GitHub workflow adds offline validation, not deployment operations.
No live Netlify settings were inspected or changed during this integration.

## Manual setup and release blockers

The new `SANTA_ACCESS_CODE` (32–256 characters, high entropy) and provider key
are owner-managed Production-only secrets; the user-reported free plan exposes
them to Builds, Functions and Runtime and cannot narrow scopes without upgrade; neither is
configured or generated here. Preview/branch online calls fail closed even if
secrets are accidentally shared there. Local development requires explicit
owner setup and must not use actual credentials during offline tests.

Gemini's known under-18 restriction remains a release blocker for child-directed
Santa. Hardening and consent do not resolve it. Do not enable online production
use until an eligible provider and the child-privacy/safety requirements are
settled. Regex screening is incomplete; browser speech and imported local-model
runtimes remain third-party trust boundaries. The limits in warm function memory
are not a durable distributed daily budget. No external quota service or new
paid dependency is silently required. Lock cancels client work and clears its
cookie, but cannot retract provider-accepted inference or revoke a stolen cookie
elsewhere before expiry without shared state or access-code rotation.

## Offline verification and next review

Run site validation, `node scripts/audit-kids-isolation.mjs`,
`node --test scripts/santa*.test.mjs scripts/kids-integration.test.mjs scripts/kids-call-races.test.mjs`,
`node --test sites/kids/code-quest/tests/*.test.mjs`, and
`node scripts/build-kids.mjs`. The reviewed public inventory includes both games,
Hindi's manifest, and Santa's font/voice license notices. Static local references
are checked before producing the artifact; dynamic references and real speech
still need authorized browser verification.

This is a local integration commit, not a Git merge, PR, push or deployment.
After the independent review, inspect the exact integration diff against e784c9a,
reconcile any later reviewer corrections in this isolated branch, and rerun
checks. Refresh remote PR state only when authorized. Then use the normal review
and credential-free preview process. A production check from melo.ink through
Kids to Santa must wait for provider eligibility, manual gate setup and explicit
live-test/deployment authorization. The earlier live timeout remains unverified.

## Re-review fixes

Dial authorization is single-flight before its first await. Attempt identity and
abort signals own every ring/speech/listen callback; cancel/lock/mode changes
invalidate them. Distress handling precedes authorization, displays the reviewed
response and ends independently of 429/offline status or failed TTS.

Consent wording now covers calls in a 30-minute session. It is bound to the
server generation in both status and inference; another tab's cookie is never
adopted. Same-origin notifications and expiry clear consent and active work.
Status uses `/api/santa-status`; unlocking remains throttled at
`/api/santa-session`; `/api/santa-lock` is a separate same-origin DELETE without
an application rate rule or credential access. Four-second request deadlines
bound queues; obsolete status is aborted, logout failures remain honest and
retriable. Browser/network cookie timing and Netlify-wide limits still need
preview verification. A stolen cookie cannot be globally revoked without shared
state or access-code rotation, and accepted provider work cannot be retracted.

The root-TOML guard runs in build/CI, but cannot run if a root TOML replaces the
build command; required CI/review must enforce that invariant too. No redirect
rules exist in the ignored Kids TOMLs. Four backend handlers must be discovered
from the UI functions setting; headers come from the generated artifact, and
function response headers are defined in code. No remote settings were changed.

## Verified local review snapshot

The final local checks passed 59 Santa/security/integration behavioral tests,
38 Code Quest tests, all five sites’ validation, syntax checks and whitespace
checks. The combined artifact contains exactly 94 reviewed files, including
_headers, with no extra, dotenv or server files. The original checkout’s 42
approved file fingerprints match the pre-copy snapshot. The original source,
launcher, dotenv edits and index were not changed by this integration.

This remains a draft for independent re-review. Netlify UI and its current
production/preview deploys are unchanged. The known Gemini child-use restriction,
broad free-plan Build scope, real browser cookie timing, distributed quota limits,
actual Netlify header/rate enforcement and the earlier live timeout remain
release/integration risks. No live inference, software install, push, merge or
deployment occurred.

### Node version rollout verification

Set both non-secret variables in the existing Kids project's Environment variables
UI for all deploy contexts, with Builds scope (all scopes is acceptable on the
free plan). The owner reports both are now set; this was not independently
inspected. No settings were changed here.

[Netlify build dependency documentation](https://docs.netlify.com/build/configure-builds/manage-dependencies/)
says NODE_VERSION, .node-version and .nvmrc override the Dependency management
UI version. A summary displaying 24.x therefore does not prove the effective
build uses 24. This checkout has no root version files. Do not infer precedence
between conflicting version files and variables from that statement alone;
review future files for conflicts.

[Netlify Functions configuration](https://docs.netlify.com/build/functions/configuration/)
says AWS_LAMBDA_JS_RUNTIME overrides the build-derived functions runtime, must
be set through UI/CLI/API rather than TOML, and applies after redeployment.
The framework Runtime selector is unrelated.

In a future authorized credential-free preview, verify the exact reviewed commit
and deploy context, build setup's actual Node v22.x selection, the required build
command and 94-file artifact, and four discovered functions with deployed runtime
nodejs22.x using non-sensitive deployment metadata. Do not dump environment
variables or open request/conversation logs. A build version alone does not prove
the functions runtime. If metadata does not expose it, record it as unverified
rather than invoking inference or adding a public diagnostics endpoint. Existing
deploys do not change when variables are saved.

## Follow-up timing and identity review

Cookie mutations now share a named origin-wide Web Lock across cooperating tabs.
The lock covers the complete response/body, and logout performs a bounded status
reconciliation inside that lock before claiming success. Cross-tab replacement
invalidates the previous logout confirmation. Online unlock fails closed without
Web Locks; local mode remains available. BroadcastChannel remains supplemental.
If a cookie mutation times out or has an ambiguous network failure, a non-secret
boolean warning is persisted in localStorage and shared across tabs; logout
continues attempting deletion but cannot claim confirmation, and new online
unlocks stay disabled. This deliberately favors honest failure over recovery
that could race an unobserved Set-Cookie. Owner recovery requires revoking old
sessions (access-code rotation or waiting out expiry), closing pending tabs, and
then clearing this origin's site data; do not clear the warning while an old
response may still arrive. Storage unavailable also fails online unlock closed.
No credentials or conversations are stored in this marker.

Backgrounding invalidates authorization waits, ring timers and active inference,
stops speech/mic, and returns to the dialer instead of resuming a stale call.
Terminal safety guidance survives expiry/invalidation during playback, with no
mic restart. Tests model all three reported backgrounding cases, shared delayed
Set-Cookie across tabs, a network stack ignoring abort after timeout, and expiry
during distress playback.

Production inference now additionally requires trusted context.site.name exactly
`melo-kids`, context.site.url at kids.melo.ink or melo-kids.netlify.app, and the
existing exact request-host/deploy-context checks. Another project's matching
metadata is rejected before credentials. The name is pinned to the user-reported
project; verify exact platform metadata in an authorized preview before release.
A project rename fails closed and requires a reviewed update. A platform site-ID
pin would survive renames better but the verified non-secret ID is unavailable;
no new setting or guessed ID is introduced. Preview inference stays disabled.

These controls coordinate current, cooperating tabs only. Old-version tabs,
malicious clients, abrupt browser termination or a copied cookie on another
device cannot be globally revoked by stateless DELETE. A background abort cannot
retract already accepted provider work. Real browser cookie timing, coordination
support, and Netlify metadata/enforcement still require authorized validation.
No claim of durable distributed revocation or quota enforcement is made.

The silent-background regression counts every audio.speak invocation, including
callback-free dialer prompts, plus voice preparation, chimes and microphone
starts across ringing, waiting authorization, inference and distress. Background
recovery now changes screens silently and does not restart work on restore.
Final follow-up offline validation: 67 Santa/security/integration tests and
38 Code Quest tests; five-site validation, isolation audits, combined 94-file
public build, JavaScript syntax and whitespace checks.

## Queued-unlock follow-up

The 54f3f2e mock reproduction, with notifications absent and two per-tab cookie
queues sharing a Web Lock, ended with cookie authorized while tab A still
claimed logout confirmed. Serialization alone did not invalidate queued intent.

Logout now synchronously publishes a separate non-secret logout-intent tombstone
and shared mutation barrier before awaiting the lock. Unlock captures submission
state, checks it inside the Web Lock before sending, and checks it again after
the response. Unlock never writes the logout tombstone, so it cannot overwrite
a newer logout intent. Unlocks submitted before or during pending logout are
rejected; a fresh explicit unlock after logout completes can proceed. A rejected
code releases its own barrier for retry without replacing newer state.

Ready/lock-confirmed getters consult shared state, independent of notification
delivery. BroadcastChannel and storage events provide prompt UI invalidation;
missing, corrupt or unwritable storage prevents online unlock and confirmation.
A successful DELETE plus unauthorized reconciliation is still required, and
uncertain cookie writes remain blocked as previously documented. No provider
credential or conversation is stored in the barrier/tombstone.

Regressions cover queued unlocks under absent and delayed notifications, stale
confirmation after a fresh other-tab unlock, failed coordination, rejected-code
retry, and the earlier timeout/background/safety cases. The scope remains current
cooperating same-origin tabs: old code, malicious clients, browser termination,
storage clearing and cross-device cookie copies need server-side revocation or
code rotation/expiry. Real browser scheduling and storage behavior require a
separately authorized check. These client controls are not global logout.

Queued-unlock validation passed 70 Santa/security/integration tests, 38 Code Quest
tests, five-site validation, isolation audits, 94-file public build, changed-file
JavaScript syntax checks and whitespace checks.

## Pending mutation, acquisition deadline and browser receiver follow-up

Unlock must persist and read back a separate non-secret pending-mutation marker
before sending POST. Only a fully returned/parsed response permits clearing its
marker while the mutation lock is held. Abort, timeout or ambiguous network/body
failure leaves it intact. A new tab can therefore detect uncertainty even with
BroadcastChannel absent and warning-key writes failing. Reads that work while
writes throw or silently discard data do not permit unlock. Deletion attempts
remain available, but unavailable coordination or pending markers prevent a
claim of certainty. Do not clear the marker while an old request may settle.

Both logout coordination records are attempted independently. Each can express
pending logout: the intent tombstone is prefixed locking, and the mutation
barrier has phase locking. If either write fails, logout remains unconfirmed;
the surviving record blocks unlocks submitted during logout even if warning
writes and notifications also fail. Successful reconciliation transitions both
records to locked; partial completion never grants access.

The cookie queue and Web Lock acquisition have a four-second deadline separate
from request/body deadlines. The native lock request receives an AbortSignal; a
late grant is identity-guarded and cannot start an obsolete mutation. On failed
acquisition, logout attempts a separately bounded DELETE without the lock and
reports unconfirmed even if deletion succeeds. UI state changes synchronously
to pending/unconfirmed rather than leaving an unlocked message visible. Manual
Lock retains terminal distress guidance after synchronous call invalidation.

Window fetch/setTimeout/clearTimeout defaults now preserve the browser-global
receiver in OnlineAccess and CallLifecycle, including injected native functions.
The installed-Chrome test serves the actual source with synthetic localhost
responses and exercises native defaults, explicit native API inputs, request
timeouts, dial timers/cancel, native held-Web-Lock acquisition deadlines, fallback
delete and actual unlock/logout form handlers. It does not inject corrected
bindings. Chrome runs headless with a disposable profile, mock keychain and basic
password store; external traffic is denied by a local proxy/DNS rules. The test
cleans up its browser/server/profile and installs nothing. No user keychain or
system settings were changed. CI skips this browser check only when no installed
Chrome/Chromium is found; such a skip is not browser verification.

Offline validation passed 78 Santa/security/integration/browser tests and 38
Code Quest tests, five-site validation, isolation audits, syntax/whitespace
checks, and the 94-file build. Real microphone/speech, browser hidden-tab timing,
production Netlify enforcement and real late-cookie-after-abort behavior remain
unverified. The independent header-before-delayed-body diagnostic of 50e793e
used injected bindings and is not a candidate pass. Its observation that Chrome
retained a cookie after abort supports retaining the conservative uncertainty
safeguard; synthetic mocks also deliberately model ignored aborts. These controls
remain for cooperating current same-origin tabs, not cross-device revocation or
a durable shared quota. Gemini child-use eligibility remains a release blocker.
