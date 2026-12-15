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

### Call Santa

At `kids.melo.ink/santa/`, children ages 3–6 can make a pretend call with a
grown-up. Type or speak a nickname, play the musical keys, then tap **Call
Santa**. Any sequence works, including no digits at all. No telephone number
is dialed. Allow the browser to use the microphone when prompted. During
the call, children reply by voice only. Santa listens after each question
and answers when the child finishes speaking. Mute pauses the call.
Say “Goodbye, Santa” or use **End call** to hang up.

Use **Grown-ups** to sample the North Pole Santa voice, switch to a device
voice, clear the remembered name, or turn on an on-device language model.
During a call, this panel also explains where the last reply came from.
Santa remembers common wishes and story details until hang-up, even in
story mode or if a model response takes too long. Both modes may download
speech models on first use. AI can make mistakes, so play together and
avoid sharing private information.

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
