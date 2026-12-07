# Aera website: notes for Claude

This repo is the live site for Aera (aerastudios.org), deployed by Cloudflare Pages from `main`.

## Client pitches (`for/<slug>.html`)

Jack's feedback from earlier pitches. Follow it on every pitch, including runs from the portal's "Build pitch" button.

### Match the house style
- Before building, open `for/love-and-life-ceremonies.html` (the newest approved pitch) and copy its structure:
  - a hero band in the client's main colour, with "for <Client>" above the headline and "A proposal for <first name>" top right, next to the Aera mark
  - underline tabs (not pills), one panel per idea
  - "What the film keeps"-style `split` sections with a `dl` list
  - a short `.note` under each mock-up saying what it is
  - then the offer box, "How it would work", "Would you like to talk it through?" with Book a call / Email Jack / PDF link, and the standard footer
- Use the client's colours, logo and type, but keep that layout. `for/cheena-chatti.html` is the quality bar for mock-ups.

### Never make it look AI-made
- No gradient blobs, film-grain textures, viewfinder corners, line-drawn props, pill badges, rows of three "feature" cards or fake like counts.
- No thin serif headings with gold italics and tracked caps.
- Write plainly, like a person.

### Real photos are required
- Previous pitches used real stills (Aera's own film stills, or clearly labelled example photos).
- If you can't get real, relevant photos (the client's own, Aera's own work, or stock photos marked as examples), don't publish a page with empty boxes or drawings. Build it on a `claude/` branch and tell Jack exactly what's missing.
- Aera's own stills are in `assets/img/work/`. There's no fitness or Pilates footage there.

### Use the Aera email template
- Start from `tools/pitch-email-template.html`. It's the Love & Life email: dark AERA · MEDIA STUDIO header, the preview image linking to the page, Georgia body text, a dark button "See the … mock-ups →", "Or just reply to this email. Download it as a PDF", the gold-rule signature (Jack / AERA · MEDIA STUDIO · LEEDS / email · site · instagram) and the "reply no" footer line.
- Always include a plain-text part as well.
- The voice: "I'm Jack, and I run Aera, a small photo and film studio in Leeds." One specific compliment, one clear offer, "Would you be open to a quick chat?", no prices.

### Gmail draft (through Composio)
- `GMAIL_CREATE_EMAIL_DRAFT` can't set the sender, so the draft ends up from the Gmail account's own address.
- Build the MIME message yourself, with `From: Jack Careem <jack@aerastudios.org>`, and create or update the draft with the Gmail API (`POST` or `PUT users/me/drafts`, `{"message":{"raw": ...}}`) through `COMPOSIO_PROXY_EXECUTE`.
- Check the draft's From header afterwards. Never send it.

### Preview image (`for/img/<slug>-preview.jpg`, 1200×675)
- Same layout as `for/img/love-and-life-ceremonies-preview.jpg`: the client's colour as background, "for <Client>" top left, a desktop/film frame on the left, two overlapping phones (Instagram profile and a reel or story) on the right, and one line at the bottom ("A … film, made by Aera").

### Finishing
- Print the PDF from the page with every panel showing.
- Push to `main` only when the page has real images.
- Check the three live URLs.
- POST to `/api/pitch-done` with the callback code.
- Jack's internal notes never go in the page or the email.
