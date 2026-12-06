# Workshop rules

This project is a blank gift. Each task asks you to turn it into ONE small, working web app made for ONE specific person, described in the task. The person will open it as a present, so it has to work the first time and feel made for them.

## What to build

- One single-page tool with one clear job, taken from the brief in the task. Not a greeting card, not a landing page: something they can use (log, track, count, look up, plan, practise, remember, play).
- Use the details in the brief (their name, the people and things they love, the small daily problem) in the copy, the examples and the defaults. Do not invent private facts that are not in the brief.
- Seed it with 2–4 realistic example entries drawn from the brief so it is never empty on first open, and make them easy to clear.
- It must work on a phone (360px wide) and on a laptop.

## Files

- Edit ONLY: `app/app.js`, `app/app.css`, `gift.json`, and the `<main id="app">` element in `index.html`.
- Never edit anything in `shell/`, never edit `netlify.toml`, never add a build step, `package.json`, dependencies or new folders.
- `gift.json` must stay valid JSON with these keys: `title` (2–5 words, the app's name), `recipient` (first name), `from` (giver's first name), `accent` (one hex colour that suits the person), `summary` (one sentence: what the app does for them).

## How to build it

- Plain modern JavaScript as an ES module (`app/app.js` is loaded with `type="module"`). No frameworks, no libraries, no CDN links, no external fonts, images or scripts. Use inline SVG for any icon or illustration.
- Use the design kit already loaded from `shell/`: CSS variables in `shell/tokens.css` (spacing, type, radius, `--accent`) and ready classes in `shell/kit.css` (`.stack`, `.row`, `.card`, `.btn`, `.btn-primary`, `.btn-quiet`, `.field`, `.input`, `.list`, `.chip`, `.stat`, `.empty`, `.toast`). Add your own styles in `app/app.css`; keep them consistent with the kit.
- Save data with the helper from `shell/shell.js`: `import { store } from "../shell/shell.js"` then `store.get(key, fallback)` / `store.set(key, value)` (JSON, localStorage). No accounts, no network requests, no `fetch` to anything.
- Accessibility: real `<button>` and `<label>` elements, visible focus, text at least 16px, colour contrast that reads in daylight, respect `prefers-reduced-motion`.
- Put anything the person types into the page with `textContent` or DOM methods, never `innerHTML` (static markup you write yourself is fine).
- Keep `app/app.js` under about 400 lines. Clear, small functions; no dead code.

## Changes later

The person who receives the app may ask for changes in plain words ("make the text bigger", "add my sister's birthday"). Apply exactly what they ask within these same rules, keep their existing data compatible (do not rename storage keys), and keep everything else as it is.

## Never

Collect personal data, link to outside sites, show ads, add tracking, include anything unkind, scary, adult or political, or impersonate a real company or product. If the brief asks for any of that, build the kindest safe version of the idea instead.

## When you finish

Check once that `index.html` loads `app/app.js` without errors in your head-read of the code, then stop. Your final message is one or two sentences describing what the app does for the person.
