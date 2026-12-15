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
the web root to test it. The page, Fredoka font, artwork and prepared lines
are self-contained. There are two ways to run the conversation model locally.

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

Only the nickname, voice choice and model preference use localStorage.
Each call gets its own `Dialogue`. It keeps the wish exchange and a short
window of recent turns, including the questions Santa actually asked.
Common toys, colors, destinations and companions also have a small
vocabulary for direct recall. This lets Santa interpret a one-word answer
and keep the subject when the language model is unavailable. Hang-up
discards the dialogue. The saved name stays out of the model prompt.

Qwen completes a short sentence starter when the topic is recognized.
While Santa speaks, the browser prepares the next prompt using the final
reply. A timeout keeps the reusable prompt cache. The browser checks the
complete response before playback and drops repeated questions. A slow,
failed or rejected response uses the current topic and last question to
choose a prepared line. **Grown-ups** shows the source of the last reply
without displaying or saving a transcript. Small models can lose track of
details or contradict themselves, and filters cannot guarantee appropriate
output. Adult supervision is important.

**Voice input.** The initial name can be typed or spoken. Calls are voice
only. Each turn starts listening after playback ends. Web Speech uses the
browser's end-of-speech signal or a pause in interim results. On browsers
without a working recognizer, a worker loads quantized
[Whisper Tiny English](https://huggingface.co/onnx-community/whisper-tiny.en)
and Transformers.js (about 65 MB combined). An AudioWorklet collects one
utterance, allowing about 1.15 seconds of quiet. The mic track stops before
local transcription. Denied permission stops input. Mute, settings and
hidden tabs pause the call. Two silent turns end it.

**Santa's voice.** The default player uses a local MP3 and cue sheet for
prepared phrases. It synthesizes names and new lines on the device with
[Kitten TTS 2 Nano](https://huggingface.co/KittenML/kitten-tts-2-nano)
and ONNX Runtime Web (about 32 MB on first use). See
[`voice/NOTICE.txt`](../sites/kids/santa/voice/NOTICE.txt) for the blend.
Unfamiliar names or slow setup can use “my little friend” for the greeting.
Browser speech synthesis covers new replies when the custom voice is
unavailable. A grown-up can also select a device voice.

Speech model files come from Hugging Face and jsDelivr. Melo does not save
mic audio or personalized speech. Browser speech services may send audio or
text to their provider. Try **Grown-ups** → **Play voice sample**, grant
and deny microphone access, and check automatic turn-taking and hang-up
on actual phones before release.

Run `node --test scripts/santa.test.mjs` for conversation, model and voice checks.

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
