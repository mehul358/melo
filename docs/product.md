# Product

## Audience

The site is a public personal hub. It offers learning and imaginative play for
children, with areas for travel, software, and utility projects.

## Product principles

- Make every experience usable without an account when practical.
- Favor clear, playful, touch-friendly interfaces.
- Keep pages fast and dependable on mobile devices.
- Use audio, maps, games, and shared state only when they add clear value.
- Protect family data and avoid collecting unnecessary personal information.
- Keep the deployment and maintenance burden low.

## Current experiences

### Code Quest

At `kids.melo.ink/code-quest/`, early readers build block programs to guide Pip
through 20 maze trails. Tap or use the keyboard to add movement, turns, loops
and path conditions. Every trail is directly selectable; stars reward shorter
programs without gating progression. Progressive hints, reference programs,
Stop, Undo and optional read-aloud support short play sessions.

Draft programs and progress are saved in this browser, with a local backup;
blocked storage falls back to in-memory play. Code Quest has no accounts,
analytics, remote gameplay API or free-text personal-data entry. Read-aloud uses
browser speech, whose processing depends on the selected browser voice.

### Call Santa

Online child-directed launch remains blocked by Gemini's under-18 restriction.
The behavior below describes the implementation, not release approval.

At `kids.melo.ink/santa/`, children ages 3–6 can make a pretend call with a
grown-up. Type or speak a nickname, play the musical keys, then tap **Call
Santa**. Any sequence works, including no digits at all. No telephone number
is dialed. Allow the browser to use the microphone when prompted. During
the call, children reply by voice only. Santa listens after each question
and answers when the child finishes speaking. Mute pauses the call.
Say “Goodbye, Santa” or use **End call** to hang up.

Online calls require a grown-up’s private access code, with explicit online-text consent and a 30-minute browser
session. Mode changes start a fresh conversation; detected sensitive turns use
a reviewed notice without contacting the model. This is not verified parental consent.

Santa uses Google Gemini for live replies by default and browser text-to-speech with a
warm, lower pitch. Online calls send conversation text to Google Gemini.
Free-tier content may be used by Google to improve its products. Use
**Grown-ups** to select a device voice, clear the saved nickname, or download
an optional on-device language model. There are no scripted conversation
answers apart from reviewed safety/privacy notices; connection failures show a retry control. Local AI keeps model
inference on the device, while browser speech services may still process
speech online. The local-model control prefers the browser's built-in AI when
available; otherwise it offers a roughly 353 MB Qwen download plus runtime
assets. A separate Whisper speech fallback may download about 65 MB more (the
UI estimate). **Use online AI** cancels local setup/inference and attempts to
remove Melo's Qwen cache; deletion failures are silently ignored. It does not
remove browser-managed models or Whisper caches or grant online consent. **Forget saved name** clears the nickname, not models
or all preferences. The voice menu and sample use browser-provided English voices, which may
be remote; a Santa-like voice is device-dependent. AI can make mistakes: play
together and avoid private details. Backgrounding ends pending/active calls
silently; terminal distress guidance remains visible.

### Hindi

Interactive lessons, stories, quizzes, packing and observation games, and Hindi/
English speech playback. Progress is local to the browser.

### Portugal for kids

A playful guide to places, language, food, animals, history, packing, songs, quizzes,
and memory games, with weather and speech features.

## Public categories

- **Kids:** playful learning, games, and activities.
- **Travel:** public guides, maps, and travel helpers without personal trip data.
- **Dev:** hobby software, experiments, and public AI or agent prototypes.
- **Tools:** assistants, task managers, automations, and lifestyle utilities.

The categories are intentionally broad so most new projects become pages rather
than new subdomains. Private family tools remain outside the public site until they
have an appropriate authentication and data-protection design.

## Out of scope by default

Do not add authentication, a new backend, a database abstraction, analytics, or a
JavaScript build framework unless a concrete feature requires it.
