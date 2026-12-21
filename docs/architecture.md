# Architecture

## Overview

Netlify deploys each top-level directory under `sites/` as an independent category
project. Experiences below a category are ordinary paths in the same
deployment. Kids has a public-only asset build and serverless Santa endpoints; other categories remain static.

```text
melo.ink                 ← sites/home
kids.melo.ink            ← sites/kids
  /code-quest/           ← sites/kids/code-quest
  /santa/                ← sites/kids/santa
  /hindi/                ← sites/kids/hindi
  /portugal/             ← sites/kids/portugal
travel.melo.ink          ← sites/travel
dev.melo.ink             ← sites/dev
tools.melo.ink           ← sites/tools
```

## Applications

### Code Quest

`sites/kids/code-quest/` is a self-contained static block-coding maze game with
20 directly selectable trails. `game-data.mjs` supplies levels and teaching copy;
`editor.mjs` edits and sanitizes the block tree; `engine.mjs` validates programs
and produces bounded execution traces. `app.js` renders and animates traces,
coordinates hints/navigation/Stop, and offers browser-speech read-aloud.

`storage.mjs` saves versioned drafts, completion and best scores under
`melo:kids:code-quest`, with a local backup and reset identifier. Storage failure
permits in-memory play; newer schemas are preserved rather than overwritten.
Run completion preserves a newer saved draft; concurrent same-draft edits use
the last write. No gameplay backend, account, analytics or free-text input is
used. Read-aloud still inherits browser speech-service privacy limits. The
Code Quest README documents curriculum, controls and its offline test suite.

### Call Santa

Santa uses browser TTS and offers online or optional local-model conversation.
Online inference is NOT eligible for child-directed release while its provider
is Gemini: the known under-18 restriction remains a blocker. No hardening or
parental checkbox resolves that provider restriction. No credentials or remote
settings are configured by this change.

Public UI lives in `sites/kids/santa`; server code lives outside every public
root in `netlify/kids-functions` and `netlify/kids-lib`. The production provider
adapter pins `gemini-3.5-flash-lite`, sends only text, rejects redirects, bounds
requests/responses, applies input/output checks, and returns fixed errors. It
has no automatic model/provider fallback or content logging. A native/Qwen
failure preserves the local preference. Dialogue cannot cross model changes.

A single-flight call lifecycle claims each dial attempt BEFORE authorization.
Cancel, lock, mode change and page hide invalidate its controller and timer;
ring and speech/listening callbacks recheck identity before doing work. Local
safety is evaluated immediately after transcription and before online session
checks. Reviewed distress notices end the call and remain visible even if TTS
fails or the session expires during playback; connectivity/quota failures do not suppress them.
Backgrounding cancels pending/active calls, returns to the dialer silently, and
does not restart speech or microphone capture on restore. Privacy notices clear
history; server filtering checks supplied history before provider credentials
or inference. These regex checks are not comprehensive PII/child-safety controls.

The private access code (`SANTA_ACCESS_CODE`, owner-set, 32–256 characters) signs
HttpOnly/Secure/host-only/SameSite=Strict cookies. Consent covers online calls
within ONE explicitly unlocked 30-minute session, not just one call. The cookie
is persistent until expiry unless logout succeeds; closing the browser is NOT
reliable deletion. The client does not restore consent from a cached cookie.
Consent is bound to a public non-bearer session-generation identifier. Status
must match that generation and expiry, and inference must supply the same
identifier as the signed cookie. A replacement from another tab is never
adopted. BroadcastChannel provides prompt same-origin invalidation where
available; generation checks remain authoritative if it is unavailable. Mode
change/expiry/lock clear the checkbox, history and active work.

Endpoints are separated so ordinary status polling cannot exhaust logout:

| Path | Purpose | Declared platform limit |
| --- | --- | --- |
| `/api/santa-session` POST | Unlock/explicit consent | 5/minute per IP/domain |
| `/api/santa-status` GET | Check generation/expiry | 60/minute per IP/domain |
| `/api/santa-lock` DELETE | Clear cookie; no credential read | No application rate rule |
| `/api/santa` POST | Authenticated generation | 10/minute per IP/domain |

Status requests do not enter the cookie-write queue and obsolete checks are
aborted. Every session request, including its response body, has a four-second
client deadline. Unlock/logout writes use an origin-wide Web Lock across cooperating tabs;
without Web Locks, online unlock fails closed. A stalled unlock cannot queue
logout indefinitely. Lock stops local work synchronously, publishes a cross-tab
notice, and reports success only after DELETE and an unauthorized status check
inside the mutation lock. A later cross-tab unlock invalidates that confirmation. Shared non-secret
mutation state and a separate logout-intent tombstone are checked even when
notifications are absent or delayed. Logout publishes intent before queuing;
previously queued unlocks and submissions during pending logout are rejected
inside the Web Lock. A fresh explicit unlock after completion remains possible.
Ready/confirmation getters read shared state; missing, corrupt or unwritable
coordination storage fails closed. Unlock cannot overwrite the logout tombstone.
A failed status check leaves confirmation false even if deletion succeeded.
Ambiguous cookie-write failures persist a non-secret localStorage warning:
new online unlocks stay disabled and logout cannot be confirmed. Retrying still
attempts deletion; owner recovery requires revoking old sessions, closing pending
tabs and then clearing origin site data. Ordinary failures offer retry;
no advice to close the browser is presented as deletion. Platform-wide WAF,
network and account controls can still block logout. Verify native rule/path
isolation in an authorized preview using non-sensitive metadata; offline tests
cannot prove Netlify enforcement.

Supplementary warm-process limits are 20 generations/session, 10/minute/process,
100/day/process and one concurrent inference/session/process. They are NOT a
durable shared budget and reset or multiply with process replacement/scaling.
No external service or paid dependency is required or configured. Stateless
cookies cannot revoke a stolen copy on another device before expiry without
access-code rotation or shared state. Client abort cannot retract inference
already accepted by the provider. Late cookie-header/browser abort behavior
still needs real-browser verification; client consent remains fail-closed.

Hosted unlock/status/inference require a trusted production deploy context and
the pinned trusted site name `melo-kids` and site URL at `https://kids.melo.ink`
or `https://melo-kids.netlify.app`. Approved request origins are those two hosts
and the exact immutable production deploy URL derived from trusted deploy ID.
Another production project's matching metadata is rejected. The project name
must be verified before release; renames fail closed and require review. A
stable site-ID pin is not configured because a verified ID is unavailable.
Arbitrary Origin/Host/forwarding headers and `*.netlify.app` are not trusted.
Preview/branch inference/unlock/status is disabled before credential access.
Logout only clears the caller's own cookie and requires a same-origin DELETE
with the custom header; it is not hidden behind login/status budgets. HTTP
localhost requires the custom server's private marker plus a loopback socket,
not a forged request URL. The local server binds to 127.0.0.1.

Model assets use version/revision pins; selected JS/WASM downloads have SRI.
Wllama still executes with page-origin privileges, and workers/transitive CDN
assets have not received a full supply-chain audit. Browser recognition can
send audio to its vendor BEFORE a transcript exists to screen, and browser TTS
may use remote voices. No API key is sent to browser code or model prompts.
The public build uses a reviewed exact inventory, rejects symlinks/common secret
patterns and verifies static references, manifest/icons and license files.
Heuristics cannot prove that arbitrary/encoded secrets are absent. Runtime
handlers do not log content/headers/exceptions or forward upstream error bodies.

#### Local language-model setup and removal

The Grown-ups control checks `window.LanguageModel.availability()`. If built-in
AI is available, downloadable or downloading, **Use browser AI** prepares that
browser-managed model. Otherwise, when Cache Storage, WebAssembly and
TransformStream exist, **Download local AI · 353 MB** selects Qwen2.5-0.5B-Instruct
Q4_0. The pinned weights are 352,972,352 bytes, with additional Wllama runtime
assets from jsDelivr. Wllama 2.3.7 runs single-threaded WASM with a 1,024-token
context. Selected JS/WASM files have SRI; the weights have a pinned revision and
size check, not a content hash. Do not describe the whole dependency chain as
integrity-verified or guarantee fully offline startup.

The app caches fetched Qwen weights/runtime blobs in `melo-santa-qwen-v1`, not
conversation text. A saved Qwen preference attempts cached-only startup;
missing/evicted files produce local setup failure rather than silently
redownloading or switching online. A saved native preference likewise remains
failed if the built-in model is unavailable. Storage eviction, memory/device
limits and browser support can prevent local operation.

**Use online AI** (or **Cancel & use online AI** during setup) aborts local work,
exits the Qwen engine and attempts to delete that Qwen cache. Cache deletion is
attempted, but failures are silently ignored and the UI does not confirm removal.
It does not uninstall the browser's built-in model or remove
Whisper/library-managed caches. Use browser model/site-data controls for those.
Switching modes clears conversation state and requires fresh online consent;
choosing remote mode alone does not authorize requests. **Forget saved name**
removes only the nickname, not models, the voice choice or all preferences.

#### Listening fallback and browser voices

`voice/listen.js` prefers Web Speech recognition in English (en-US). If it is
absent or encounters a supported speech-service failure, including after
recognition has started, listening falls back to a local worker. Microphone
denial/capture failure is reported rather than bypassed.
When native recognition is absent, dial preparation may preload the fallback.
It requires getUserMedia and AudioWorklet, captures audio locally and resamples
to 16 kHz for `onnx-community/whisper-tiny.en` q8 via Transformers.js 3.7.6 and
single-threaded WASM. The model revision and entry-library SRI are pinned.
The UI estimates about 65 MB extra download; no download size or browser
performance was measured in this offline review. Initial downloads need network
access. Local fallback audio stays on-device in this code; browser recognition
can instead send audio to its vendor. No Melo audio recording is persisted.

Active TTS is `sound.js`, using SpeechSynthesisUtterance for the exact reply at
pitch 0.74 and rate 0.86. The Grown-ups menu lists browser-provided English voices,
which may be remote, and refreshes on `voiceschanged`; its choice is saved by
voice name. Automatic
selection prefers familiar masculine/grandpa names and gives smaller bonuses
to local and enhanced voices. If the saved voice is absent, automatic selection
is used. **Play voice sample** tests the current choice. Availability and Santa
resemblance vary by device; some voices use remote processing. Voice preparation
discovers voices and does not download a custom voice model. Retained
`voice/santa-voice.js` and prepared clips/licenses are not wired into the active
`sound.js` TTS path. Browser speech, microphone and local-model support still
need authorized device/browser checks; downloaded text inference alone does not
make the entire experience private or offline.

For manual local setup only (not executed during offline review):
`node --env-file-if-exists=.env scripts/serve-kids.mjs`. Owner-managed credentials
are loaded only at runtime. Offline tests never load dotenv files and use fake
adapters. The earlier live timeout remains unresolved; speech/latency require
separately authorized browser checks.

### Hindi learning app

`sites/kids/hindi/index.html` loads styling and behavior from within the same
feature directory.
The script fetches local HTML fragments and JSON data and
uses `localStorage` for scores and selected speech voices. Text-to-speech uses the
browser Web Speech API.

### Portugal for kids

`sites/kids/portugal/index.html` loads React and ReactDOM UMD bundles from a CDN.
Its components and pages are plain JavaScript files attached to the browser global
scope. It uses the Web Speech API and fetches public weather data from Open-Meteo.

## Category boundaries

- `kids`: learning, games, stories, and activities designed for children.
- `travel`: public destination guides, maps, and non-sensitive travel helpers.
- `dev`: software projects, code experiments, and public agent or AI prototypes.
- `tools`: assistants, task managers, automations, and focused lifestyle utilities.

A feature uses a path inside the closest category. Add a category only when a new
durable area has multiple likely features and meaningfully different deployment or
security needs. A private family portal is not a public category; it needs real
authentication and a separate security design first.

## External services

- Netlify: five independent category projects, deploy previews, TLS, and production hosting.
- Namecheap: one apex record plus four durable category CNAME records.
- Open-Meteo: public weather data for the children's Portugal guide.
- Google Fonts and public CDNs: runtime UI dependencies.

## Security boundaries

No secret may be embedded in client code. Private values belong in local `.env.local`
files or Netlify environment variables, depending on where they are consumed.

### UI-controlled Kids deployment and old branches

Authoritative, project-specific settings are recorded in
`scripts/kids-netlify-ui.json`. No Netlify settings were changed.

| UI setting | Required value |
| --- | --- |
| Package | **Not set** |
| Base | `/` (repository root) |
| Build command | `node scripts/build-kids.mjs` |
| Publish | `dist/kids` |
| Functions | `netlify/kids-functions` |
| Build Node | UI environment variable `NODE_VERSION=22` |
| Functions Node | UI environment variable `AWS_LAMBDA_JS_RUNTIME=nodejs22.x` |
| Deploy logs | Private |

Netlify searches package, base, then root for config. Keeping package unset
with base `/` avoids selecting older nested `sites/kids/netlify.toml` files.
Those old main/Code Quest/Santa files publish `.` and have no new build command;
setting package to Kids on an old branch could therefore select the wrong
publish root. The user-reported PR #19 preview (no build, `sites/kids`, zero
functions) matches the existing UI's static settings, not this hardened build.
No logs were opened. Its metadata does not establish current production config.

After an authorized UI change, older branches lacking `scripts/build-kids.mjs`
fail the required command rather than silently publishing source. Builds and
paths resolve from root: the script is `<repo>/scripts/build-kids.mjs`, output
`<repo>/dist/kids`, backend `<repo>/netlify/kids-functions`. The nested TOML is
compatibility/reference only, not relied upon for these settings or Node version.

`sites/kids/_headers` is explicitly reviewed and copied to `dist/kids/_headers`.
It retains global nosniff, referrer and Permissions-Policy headers plus Santa's
scoped CSP/referrer rule. Function responses supply their own headers in code.
The ignored Kids TOMLs contain no redirects to port; Home's `_redirects` and
other categories are unchanged. Function paths/rate limits remain in each
handler's exported config; the UI functions directory must discover all FOUR
handlers. Any future TOML-only bundler/runtime/redirect change must be ported
explicitly or will be ignored. Actual overlapping-header/native rate-limit
behavior requires authorized preview checks (no payloads/keys in logs).

The build and CI reject a root `netlify.toml` by metadata before any secret file
could be opened. This is not absolute protection: a root TOML that replaces the
UI build command can prevent the guard from executing. Required CI/branch
protection and code review must also reject such a root config. Do not create
one to configure Kids or change other Melo projects' UI settings. The isolated
Kids review audit compares changes to the cached main merge base, not HEAD.

Free-plan scope constraint (user-reported, not inspected): `GEMINI_API_KEY` is
Production-only but available to Builds, Functions and Runtime; narrowing scopes
requires an upgrade. This change does NOT require an upgrade or claim the key
is Functions-only. Keep both the provider key and access code Production-only,
never copy them into code, TOML, GitHub Actions, command strings or client assets,
and keep logs private. The dependency-free build deliberately never reads runtime
secrets or dumps the environment. Broader scope still exposes secrets to trusted
production build code/plugins; least-privilege isolation cannot be guaranteed
on this plan. Deploy only reviewed production code. No secret/scope was read or
changed; all existing credential edits remain owner-managed and untouched.

Sources: [Netlify monorepos](https://docs.netlify.com/build/configure-builds/monorepos/),
[custom headers](https://docs.netlify.com/manage/routing/headers/).

### Integration and verification

The isolated integration is based on Code Quest PR #19 head `e784c9a`, preserving
its source and all four launcher cards/styles. Do not overwrite a launcher with
a whole branch copy. Offline checks include both suites, actual UI-handler race
tests in a mocked VM, site validation, reviewed inventory/links/headers/licenses,
syntax and the merge-base isolation audit. Generated output and dotenv files
are excluded from Git. The temporary integration worktree does not modify the
original reviewer's tree. Stop for independent re-review before submission.

Future authorization is required for any push, PR, merge, Netlify UI change or
deploy. First use a credential-free preview: confirm command/output/config,
four discovered functions, effective static headers, separate native budgets
and logout availability, local preference/voice behavior and failed online
access. Do not log credentials or conversation bodies. Resolve child-provider
eligibility before any online production enablement. Only then may an owner
configure the production gate and authorize an end-to-end synthetic adult check
from `melo.ink` through Kids to Santa. No Gemini child test or paid fallback is
authorized by this integration. Continue fixes in the isolated worktree, then
rerun offline checks and independent review.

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
