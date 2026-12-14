# Architecture

## Overview

Netlify deploys each top-level directory under `sites/` as an independent static
category project. Experiences below a category are ordinary paths in the same
deployment. There is no compile step or application server.

```text
melo.ink                 ← sites/home
kids.melo.ink            ← sites/kids
  /santa/                ← sites/kids/santa
  /hindi/                ← sites/kids/hindi
  /portugal/             ← sites/kids/portugal
travel.melo.ink          ← sites/travel
dev.melo.ink             ← sites/dev
tools.melo.ink           ← sites/tools
```

## Applications

### Call Santa

`sites/kids/santa/` runs over HTTPS or localhost. There is no phone connection,
model API key, inference server or per-turn API charge. Serve `sites/kids` as
the web root to test it. The core page, Fredoka font, artwork and story mode
are self-contained. The model has two local paths:

- If the browser reports its built-in Prompt API model is ready, the page uses
  it. A first download requires a user action under **Grown-ups**. Availability
  depends on the device and browser.
- Without the built-in model, a grown-up can download the quantized
  [Qwen2.5 0.5B Instruct model](https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF)
  (Apache 2.0, about 353 MB) and the [wllama](https://github.com/ngxson/wllama)
  WebAssembly runtime (MIT) from Hugging Face and jsDelivr. These hosts receive
  ordinary asset requests. The pinned files are cached on this origin. Allow
  enough free memory and storage. Removing the download switches to story
  mode. The browser may evict the cache.

Only the nickname, voice choice and model preference use localStorage. The
conversation stays in memory for the call. The model receives a bounded
history without the saved name. Local checks redirect sensitive topics and
screen generated replies. A failed, slow or rejected turn uses a prepared
response. Filters cannot guarantee appropriate output. Adult supervision is
important.

Browser speech recognition starts after a microphone prompt. The browser or
OS may send audio or speech synthesis text to its own service. Melo does not
save audio. Use typing and mute for text-only play. Microphone and voice
availability vary, especially on mobile. Test with actual device voices and
permissions before public release.

Run `node --test scripts/santa.test.mjs` for conversation and model checks.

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
