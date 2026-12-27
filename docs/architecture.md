# Architecture

## Overview

Netlify deploys each top-level directory under `sites/` as an independent static
category project. Experiences below a category are ordinary paths in the same
deployment. There is no compile step or application server.

```text
melo.ink                 ← sites/home
kids.melo.ink            ← sites/kids
  /code-quest/           ← sites/kids/code-quest
  /languages/            ← sites/kids/languages
  /hindi/                ← sites/kids/hindi
  /portugal/             ← sites/kids/portugal
travel.melo.ink          ← sites/travel
dev.melo.ink             ← sites/dev
tools.melo.ink           ← sites/tools
```

## Kids static publishing

The Kids project builds from repository root (`/`) with Package unset. Run
`node scripts/build-kids.mjs` to copy the paths in `scripts/kids-public-files.txt`
to a clean `dist/kids`. Add new public assets to that list and adjust the
inventory test when a feature changes. Keep tests, configuration and source
documentation outside the published files.

The 72 files include the launcher, four experiences and a wildcard
`_headers` file matching the security headers in `sites/kids/netlify.toml`.
With Package unset the nested TOML does not configure this root build.
The configured functions path `netlify/kids-functions` is unused. Verify that
the preview publishes the complete static site with zero functions.

## Applications

### Code Quest

The browser loads the maze engine, block editor and level data as local ES
modules. Progress uses `melo:kids:code-quest` in local storage. Optional
read-aloud uses browser speech services.

### Word Post

`sites/kids/languages/words.js` supplies the language picker and all five
activities. Each language lists its cards in lesson order. The first value
of each card is the text spoken by the Web Speech API. For French, the app
requests `fr-FR` and lets the browser choose a voice if no exact match is
listed. Playback depends on the device’s available voices.

Quiz stamps in `melo-word-post-stamps-v1` use the locale and zero-based
lesson index (for example, `fr-FR/0`). Preserve existing locales and lesson
order when adding languages so saved stamps keep their meaning.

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
