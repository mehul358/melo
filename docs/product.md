# Product

## Audience

The site is a public personal hub. Its current experiences are designed primarily
for children learning coding, Hindi and geography, with durable areas ready
for public travel, software, and utility projects.

## Product principles

- Make every experience usable without an account when practical.
- Favor clear, playful, touch-friendly interfaces.
- Keep pages fast and dependable on mobile devices.
- Use audio, maps, games, and shared state only when they add clear value.
- Protect family data and avoid collecting unnecessary personal information.
- Keep the deployment and maintenance burden low.

## Current experiences

### Code Quest

At `kids.melo.ink/code-quest/`, children guide Pip through 20 selectable mazes
using movement, loops and path conditions. Hints, read-aloud and replay help
children try different solutions. The browser saves drafts and stars locally
and keeps progress in memory if storage is unavailable.

### Word Post

At `kids.melo.ink/languages/`, children learn greetings, animals, and fruit in
seven languages. Hindi, Spanish, Brazilian Portuguese, Mandarin Chinese,
Japanese, Korean, and French each have 12 cards across three lessons.

Choose a language and lesson from the toolbar. The sidebar opens postcards,
word quizzes, picture hunts, listening games, and memory pairs. Select
**French · Français** and tap **Hear it** to hear a French word using the
device’s speech service. The first time a child completes a word quiz for a
language and lesson, the browser saves a stamp. Children can collect 21 in all.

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
