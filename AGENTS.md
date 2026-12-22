# Aera website and portal: notes for coding agents (Codex, ChatGPT, Claude)

This repo is the live site for Aera (aerastudios.org), a small photo and film studio in Leeds run by Jack. The studio portal lives here too, under `portal/` with its server code in `functions/`. Read this file before every task. `CLAUDE.md` holds the house rules for client pitches; they apply to you as well, so read it before any work in `for/`.

## How changes go live
- Cloudflare Pages deploys `main` automatically, about 60 seconds after a push. There is no build step: the files at the repo root are the site.
- **Never push to `main`.** Work on a branch and open a pull request. Jack reviews it and merges. Cloudflare also builds a preview for each branch, so put the preview link in the PR if you can.
- Keep each PR to one change, with a plain-English title and description that says what a visitor or Jack will notice.

## This repo is public
- Everything committed here is world-readable, including git history. Never commit passwords, API keys, tokens, cookies, `.env` files, client contact details, money figures, or Jack's private notes.
- Never commit `aera-plan.json` or anything from the business plan or investor talks.
- Secrets live only in Cloudflare (Pages project `aera-website`, Settings, Variables). The code reads them as `env.NAME`: `PORTAL_PASSWORD`, `PORTAL_KV`, `RESEND_API_KEY`, `OPENAI_API_KEY`, `GPT_BRIDGE_TOKEN`, `ROUTINE_FIRE_TOKEN` and others. If a change needs a new one, name it in the PR and ask Jack to add it. Changing a variable needs a fresh deployment before it takes effect.
- `CLAUDE.md` and `AGENTS.md` are kept off the public site by `functions/CLAUDE.md.js` and `functions/AGENTS.md.js`. Add a matching file if you add another notes file at the root.

## Where things are
- Public pages: `*.html` at the root, shared CSS and JS in `assets/css/style.css` and `assets/js/main.js`, images in `assets/img/` (Aera's own film stills are in `assets/img/work/`).
- Generated pages: project pages come from `tools/gen_projects.py`, service pages from `tools/gen_services.py`, the team pages from `tools/gen_team.py`. Edit the generator, rerun it from the repo root, then rerun `python3 tools/seo_pass.py`. A hand edit to a generated page is lost the next time it runs.
- Client pitches: `for/<slug>.html`, preview images in `for/img/`. Follow `CLAUDE.md`.
- Portal: `portal/index.html` (one large file), `portal/assistant/`, `portal/prepro/`. Access is gated by `functions/portal/_middleware.js` (see Sign-ins below). Portal API routes are in `functions/portal/api/`, public API routes in `functions/api/`. Storage is Workers KV (`env.PORTAL_KV`).
- Portal look and menu: `portal/shell.js` holds the menu (the `MENU` list is the only place to add or move a screen), the phone bar and Find (Cmd/Ctrl K). `portal/shell.css` holds colours, type, buttons and fields; `portal/portal.css` holds each screen. Both `/portal/` and `/portal/assistant/` use the shell. The look is near-black with cream text: Cormorant Garamond headings, Inter for the rest, gold only for today, where you are, starred and important. It should feel expensive and exclusive; Jack turned down a condensed sans with whiter text. No pill buttons. Use only the five text sizes (`--t1` to `--t5`) and the soft corners in `shell.css` (`--r1` tiny controls, `--r` things you press or type in, `--r2` cards, `--r3` panels that hold cards, `--r4` windows; Jack found sharp corners boxy), the fine top-lit edge `--lit` instead of outlines, and plenty of space. Nothing you press is under 24px. The Week stays quiet: only mark what's unusual. Deletes use `removeSoon()` / `AeraShell.remove()`, which hide straight away, offer Undo and delete a few seconds later, instead of asking "are you sure". Behind every screen is the public site's slow warm background (`assets/js/backdrop.js`, with a pause switch under More), so panels use `--glass`. No photos in the portal except the team's faces on the Week. Every screen starts with one `.pagehead`: the name left, what you can do right, and new kinds of work waiting on someone go in `needsYou()` on the To do screen (`#today`).
- Every screen has an address: `#today`, `#jobs`, `#job=ID`, `#meeting=ID`, `/portal/assistant/#lead=ID`. Keep Back and refresh working when you add one.
- Call Notes (portal "Calls" tab): `portal/calls.js`, `portal/calls.css`, API in `functions/portal/api/calls/[[path]].js`. It needs a personal sign-in (the team password isn't enough), and each call is only visible to the people it's shared with. Recordings, transcripts and notes live only in KV (or R2 if `CALLS_BUCKET` is bound), never in the repo. Transcripts use OpenAI (`CALLS_TRANSCRIBE_MODEL`, default `gpt-4o-transcribe-diarize`, which OpenAI retires on 26 Feb 2027) and count towards `GPT_MONTHLY_CAP_USD`. Scheduled calls are meetings with `kind: 'call'` (plus `joinUrl`, `withName`, `callId`) in `functions/portal/api/meetings.js`, so the Calls and Meetings tabs share one list; the two tabs talk through `aera:open-call`, `aera:open-meeting` and `aera:meetings-changed` window events.
- Sign-ins: `functions/_lib/people.js`, pages in `functions/portal/_middleware.js`. Each person has their own passcode and a cookie (`aera_me`, 180 days, renewed as they use it). The middleware puts who they are in `context.data.me`; the page gets `window.AERA_ME`, which is only for display. Jack makes everyone's links (single use, 7 days) in Private, Sign-ins. The shared team password (`PORTAL_PASSWORD`) still opens the portal without a personal page until Jack switches it off there. Compass opens the portal with a 5-minute cookie made from that password, so don't remove it. Passcodes that people had for Calls are now their portal passcodes.
- Private (`#private`, Jack only): `portal/private.js`, `portal/private.css`, API in `functions/portal/api/private.js`, which refuses everyone but the owner. Hiding the menu item is not the lock: check `data.me.owner` on the server for anything added here. Owner means the person named by `PORTAL_OWNER` (default `jack`) with a passcode set from a link sent to Jack's email, never one made any other way. Roles, pay, shares and notes live only in KV (`private:team`), never in this public repo, test data included.
- If the owner's link can't be emailed: Jack adds `PORTAL_SETUP_CODE` (16 or more random characters) in Cloudflare, redeploys, opens `/portal/join#THE-CODE`, picks a passcode, then deletes the variable.
- North in Private talks to Compass from the server with a token Compass issues at `/portal-link` (kept in KV as `private:north`, never sent to the browser). `COMPASS_ORIGIN` overrides the address of Compass for testing.
- `workers/mailer/` is a separate Cloudflare Worker for email.

## Traps that have cost time before
- **Cache busting.** Pages load `style.css` and `main.js` with a `?v=YYYYMMDDx` string. If you change either file, bump that string on every page that loads it (grep for the old value), or browsers and Cloudflare keep serving the old file and the edit looks like it did nothing. Don't bump it when only HTML changed.
- `portal/index.html` is very large. Edit it with small targeted replacements, never by rewriting the whole file. After editing, check the inline script still parses (copy the script into a file and run `node --check`).
- `functions/` runs on Cloudflare Workers, not Node: use `fetch`, Web Crypto and KV, not Node built-ins or npm packages.
- After a merge, wait about 60 seconds before checking the live site, and reload with a new `?v=` on the URL.

## Style
- Write plainly, like a person. British spelling.
- No gradient blobs, film-grain textures, pill badges, rows of three feature cards, fake stats or thin serif headings with gold italics. Keep the existing look.
- No prices on the public site.
- Use real photos only (Aera's own, the client's, or stock clearly labelled as an example). Never leave empty image boxes or drawings in place of photos.

## Things you can't do from here
- Don't send emails, create Gmail drafts, post to social media or change anything in Cloudflare. Do the code part in the PR and list the rest for Jack under "Jack to do" in the PR description.
