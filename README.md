# Melo

Melo is a monorepo of small static experiences organized into a few durable
category sites:

| Category | Source | Production URL |
| --- | --- | --- |
| Home | `sites/home` | [melo.ink](https://melo.ink) |
| Kids | `sites/kids` | [kids.melo.ink](https://kids.melo.ink) |
| Travel | `sites/travel` | [travel.melo.ink](https://travel.melo.ink) |
| Dev | `sites/dev` | [dev.melo.ink](https://dev.melo.ink) |
| Tools | `sites/tools` | [tools.melo.ink](https://tools.melo.ink) |

Each top-level directory under `sites/` is one self-contained Netlify deployment.
Individual experiences are pages below their category, such as
`sites/kids/hindi` → `kids.melo.ink/hindi/`. Adding another experience normally
requires only a new folder and a card on the category page—not another Netlify
project, certificate, or DNS record.

## Local development

Serve the site you are changing as the web root. For example:

```bash
python3 -m http.server 8888 --directory sites/kids
```

Then open `http://localhost:8888`. Do not open the HTML files directly because
some sites fetch HTML fragments and JSON at runtime.

Validate the entire repository with:

```bash
node scripts/validate-sites.mjs
```

### Call Santa

Run `node --env-file-if-exists=.env scripts/serve-kids.mjs` with a server-side
`GEMINI_API_KEY` and a new private `SANTA_ACCESS_CODE` (32–256 characters)
in `.env`, then open [Call Santa](http://localhost:8888/santa/).
Use an eligible **unbilled** Google AI Studio project; keep billing disabled.
The server pins `gemini-3.5-flash-lite`; credential setup remains manual.
Run `node --test scripts/santa*.test.mjs scripts/kids-integration.test.mjs scripts/kids-call-races.test.mjs` for offline tests (no live requests).
An adult explicitly consents to online calls in **Grown-ups** for one signed
30-minute session. Lock failures are retriable; closing the browser is not
reliable cookie deletion.
The known Gemini under-18 restriction remains a release blocker.
Kids must publish the allowlisted `dist/kids` build, not the repository or source
folder; see the exact Netlify settings and limitations in the architecture guide.
The **Grown-ups** panel controls on-device AI and speech. See
[architecture](docs/architecture.md#call-santa) for model downloads, privacy
and testing.

## Deployment

Each category is a separate Netlify project connected to this repository. A push
to `main` deploys the affected category from its corresponding `sites/<category>`
publish directory (Kids instead publishes its reviewed `dist/kids` build).
Keep Kids Package unset and configure the root-based command/publish/functions
paths in its UI, as documented in the architecture guide. The home site owns the apex domain and keeps redirects from
the original path-based URLs.

## Add another experience

1. Pick the closest category: `kids`, `travel`, `dev`, or `tools`.
2. Add a self-contained `sites/<category>/<slug>` directory.
3. Add a card to that category's `index.html` and update relevant documentation.
4. Run `node scripts/validate-sites.mjs` and test with the category directory as
   the local web root.

Create a new category subdomain only when several planned experiences do not fit
any existing category. Public Melo pages must never contain private family data,
credentials, reservations, or account-connected information without real access
control.

See `AGENTS.md` and `docs/architecture.md` for implementation details.
