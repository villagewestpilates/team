# Village West Team App: project handoff

Last updated: 2026-12-20.

Read this first, then open the tracker (the private Asana project named "Village West Team App"). The whole-system view (owner's guide, architecture diagrams, inventory, costs, the December 2026 audit, the monthly review plan and the Studio Today feed contract) is in the private repository `villagewestpilates/team-server` under `docs/`. This file holds what is true about the product and how it is built. The tracker holds what is outstanding. `CLAUDE.md` at the repository root holds how to work with the owner.

This repository is public. Nothing here names team members, and no emails, phone numbers, tokens, or Sheet contents belong in it.

## 1. What this is

An internal team app for Village West, a boutique Pilates studio growing into a wider group (Pilates, Athletic Club, Wellness Collaborative). Leadership posts updates, each team member marks them as read, and the app holds resources and contact shortcuts. About 13 people will use it.

The owner is not technical and manages everything from an iPhone. See `CLAUDE.md` for how to communicate and when to ask.

## 2. Status

- **Live and working:** everything in section 5. The owner is the only real user so far. Nothing has been sent to the team.
- **Email and notifications are Live** since 2026-12-29, on the owner's explicit yes. The switch is the owner's decision. Never change it without one.
- **Not written yet, on purpose:** the admin guide, the team guide, and the message that sends the team their links. The owner will say when.
- **Design is no longer parked (2026-12-15).** The owner chose a stationery feel: warm paper, ivory cards with a fine inset border, serif titles (Newsreader, free license, in `fonts/`), small tracked capitals for labels. Step one is the block at the end of `app.css` headed "The stationery look". It changes colours and type everywhere and the Home banner wording. Steps two to four followed the same day, each a block at the end of `app.css`: open post lists with bold for unread, the inside of a post (one quiet byline, a larger short opening paragraph), and the centred Home greeting. Step five is the Text the studio button (icon only, lower right on Home and beside the sentence in posts that say "text the studio" or "text us"; the number comes from the primary entry in the Contact list). Decisions from the first day of beta, 2026-12-15 and 16: posting is separate from Edit mode (New post, drafts and your own post's pencil always show for anyone who can post); the role alone decides who can post, and the app fills the server's tools field from the role on save; a post that only needs reading is not called a task and "needs your read" is never used; emails put the studio's words first and the author's post in a box labelled with their name; the note under Mark as read ends "Still reading? It'll stay on your list." The first beta tester got her link on 2026-12-15 and uses Android, which had never been tested. The preview at `/lab/look/` shows the target. Brand fonts Aestetico and Bradford are not used: no license. Older note follows. 
- **Design was parked.** An independent audit was done on 2026-11-25 and three visual directions were mocked up. The owner chose to settle functionality first. The mock-ups and the audit findings are in the tracker.

## 3. Architecture

A standard Apps Script web page failed for anyone signed in to more than one Google account, which is most of this team. So the screen lives outside Google and talks to Apps Script as a JSON service.

- **Front end (this repo, root):** a static site on GitHub Pages at https://team.villagewestpilates.com (CNAME file, Enforce HTTPS on, DNS at Squarespace). Hand-written HTML, CSS, and JavaScript. No framework, no build step, no CDN. Files: `index.html`, `app.js`, `app.css`, `icons.js` (Lucide 0.460.0, inlined), `sw.js` (notifications only), `fonts/` (Inter, self-hosted), `icons/`, `brand/wordmark.png`, `manifest.webmanifest`, `version.json`.
- **Server:** one Google Apps Script project owned by the studio's main Google account. Script ID `1XU3DPukvbnu6bSOFzlNia8JqbjE1758htPSs95kpCALfCt7FbPIgyHN7`. The source (`Code.js`, `appsscript.json`) is kept in the private repository `villagewestpilates/team-server` under `src/`, because its starter data contains private details. Apps Script is the live copy; the private repository is the backup and the place to edit.
- **Production deployment ID, never create another:** `AKfycbz7i8unoDEf_x9vOwhwvel71qbyrDs0QVSsQWK7Gm33_LzL9L3EVv3RS_AEXhrVUKMJjQ` (at version 20 as of 2026-12-17, when the clearer post emails went out; the live project matched the private repository's main before that push). Every personal link depends on this address and on the site address. Neither may change.
- **Database:** a Google Sheet, "VWP Team App Data", private to the owning account. Tabs: Posts, Team, Reads, Views, Categories, Resources, Settings, Photos, EmailLog, Push. Rows are never deleted. Columns named Archived, Deactivated, and Voided keep history.
- **Scopes:** spreadsheets, send-mail, external requests (for phone notifications), read-only Drive (Studio Today, since 2026-12-17), and `drive.file` (bulletin replies, v68: only files the app itself made). `dev/appsscript.reference.json` mirrors the server's manifest. Adding a scope means the owner must approve it. Do it in this order so the app never pauses: push the code, have the owner run `authorize` in the editor and tap Allow, and only then update the deployment.

### How the server works
- `doPost` takes text/plain JSON `{action, k, ...}` and returns JSON. `route_` checks the token on every call, then runs the function in `ACTIONS`.
- `ensureSeeded_()` runs migrations automatically on the first request after a deploy, gated by Script Property `SEED_VERSION` (now 12). Bump the number whenever `TABS` gains a tab or column.
- `TABS` defines the Sheet columns. `ensureTabs_` adds missing tabs and columns without touching data.
- Helpers: `table_`, `appendRows_`, `updateRow_`, `withLock_`, `cell_` (stops text being read as a formula).
- All email goes through `sendMail_`, the only caller of MailApp. All phone notifications go through `sendPush_`. The only other callers of UrlFetchApp are the bulletin replies, which talk to Drive.
- Phone notifications are standard Web Push with no content in them. The signing key pair is made on first use and kept in Script Properties. Apps Script has no built-in for the signature, so `Code.js` carries its own (checked against Node's cryptography in the tests). BigInt literals such as `1n` are rejected by the Apps Script uploader; use `BigInt(1)`.

### How the front end works
- `index.html` fetches `version.json` uncached, then loads `app.css`, `icons.js`, and `app.js` with that number. **Bump `version.json` on every publish.** Do not add static script or stylesheet tags back.
- One boot call loads everything. The last response is cached on the phone so the app paints instantly, then refreshes quietly.
- Screens are tracked after the `#`. The `?k=` token stays in the address so a home screen icon keeps working. The app always opens on Home, except an email link with `&p=POSTID`.
- The manifest has no `start_url` on purpose, so the saved icon keeps the person's own link.
- `sw.js` shows notifications and opens the app when one is tapped. It must never intercept page loads or cache anything.

## 4. Access model

- **Personal links, no passwords.** Each person has a random 32-character token. Their link is the site address plus `?k=TOKEN`. The token is sent in the request body, never in the Apps Script address. Deactivating a person or issuing a new link takes effect immediately.
- **Role decides what someone can SEE:** Admin (everything, including Admins-only resources), Poster, Team member. The Apprentices group is separate and controls some resources and post audiences.
- **"Editing tools" decides what someone can DO.** It is a per-person switch (Team column `EditTools`). Only people with it can post, edit, see read counts, or manage the team. It is on for the owner and the studio manager only, by the owner's choice.
- **Edit mode** is a per-phone switch in Settings, only shown to people with editing tools. It is off by default so they see the app the way the team does.
- The server enforces all of this. The UI switches are convenience, not security. This was reviewed on 2026-11-25.

## 5. What is built

- **Home:** official wordmark top and center with a Beta tag above it, then the day in small capitals and a centred serif greeting with the first name in italics (the time-of-day icon and the clock were removed on 2026-12-15). "N posts to read" banner (only with two or more), unread cards, "Good to know", "Already read". What Home shows when someone is caught up is an open question with the owner.
- **Reading:** opening a post never marks it read. Only the "Mark as read" button does, and it cannot be undone by the reader. The app waits for the server to save the read before moving on, and says so at the button if it did not save. Longer posts hold the button for three seconds. Swipe sideways or use the bottom Back button to leave.
- **Bulletins:** one compact list, pinned group first, search, filters by category and unread.
- **Posting:** title, text (bold and bullets), photo, category, audience (everyone, apprentices, selected people), needs-read switch, read-by date (a past date is refused), pin, custom button wording, two link buttons, event date for promotions, "posted by" for admins, and "Don't notify people about this post". Drafts with saved times. Scheduled posts in studio time. A review step before anything goes out. Editing asks "small fix or real change?"; a real change resets reads and notifies again.
- **Who has read:** Read, Opened but not marked, Not opened, with last visit and nudges.
- **Notifying people:** new post, real change, nudge, and personal link. One switch, Off, Test, or Live, covers email and phone notifications. In Live, people who turned notifications on get a notification and everyone else gets an email. A phone that has gone away is retired and email takes over.
- **Phone notifications:** a switch in Settings, per phone. On iPhone the app must be opened from its Home Screen icon. Verified on a real iPhone on 2026-11-26. Not yet tested on Android.
- **Resources:** searchable sections managed in the app. Each can have a one-line description and hidden search words. Entries without a link are hidden from the team.
- **Contact:** the studio line (Settings tab, admins edit it in the app) and the Team Directory. See v69.
- **Settings (fifth tab, everyone):** text size (Standard, Large, Largest), notifications, home screen tips, who you are signed in as. People with editing tools also get Edit mode, and Admins with tools get a Team view: add or edit people, links, deactivate, Beta switch, email and notifications mode, categories.

## 6. Decisions the owner has made (do not undo without asking)

- Wording: "read", "Open and read", "Mark as read". Never "sign", "sign off", or "confirm". The note under the button reads "This tells the studio you've read it."
- Four categories to start: Announcements, Policies, Schedule, Promotions & Events.
- No emoji, no em dashes, warm plain voice.
- Soft gray page with white cards.
- The "VILLAGE WEST" wordmark without "PILATES", because the brand is growing into a wider umbrella.
- Home screen icon: sage V and TEAM on white with a sage border.
- No initial bubble beside the name. Read status shown apart from the author's name.
- Swipe to go back is preferred over a top-left arrow.
- Photos on a post are stored inside the Sheet, to avoid a Drive permission. Photos and videos people send as replies are not: see v68.
- Bulletins as compact rows.
- Phone notifications over text messages. A texting service and Arketa's text broadcasts were considered and kept only as fallbacks.
- Functionality before visual design.
- Approvals follow `CLAUDE.md`: before launch Claude merges its own pull requests once checks pass, except for the cases listed there.

## 7. Approaches tried and rejected

- **Apps Script HtmlService front end:** fails with multiple Google accounts. Do not go back to it.
- **Asking people to use a private window:** breaks the home screen icon and email links.
- **Fading or sliding whole screens in:** made text appear to resize on iPhone. Screens now appear in place under a brief veil.
- **A floating Edit mode switch:** covered content. It lives in Settings.
- **Scheduling inside the form:** hard to find. It starts from the review step.
- **Showing a post as read before the server saved it:** a read could be lost on a weak signal while the person believed it counted.
- **Free email-to-text for notifications:** carriers have been shutting it down.

## 8. Tests

Checks run by themselves on every pull request (GitHub Actions: browser checks in this repository, every check in `team-server`, which pulls the tests from the same-named branch here or `main`). To run them by hand, use `bash tools/all.sh <output folder>` from a scratch folder laid out as `site/` (a copy of this repo's root), `tools/` (a copy of `dev/tools`), and `src/` (the server code from the private repository). Playwright with Chromium is needed. Without `src/`, `all.sh` skips the server checks and says so.

**Version 61: six redundancy cuts (owner approved 2026-12-18).** Each of these said something the app already said elsewhere. Do not bring them back without the owner asking. (1) Settings no longer has a "Something not working? Text the studio" link; the Contact tab covers it. (2) Home no longer has the "N unread updates / Read updates" banner; the unread cards are the list, and opening any of them starts the read-in-a-row flow. The `.todo` styles and the `data-start` handler are now unused. (3) Inside a post, "X of Y to read" shows only when there is more than one. (4) The line under Mark as read shows until someone has marked their first post on that phone (`vwp.readnote` in local storage); the empty `#readnote` element stays because it carries "Saving" and error messages. (5) Bulletins rows no longer show a "Read" checkmark; bold means unread. (6) A Resources search with no results keeps the sentence and Show everything, with no separate text link. Kept on purpose: Home shortcuts that also appear in Resources, the Bulletins tab number and Unread filter, and the text button inside a post.

As of 2026-12-20, 697 checks pass on the audit branch (browser 455, server 232, freshness rule 10). Earlier: 672 on 2026-12-18. The co-teaching, progress and watch list screens are not yet walked by `reading.js`.

- **Browser checks, 393:** Chromium at phone width against a faked server, with the clock fixed at 2026-11-25 so dates never go stale. They cover layout, flows, wording, error states, the notification switch, and the contact editor. `reading.js` walks every screen and pop-up at 320, 375 and 390 wide, at Standard and Largest text, and measures text and placeholder contrast, the edges of inputs and switches, pop-ups cut off by the screen, tab names wrapping, sideways scroll, and words split mid-word. The phone's notification system is faked.
- **Server checks, 131:** the real `Code.js` run in Node against an in-memory Sheet, a pretend mail service, and a pretend notification service (`server_test.js`, `server_test_email.js`, `server_test_push.js`, `server_test_backup.js`). They cover permissions, audiences, drafts, scheduling, who gets emailed or notified in each mode, and the notification signature.
- **Live checks:** scripts named `live*.js` that hit the real deployment as the Test Person. Run by hand, and several are stale.

Limits to be honest about: no Safari or WebKit, no VoiceOver, no continuous integration, no visual regression, no automated accessibility scan in the suite, and no Android device. The owner's iPhone is the only real device used so far.

## 9. Known gaps and risks

The tracker is the full list. The ones that shape how to work:

- **No separate test environment.** One Sheet, one deployment. Live tests use a "Test Person" row that is hidden from counts and never emailed. Design experiments use separate pages with made-up data.
- **Weekly backup of the Sheet,** live since 2026-11-30. About once a week the first request to the server makes a full private copy in the same Drive, named "VWP Team App Data backup" plus the date (`backupIfDue_` in the server code). No timer and no extra Google permission. A failed copy is logged and tried again a day later. Old copies are not removed automatically, because that would need a Drive permission. The first copy was confirmed in Drive on the day it went live.
- **The Test Person is an Admin with editing tools,** and an admin's view includes every person's link. It was deactivated on 2026-11-28. The app hides it from the Team view, so it is switched on or off in the data Sheet: Team tab, the Deactivated cell in its row.
- **The owner issued themselves a new link** on 2026-11-28, because an early one appeared in a screenshot. The old one no longer works.
- **Editing a post overwrites its text.** After a "real change" there is no record of the wording people originally read.
- **The Views tab logs every app open per person.** The owner has not yet decided whether that is wanted.
- **The old Studio Today web page is still live** (checked 2026-12-20), open to anyone with its shared passcode, and shows client first names on private sessions. Turning it off is waiting on the owner. An unused "Untitled project" Apps Script from 2026-12-10 is also in the owner's Drive.
- **Studio Today freshness (2026-12-20, not yet live):** the screen says "This schedule may be out of date" when the newest file is older than the last run that should have landed, and the server emails the studio address once per outage. Run times live in `ST_RUNS` (app) and `STALE_DAY_` (server); change both when the feed's schedule changes.
- **A dead one-time endpoint (`claimTest`)** is still in the server code. It answers without a token but is locked after first use.
- **Scheduled-post notices** go out the next time anyone opens the app after the scheduled time.
- **Accessibility:** not yet usable with VoiceOver, the Largest text size breaks some layouts, and the app ignores the iPhone's own text size. Findings are in the tracker and are meant to be fixed with the redesign.
- **Repository history was rewritten on 2026-11-25** to remove personal phone numbers and team members' names. A copy of the old history is in the private repository on the branch `archive/team-history-before-scrub`. GitHub Support was asked to clear the old copies held by pull requests 1 to 3. Never merge or push anything based on a clone from before that date.
- **Before launch:** the linked Drive files are all Restricted, some resources have no link, and the written guides are not done.

## 10. Other things in the owner's Google and GitHub accounts

- `villagewestpilates/team-server` (private): server code under `src/`, and audit docs under `docs/`.
- The notification trial was retired on 2026-12-20 with the owner's approval: `/lab/push/` here and `push-test/` in the server repo were removed. Its Apps Script project is left for the owner to trash in Drive. If notifications come back, start from the git history.
- The old standalone Studio Today Apps Script page was set to "Only myself" on 2026-12-20 (same address, reversible in its deployment settings).
- A private page with the three design directions. The link is in the tracker.

## 11. Setting up a new cloud session

1. Start it with this repository selected. For server work, also add `villagewestpilates/team-server` with permission to push.
2. For read-only work, nothing else is needed.
3. To change the live server, install clasp in a scratch folder outside any repository: `npm i @google/clasp@3.4.1`. Sign in with `NODE_USE_ENV_PROXY=1 npx clasp login --no-localhost`, or with a small script that keeps the PKCE verifier in a file so the link still works if the session pauses while the owner is signing in. The owner taps the link, picks the studio's main account in Google's chooser, and pastes back the "localhost" address their browser lands on. A private window is not needed for this.
4. **The sign-in expires within hours.** Expect to sign in again each working day, and check before promising the owner a quick update.
5. If a Google link opens as the wrong account for the owner, give them the same link with `/u/2/` after the host, or the account number their last sign-in showed as `authuser`.
6. Before changing the live project, pull it and confirm it matches the private repository. Then `clasp push --force`, then `clasp update-deployment <production id> -d "Production"`. Use clasp 3.x command names only. Afterward, post a request with a made-up token and confirm the reply is `{"ok":false,"code":"auth"}`.
7. Live tests need the Test Person, which is deactivated. Ask the owner first. They would set its Deactivated cell back to FALSE in the Team tab of the data Sheet and copy its token from the Token cell in the same row (the app's Team view does not show the Test Person). Keep the token outside every repository. Never use a real person's token.
8. Browser tests need the proxy bypassed for localhost and Edit mode switched on first (`localStorage vwp.edit = 1`); the scripts in `dev/tools` already do this.
9. Commit as `Claude <noreply@anthropic.com>`. Work on the session's own branch and send changes to the owner as a pull request. Restart that branch from the latest `main` after each merge.

## 12. Environment notes for cloud sessions

- The network allows the Apps Script hosts and the app's own address. Google, GitHub, and Apple documentation sites are blocked, so research on them comes from search summaries unless the owner widens the environment.
- Connected services include Asana (the tracker), Google Drive, Gmail, Calendar, the studio's booking system, and Canva.
- Claude Code Projects is available on the owner's account and has not been adopted yet.
- A Mac can be attached but has not been needed. The owner's iPhone is the real-device test.

## Text size and zoom (2026-12-09)

Text size uses CSS `zoom` on the page. Sizes based on the screen (`vh`, `vw`) do not grow with zoom, which used to push pop-ups off the top of the screen at Largest. `applySize()` in `app.js` now also sets `--z` (the zoom number) and `data-z` (`standard`, `large`, `largest`) on the page, and the styles divide screen-based sizes by `--z`. Any new rule that uses `vh` or `vw` must do the same. Inputs, the search box and the off switch carry a mid-grey edge (`--edge`) so they can be seen without relying on their fill. Checked in Chromium only: Safari on a real iPhone has not been checked by Claude, and following the iPhone's own text size setting is not built.

## Screen readers (2026-12-09)

- The app area is no longer a live region, so the whole screen is not re-read on every change. Toasts and the notification hint still announce themselves.
- `render()` tracks which screen is showing. A new screen moves focus to its first heading (Home has a hidden one). Redrawing the same screen puts focus back on the button that was just used, and never touches typing fields.
- Pop-ups and the photo viewer go through `modalOn()` and `modalOff()`: focus moves inside, the screen behind is marked `inert`, Escape closes, and focus returns to what opened it. A `MutationObserver` unlocks the screen if a pop-up is ever removed another way. Any new pop-up must use `sheet()` or call these two.
- Post cards and the to-read banner are plain containers with a real button inside. Do not put `role="button"` on a container that holds a button.
- `voiceover.js` checks all of this in Chromium. None of it has been heard through VoiceOver on a real iPhone.

## New post form (owner decision, 2026-12-16)

Every post is marked read: the app always sends `needsRead: true` and the form has no switch for it. Read by shows on every post, is filled in three days out, and is required for a post that is not out yet. The per-post button wording box is gone (the server field stays, unused by the form). Scheduling is a Right away / Schedule it choice on the form, not a button on the review step. The server still accepts `needsRead: false`; nothing in the app sends it.

## Studio Today inside the app (owner decision, 2026-12-17)

Studio Today (the week's schedule, both rooms) used to be its own Google page, a separate Apps Script project in the owner's account. Google will not open such a page on a phone signed in to more than one Google account, which the first beta tester hit. The owner asked for it to live inside the app.

- **App:** a `today` screen (`#/today`), opened from Resources. The server marks the Resources entry that pointed at the old page with `screen: 'today'`, and the app draws a button for it instead of a link. The screen is built with DOM calls, never HTML strings, because the schedule file holds free text.
- **Server:** a `today` request, open to every active person, reads the newest `studio-today-*.json` from the "Studio Today Data" Drive folder. It searches by day, newest first, up to a week back, and never lists the whole folder. Two-minute cache. Read only: it never trashes or writes.
- **Permission:** this is the server's only use of Drive, with read-only access (`drive.readonly`). A check fails if any other Drive permission or any Drive write appears.
- **The schedule shows client first names on private sessions.** It was behind a shared passcode before; it is now behind each person's own link.
- **Client details follow Arketa's own permissions (2026-12-20).** Arketa roles are customised by the studio, so the server keeps a copy of each role's private-session access (`ARKETA_PRIVATES` in `Code.js`, rechecked after the owner's role changes on 2026-12-20) and treats it as a ceiling. Each person is linked by two Team columns filled in the data Sheet only: `ArketaStaffId` and `ArketaRole`. Arketa Admin, Manager and the custom Lead Instructor role get the whole schedule (`TODAY_FULL_ROLES`, owner's decision). Others whose role allows it see client details only on sessions whose `instructorId` or `instructorIds` holds their staff id; names are never matched for that. Apprentices also see a group class's details when the co-teaching sign-up sheet verifiably puts them there: their own first name, unique among the active team, on a claim whose date, start time and lead's first name match exactly one group class; privates never open this way, and an unreadable sheet means nothing extra (owner: if it can't be verified, hide names). The shared front-desk iPad role is deliberately not in the table. No link, an unknown role, or a session with no staff id means no client details. The app's Role and editing tools (bulletins) never grant client access. Everything else is rebuilt from a short list of fields (`TODAY_SESSION_FIELDS`), and a private's title is made plain. Checks in `server_test_today.js`. When a role changes in Arketa, the table in `Code.js` must change too.
- **Left alone:** the old Studio Today project and whatever writes the schedule files. The old page trimmed old files each time it was opened. If nobody opens it any more, files pile up in that folder (about eight a day). Tracked.

## A lighter Home (owner decision, 2026-12-17)

The owner asked for two cuts, modelled on a single feed that ends in "You're all caught up":

- Home no longer shows the floating Text the studio button. It duplicated the Contact tab and sat over the cards. The button beside the sentence inside a post that says "text the studio" stays.
- Home no longer lists posts already read. Home shows what is unread, then "You're all caught up". Everything read lives in Bulletins.

Do not bring either back without asking.

Round two, approved by the owner and live as version 58 (2026-12-18):

- Two daily buttons at the top of Home, built by `quickTools()` from the person's own Resources: Studio Today (the entry the server marks `screen: 'today'`) and Open and close (the first linked resource whose title holds both "open" and "clos"). A button only shows when that resource is visible to the person. If the resource is renamed so it no longer matches, the button quietly disappears; nothing is hard-coded.
- New post shows on Bulletins only, not on Home.
- (Replaced in v69: the directory lists everyone, yourself included, so you can see what others see.)

Simpler Settings, asked for by the owner and live as version 59 (2026-12-18). The rule the owner set: a card that carries its own title gets no heading above it, and anything that takes more than one line of controls is a row you tap into.

- Edit mode and Notifications are each one switch with a title and a description, no heading above.
- Text size is one row showing the current size; tapping it opens the picker in a sheet.
- "Keep the app handy" is gone. In its place is a row, "Add the app to your Home Screen", that opens the steps in a sheet. The row is hidden once the app is running from its Home Screen icon (`isInstalled()`).
- Team buttons that save to the server (Deactivate, Reactivate and the rest that go through `teamCall`) dim and show a spinner while they work.

Version 60 (2026-12-18) carried the same rule further, with the owner's yes: the "To read" heading on Home is gone; the Settings "You" card is one quiet line at the bottom ("Signed in as ..."); the studio card on Contact no longer repeats its button as a title; and the Team tab ends in three short rows (Beta tag, Email and notifications, Categories), the last two opening their controls in a sheet.

(Superseded 2026-12-21: the owner asked for "Read by" once posts gained a separate "Reply by" date. See v68.) Wording, owner decision 2026-12-18: the date on a post is a due date. The app says "Due by Fri", "Due today", and the form field is "Due by". Do not bring back "Read by" in anything the team sees. The data field is still called `readBy`.

Test people: the server hides anyone flagged `IsTest` from the Team screen, the read counts and email, so they can only be added or switched on in the data Sheet. With the owner's yes on 2026-12-18 there are five, one per view: Test Admin, Test Admin View (admin, editing tools off), Test Poster, Test Apprentice, Test Member. Claude keeps their links outside every repository and can read them again from the Token column of those five rows only. On the live app Claude only looks as a test person: never posts, edits, or marks anything read. After each release, open the live app as each of them and confirm the version and the changed screens, so the owner does not have to.

Still an idea, not approved: tappable open and close checklists.

## v62 (2026-12-20): Phase 1 of the Concept B redesign (owner approved Phase 1, wants pictures before it goes live)
- Home: wordmark left, your initial right (opens Settings), uppercase date, EB Garamond greeting. A navy band shows today from Arketa, by role: "Your day" for someone teaching today, "The studio today" for admins (counts plus classes needing a look), "Today at the studio" for everyone else. Then Needs your attention, Your apprenticeship / Apprentices, Around the studio.
- Tabs: Home, Studio (only when the Studio Today resource exists), Bulletins, Resources, Contact. Settings left the tab bar.
- Apprentices see private sessions without the client's name (screen only; the server still sends names, which is Phase 2 work).
- isMine() still matches by first name. Temporary until stable ids (Phase 2).
- dev/tools/preview_b.js renders six Home pictures with made-up people.

## v64 (2026-12-20): Studio Today refinements (owner approved the design; deploy waits on the owner)

- Two columns only, Group studio and Private studio. A session is placed only by the room the server derives from its Arketa room id (`room: "group"` or `"private"`); the app never guesses a room from the kind of session. Virtual sessions with no room use neither studio and are listed under the timeline. An in-person session with no known room shows a short "Room not set in Arketa" note with its time, and both columns read "Room not set" for that time instead of Free. The owner rejected a permanent third column.
- Today's Team (management only): one row per person, chronological, split shifts kept, current block highlighted, no client names, collapsible and open by default. "Management" is the server's `me.manager`, true only for an Arketa admin, manager or the studio's Lead Instructor role with a linked staff id. The app's own role and posting rights never grant it. Everyone else sees a compact "On shift" list.
- Editorial date ("Sunday, December 20"), no colour key, details behind an info icon, the visible warning "Scheduled, not confirmed in the studio." Past sessions are muted but readable. Future days have no Now line.
- Not in the feed yet, so the app shows nothing for them: management and front desk shifts beyond the one shift calendar, remote work, substitutions, apprentice practice notices, check-ins, and past days. Details in the private repo, `docs/feeds/studio-today.md`.
- Deploy order: the server first (it adds `room` and `manager`), then merge the front end. With the old server, every session would show "Room not set".

## v65 (2026-12-21): Home and Studio Today polish (owner's list)

- Management band: the count line stays ("7 classes, 4 privates."), with a small "N% utilization" line under it (booked over capacity across today's classes, privates not counted). "N of M spots booked" is gone.
- The highlighted "needs a look" rows (full with a waitlist, or one or none booked) are gone: the owner said they do not matter day to day. A full class with a waitlist reads "Full +2".
- "In today" now lists everyone scheduled in the studio: shift calendar shifts plus in-person teaching from Arketa (virtual sessions are left out), one entry per person, joined when times touch, for the whole day. Before, it read only the shift calendar, which carries one person, so instructors were missing.
- Your own shift is the first row of your band ("Your shift, until 7:30p"). Matched by first name like `isMine()` until shifts carry staff ids.
- The "Scheduled, not confirmed in the studio" line and its info icon under Today's Team are gone.
- Bulletin rows lead their quiet line with the author's first name.
- Resources leaves out the Studio Today entry (Studio is a tab). The entry itself must stay: the Studio tab and the Home band depend on it. Admins in Edit mode still see it.
- Pull down to refresh now also works on Studio Today, and pulling on Home (or coming back to the app) reloads the schedule too. Before, Home kept the schedule from when the app opened.
- Freshness: `ST_RUNS` is hourly, for the 15-minute schedule sync. Ships only together with the server pointing at the sync's folder (team-server, `TODAY_FOLDER_ID`); with the old 4-a-day feed it would warn every morning.
- Who sees the Apprentices section on Home is unchanged and already enforced by the server: the Apprentices group, plus app admins (`progressCanSee_`, `coteachCanSee_`).
- Checks: `dev/tools/homeband.js` (in `all.sh`).

## v66 (2026-12-21): Apprentices posts reach managers

Owner: a post for the Apprentices group goes to the apprentices and every manager. "Manager" is the server's `isManagement_` (Arketa admin, manager or Lead Instructor with a linked staff id), the same rule as Today's Team. Managers get these posts as theirs to read. The people list carries `manager` so the compose form's "Apprentices (N people)" count includes them. The studio's lead instructor is no longer in the Apprentices group (Team sheet, 2026-12-21); she keeps the Apprentices section on Home as an app admin.

## v67 (2026-12-21): Resources by category, visibility by Arketa role (owner approved the proposal; live 2026-12-21, server v27)

- Six categories, in this order: Essentials, Arketa how-to, In the studio, Teaching, Apprenticeship, Leadership. A row of category buttons sits under the search (All first), shown only when the person can see more than one category and hidden while searching; typing a search clears the chosen category. Headings carry a count.
- Each entry can say what it is (Team column `Kind` in the Resources tab: video, document, spreadsheet, form, folder, link). The word shows under the title and picks the icon; without it the icon is guessed from the link as before.
- Who sees an entry is the server's call (`resCanSee_` in `Code.js`), from the person's Arketa role with a linked staff id, never the app's Role: `everyone`; `studio` (teaching roles, Marketing, management and the Front Desk iPad role); `instructors` (VWP Instructor, Apprentice Instructor, Guest Instructor, Marketing and management); `apprentices` (Apprentices tick or management, same as Apprentices posts); `leadership` (`isManagement_`: Arketa Admin, Manager, Lead Instructor). The old `admins` value reads as leadership, and an unknown value as leadership. No Arketa link means Essentials only. Admins with editing tools still receive everything, including entries with no link, so they can manage the list. Marketing sees everything instructors see (owner's decision, 2026-12-28; server version 33); this covers Resources only, not client names or the Arketa role. Bookkeeping sees Essentials only.
- `seedV14_` (SEED_VERSION 14) moves the original 28 entries, by title, into the approved layout once, and only while they still sit in an original section, so anything an admin already changed is left alone. Studio Today stays `everyone` in Essentials: the Studio tab and Home band depend on it.
- The editor's Section is now called Category, and it gains "What it is" and five audience choices.
- Checks: `server_test_resources.js` (each role, the move, saving), and new category checks in `stage5.js`.

## v68 (2026-12-21): Ask for replies (owner approved building it; live 2026-12-26, server v28)

(Superseded in v78: replies are now comments that everyone on the bulletin sees. How files travel, limits and Drive are unchanged.)

- A switch on each post, off by default (Posts column `AskReplies`). With it on, people can send up to six photos or videos and a private note. Not open comments: that was considered and turned down (moderation, noise).
- **Who sees them:** the sender sees their own; the poster and every manager (`isManagement_`) who can see the post see them all (`canSeeReplies_`). The count on the post goes only to those people.
- **No permission box** (owner: "we don't need that level of authorization"). When the post itself mentions Instagram or social, the reply screen adds one quiet line, "Photos may be shared on Instagram." (`rpShares`).
- **Two dates:** "Read by" is for marking the post as read (it was "Due by", everywhere it shows and in the email subject). "Reply by" (Posts column `ReplyBy`) is optional, appears only with the switch on, and shows under the Reply button. It does not close replies.
- **Look (owner's refinements, same day):** serif for the title only, sans for all bulletin text; the diamond divider only on a post with a short opening and a long rest; Read once, beside the date; primary buttons in sentence case across the app; photos before the note; after sending, back to the bulletin, where the button becomes "Reply sent". Few words on every screen.
- **Files live in Drive, not the Sheet:** a private folder the script makes ("VWP Team App bulletin replies", Script Property `REPLIES_FOLDER_ID`). Video does not fit in a Sheet, and the weekly Sheet backups would keep pictures people had removed. Needs the `drive.file` permission, so follow the order under Scopes in section 3: push, the owner runs `authorize`, then update the deployment. The manifest also switches on the Drive service, which turns on the Drive API for the project.
- **Sending:** the phone sends 4 MB pieces (`replyFile`, `replyChunk`), the server passes each to a Google resumable upload, and `replySend` ties the files to a reply. No lock is held while a piece travels. A dropped piece is sent again; Google says what it already has. Files that never became a reply are cleared after a day. Opening one works the same way in reverse (`replyGet`).
- **Limits:** video 100 MB, six files per reply, 24 per person per post. Photos are redrawn as a JPEG up to 2160 on the long side, which also drops their location. Videos go as they are, location included.
- **Removing:** a sender's own files are deleted for good. When the poster or a manager removes a reply, or the post is removed, files go to the Drive trash (30 days). Nothing is called removed until Drive agrees. Notes can remain in earlier weekly Sheet backups.
- (Superseded in v77: the poster gets an alert when a reply arrives.)
- Deploy the server first, then merge the front end.
- Checks: `replies.js` and `server_test_replies.js`. Not tested: a real iPhone, and the real Drive (the checks use a pretend one built from Google's published rules).

## Launch audit (2026-12-28)

- The button in every email the app sends had an empty address (`href=""`), so tapping it did nothing. It dates from the Dec 16 email redesign. Fixed in `emailHtml_`; `server_test_email.js` now checks every link. The fix is live only once the server is deployed.
- Resource links open in Drive under each person's own Google account. The app deciding someone may see an item does not share the file with them: check Drive sharing whenever a resource or a person is added.
- A person added in the app sees only Essentials until the Sheet has their Arketa staff ID and role.

## v69 (2026-12-28): Contact and the Team Directory

Built from the owner's replacement brief. The owner approved the overall direction on 2026-12-28 and asked for a last round of refinements, which is what follows. The owner approved going live the same day: server version 30 (rollback 29), then this app release. Numbers, titles and photos were copied once from Arketa and the owner's list into the private Sheet, matched by staff ID. Later that day the owner decided that everyone is listed from the start, whether or not they have done the setup screen (v70, server version 31). The feature freeze is on until after the pilot.

- **Page:** title, then one list of everyone by first name, with photo or initials, name and title. No headings, numbers, boxes, chevrons, search or filters.
- **Two buttons just above the tabs** (`.studio-bar`): Requests + Ideas on the left (outlined, the studio's Arketa request form, `REQUEST_FORM` in `app.js`) and Text the studio on the right (filled), where it is easier to reach (owner, 2026-12-28). Side by side when both labels fit, stacked with Text the studio at the bottom when larger text means they don't (`fitStudioBar`). The screen leaves room under the last person, and on a phone turned sideways the buttons join the page instead.
- **The whole row opens a sheet:** large photo, name, title, number, Text and Call side by side, then Copy number and Add to contacts as quiet rows, then Cancel. Nothing is sent or dialled by tapping a row. Swiping down closes this sheet only, because other sheets hold unsaved choices. Your own row has "Report an incorrect number" in place of Add to contacts.
- **Add to contacts** makes a small contact file on the phone (name, title, studio, number). The phone's own Contacts app does the saving. The share sheet was not used: it doesn't list contact files as a supported type. How an app on the Home Screen opens the file differs between phones and must be tried on a real iPhone and Android phone before launch.
- **The rule, on the server** (`DIR_ROLES`, `dirMember_`, `dirStatus_`): to be listed, a person needs an active, non-test Team row, an Arketa staff ID and a known Arketa role. That is all: they are listed before they have done the setup screen (owner's decision, v70). To open the list, a listed person also needs a mobile number and their own confirmation of the current wording for that exact number. Anything missing or unknown is refused, which covers the shared iPad login. The title is the one on the Team tab, otherwise one from the Arketa role (admins and managers have no automatic title, so theirs is typed in the person's form). It never grants anything: tests change titles both ways and compare what the person can see and do.
- **Confirming:** the setup screen (`#/directory`) shows once after sign-in and can be put off. `DirectoryLog` is append-only and holds the person, staff ID, wording version, number and time. The newest row decides. If the number on file changes, the new one shows right away and that person is asked to confirm it. "Report an incorrect number" hides the number at once, keeps the name, and offers a text to the studio. Change `DIR_POLICY` together with the checkbox wording in `app.js`, and everyone is asked again. The checkbox says the details are visible, not that the person allows it, because everyone is listed either way. (The owner was the only one to confirm before that wording changed in v70, so the version was kept.) It starts with a letter on purpose: Sheets turns a bare date into a date value and nobody would ever count as confirmed.
- **Where the details live:** `Mobile` and `Title` columns on the Team tab, and a `Portraits` tab (small JPEG data URLs, under 50,000 characters). Arketa stays read-only. It has no feed for staff numbers or titles; the findings and the recommended upkeep are in the private repository, `docs/feeds/staff-directory.md`. An admin can edit number and title in the person's form.
- **On the phone:** the directory is held in memory only, never saved, asked for again on every visit to Contact and every return to the app, and cleared when access ends. The opening data now carries the studio line only. Numbers an older version saved on a phone are dropped on the next opening.
- **Order for going live:** server first (it adds the columns and tabs), then the numbers, titles and portraits, then the app. Until the app is merged, Contact in v68 shows only the studio line.
- **Checks:** `directory.js` (screens) and `server_test_directory.js` (who gets what). Not tested: a real iPhone or Android phone, VoiceOver or TalkBack by ear, and sending the Arketa form.

## v71 (2026-12-28): who sees what at launch

The owner's decisions, enforced on the server and followed by the app. They replace the earlier rules where they differ.

- **Everyone's apprentice progress** (and who holds which co-teaching class) goes only to an app admin who isn't an apprentice (`oversees_`). An admin who is an apprentice gets an apprentice's own view. If that person finishes the program and stays an admin, they start to see everyone's: ask the owner first.
- **Hours log shortcut:** each apprentice has a link on Home to their own LEAD log in Google Drive, and those who oversee them have one per person in Apprentice progress. The server finds the link once a day by following the progress workbook's own formulas (feed row, sync tab, imported log), never by file name, and gives no link when anything is unclear. A new apprentice gets one as soon as the workbook imports their log. Google still decides who can open the file.
- **Co-teaching:** apprentices with it switched on (all of them today), plus those who oversee them.
- **Watch list:** off for everyone (`WATCH_ON` in the server). The screen, its checks and the check-offs stay for when it comes back.
- **Studio Today:** management only, by Arketa role (`TODAY_FOR` in the server). For everyone else the server refuses it and leaves out the Resources entry, so the Studio tab and the Home band go too, and Home shows the Open and close button. Setting it to `'team'` opens the version already cut down for the team: classes, who is on shift and when each studio is free, with no client details beyond the person's own sessions.
- **One label on the Home band:** always "Today". The headline says whose it is ("You have 2 sessions" or "2 sessions left at the studio"). A shift on Studio Today is just its times, without the word "Shift".
- **The note about texting the studio before practice**, at the bottom of Studio Today, shows only to apprentices.

## v72 (2026-12-29): launch to the full team

The owner skipped the small pilot and asked for a text to each person with the app link. Settings, Team, "Text everyone their link" lists every active person. Text opens Messages with the number, the words and that person's own link filled in; the owner presses send. Nothing is sent by the app, and which texts were started is remembered only on that device. "Has opened the app" comes from the server.

## One-handed use (reviewed and built 2026-12-28)

Yardsticks: Apple's guidelines (44 point controls; the middle and bottom of the screen are easier to reach; tab bars are for navigation, not actions), Android's 48dp targets, and WCAG 2.2 (nothing sticky may hide the focused item). The owner approved 1, 2, 3, 4 and 6; they are part of v69.

Already good: tabs at the bottom, Back and Mark as read in the bottom bar, New post at the bottom right, Save draft and Review and post at the bottom, pop-ups that rise from the bottom.

1. **Reply:** Send reply is in the bottom bar beside Back, with any error or progress right above it.
2. **Photo and video viewers:** Close is at the bottom, beside Save, and never covers the picture.
3. **Small targets:** Settings circle, Bold and List, Watch list tabs, the read count, Back to now, and links alone on a line in a post are 44px or more. Links inside a sentence stay as they are.
4. **Studio Today:** the day buttons stay at the top while the day scrolls. This is why `body` uses `overflow-x: clip`.
5. **After launch (owner's decision):** move Add a resource and Add team member to the bottom right, where New post is.
6. **Bottom spacing:** every screen has a scroll margin for the bar it has at the bottom, so keyboard focus never lands behind it.

Leave alone: search and filters at the top (people read the list first), and the Settings circle's place on Home (rarely used).

## v74 (2026-12-28): a cleaner Home, server version 33

- The owner asked for a cleaner Home. For the people who follow the apprentices (`oversees_`), Apprentice progress and Co-teaching left Home. Their Resources entries (the co-teaching sheet and the progress workbook) now open the app's own screens: the server marks them `screen: 'coteach'` and `screen: 'progress'`, matched by the sheet's id in the link. Each screen ends with a link to the sheet itself.
- If Resources has no such entry (archived, or its link changed), the row comes back to Home, so a screen can't get lost.
- Apprentices are unchanged: their rows stay on Home and their Resources entry opens the sheet.
- The progress workbook is left out of Resources for anyone who doesn't follow the apprentices, editing tools or not. This doesn't change who can open the file in Drive.
- Marketing gets the resources instructors get.

## v75 (2026-12-28): two Home fixes (owner's asks)

- Open and close is off Home for everyone, both the button and the link in the Today band. It lives in Resources. This replaces the daily buttons of v58; `quickTools()` is gone.
- "In today" on the management band is one line per person. Someone with a gap in the day gets a line for each block of time.
- The Android steps now cover newer Chrome, which offers Install ("Install and create shortcut", then Install again) where it used to say Add to Home screen. Reported from a real Android phone. The same sentence is in the server's link email (`Code.js`).

## v76 (2026-12-29): new versions load by themselves (owner's yes)

- An app left open on a phone kept its old code until it was closed fully; pull to refresh only brought new data. Now, on coming back after a minute away and after a pull to refresh, the app reads `version.json` and reloads itself if the number differs (`checkVersion`). It returns to the same tab.
- It waits (`canReload`) while anything is open, being written, chosen or saved, and while someone is reading a post. The next return tries again. When you add a screen that holds unsaved work, make sure `canReload` says no there.
- The new files are fetched before reloading. Each version is tried once per session, so it can't loop.
- Phones still on v75 or older need one full close and reopen to get this.
- Check: `version.js`.

## Resources layout 2 and named exceptions (2026-12-30, owner approved; live 2027-01-01, server v36)

- The owner approved the Lead Instructor's list. `resLayoutV2_` in the server reorganises Resources once, gated by its own Script Property `RES_LAYOUT_V2` (not `SEED_VERSION`, so it can't collide with other branches): Essentials (adds E-Verify Participation), Arketa how-to (10 videos, the Dec 30 recordings), Studio how-to (panic button stays for everyone), In the studio (adds Borrow Log), Class guidelines (four PDFs, for instructors and apprentices), Apprenticeship (now holding the progress dashboard row). Studio Cleaning, Printing a milestone photo and the whole Leadership section are archived; the files stay in Drive. It only runs on the studio's own list.
- `STAFF_EXTRAS` in the server, by Arketa staff id (kept only in the private server code): one instructor follows the apprentices like an admin (`oversees_`); Marketing & Brand gets the same plus Studio Today. Studio Today client details still follow `todayAccess_`, so this adds no client names.
- Apprenticeship resources are now also sent to anyone who `oversees_`.
- Checks: `server_test_resources.js` reads the ids from the server code, so none are written in this public repository.

## v77 (2026-12-29): alerts the owner asked for. Live 2027-01-01, server v34

- **Unread number on the app icon** (`iconBadge`, and `sw.js` when the app is closed). An iPhone shows it only once notifications are allowed. Many Android phones show a dot instead.
- **What a notification was for:** it still arrives empty. The phone asks the server (`pushInfo`) with its own notification address as the key, and gets back a kind and an unread count, never names or titles. With no answer in 6 seconds it shows the usual wording. The server address is in `sw.js` as well as `app.js`; a check keeps them the same.
- **Reply alert** (`notifyReply_`): goes to the person the post is from, by phone or else email. It says who replied, never what they wrote. The sender's reply is saved first and never fails because of it.
- **Reminder the day before Read by** (`remindIfDue_`): only to people who haven't read the post, once per date (Posts column `RemindedFor`), between 9am and 8pm. There is no timer, because one would need a new Google permission: the first use of the app that day sends it, and a missed day is caught up the next morning. Posts sent quietly are never reminded.
- **"Turn on notifications" line on Home** (`pushAsk`): until it's on or closed, per phone. Never where it can't work, such as Safari on an iPhone.
- Checks: `server_test_alerts.js`, `push.js`. Not tested: a real phone.

## v78 (2026-12-31): comments on bulletins. Live 2027-01-01, server v37 (roll back to v36)

- The owner asked for replies to feel like a social app, and two teammates asked for threads. This replaces the private replies of v68, which the owner had chosen over open comments then.
- **Who sees them:** everyone who can see the bulletin (`canSee_`), and nobody else. The bulletin's audience is the audience of its comments.
- **Private replies stay private.** A comment is a row in `Replies` with `Open` = TRUE. Rows without it were sent under "Private to you and managers", or come from a phone still on an older copy that says so. Only the sender, the poster and managers get those, marked "Private reply"; they can't be answered. Never fill in `Open` on old rows.
- **Threads** are one level deep: `ParentId` is the comment at the top, `AnswerTo` the one answered. An answer to an answer shows "To (first name)".
- **On by default** for new posts; the poster can turn them off (the same `AskReplies` column). Posts written before keep what they had. "Reply by" moved to More options.
- **Where:** under the bulletin itself. The Reply and Replies screens are gone; their old addresses open the bulletin. The list (`cmDraw`) and the writing box (`rpRedraw`) are drawn apart, so a comment arriving never disturbs typing or closes the keyboard.
- **Reactions** (owner, 2026-12-30): one each, on anyone's comment but your own. Kept on the comment's row as { PersonId: kind } in `Reactions`. The kinds are in `REACTIONS` (server) and `REACTS` (app); keep them in step. Emoji are the phone's own.
- **Alerts: one person at most for each comment.** An answer alerts the person answered; any other comment alerts whoever posted. Reactions alert nobody. Builds on v77.
- **Removing:** your own, or anyone's for the poster and managers. A removed comment with answers leaves an empty place, so other people's words stay.
- Portraits come from the Directory, only for people who may see the Directory. Everyone else gets initials.
- Checks: `replies.js`, `server_test_replies.js`, `server_test_alerts.js`. Not tested: a real phone.

## v79 (2027-01-01): lighter comments and tagging. Live 2027-01-01, server v38 (roll back to v37)

- The owner found the word "React" odd and sent a Facebook post as the pattern. Each comment now has one quiet row: Reply, the emoji given with a count, and a thumbs-up icon. The icon, the count, or the comment itself opens the five reactions and who gave them.
- **One rounded box** (`.cm-pill`) holds the words, the camera and a send button, which appears once there is something to post. The line about who sees it shows while writing.
- **Tagging:** typing @ offers the people who can see that bulletin (`canTag`, names only). A tag is a first name, or the full name while two people share one.
- **The server reads tags from the words** (`tagsOf_`) and keeps them in `Replies.Tags`, so a phone can't tag someone it shouldn't. Someone who can't see the bulletin is never alerted.
- **@all** is for the app's admins (`canTagAll_`, Role = admin), and reaches that bulletin's audience only. From anyone else it is just words.
- **One alert per person for each comment**, even if they are answered, tagged and in @all. New alert kind `tag`.
- SEED_VERSION 19 adds the `Tags` column. Older app copies keep working and show tags as plain words.

## v80 (2027-01-01): an alert opens what it is about (owner's ask and yes). Live 2027-01-01, server v39 (roll back to v38)

Before this, tapping a phone alert only brought the app forward, on Home. Email links already opened the bulletin; now they also go to the comment.

- **Server**: the last alert per person is kept as `{kind, post, reply}`. `pushInfo` returns `post` and `reply` ids (no names or titles), and only while that person can still see the bulletin. Comment emails link with `&c=<comment id>`.
- **sw.js**: each alert has its own tag and carries the ids. It notes each alert shown, and each tap, in IndexedDB `vwp-alerts` (stores `shown` and `tap`; ids and times only), then brings the app forward and tells it to look, or opens `?p=&c=`.
- **app.js, "Opening what an alert was about"**: `alertCheck` looks at 0, 0.4, 1.2 and 2.5 seconds after opening or coming back. A noted tap under two minutes old wins. `goal` is the bulletin still to open, `cmGoal` the comment to show. A half-written post or an open sheet is never left.
- **Why the second way on iPhone**: iOS often opens the app without telling sw.js about the tap (WebKit 268797) and ignores the address asked for (263687). So on an iPhone an alert that was shown in the last 12 hours and is gone from the phone's list counts as tapped. Known side effect: swiping an alert away and then opening the app opens that bulletin once. Reading a bulletin clears its alerts.
- **Checks**: `dev/tools/alerttap.js` runs the real sw.js against a pretend notification list. A real iPhone has not been tested from here.

## v81 (2027-01-01): comments post at once, smaller photos (owner's ask and yes). Live 2027-01-01, server v40 (roll back to v39)

- **At once**: a comment shows the moment it is posted, marked "Posting", and is saved behind the scenes, one at a time. Before, the box was locked for the three or more seconds the server takes.
- **Outbox** (`ob` in app.js): each waiting comment, photos included, is also kept on the phone (IndexedDB `vwp`, store `outbox`) until the server has it. Two automatic retries, then "Not posted" with Try again and Delete. It goes again when the signal is back, or when the app is reopened within an hour; older ones wait to be asked. Signing out clears it.
- **Never twice**: each comment carries its own key (`Replies.SendKey`, SEED_VERSION 20). The same person sending the same key again gets the first comment's id, with no second alert. A removed one stays removed.
- **Lighter answers**: `lean: true` on `replySend` and `replyRemove` leaves the full bulletin list out of the answer. Older app versions don't send it and get what they always did.
- **Removing** takes it off at once; it comes back with a message if the server refuses.
- **Photos** are about 80 points wide in the list (112 for one alone). Tapping opens it large: the small picture shows, blurred, until the full one is in.
- The server itself still takes one to three seconds. That wait is hidden, not gone.

## v82 (2027-01-01): tabs on an open bulletin, hearts, the bell, comment email switch (owner's ask, yes to the pictures). Live 2027-01-01, server v41 (roll back to v40)

- **Layout**: an open bulletin and Who has read it keep the tabs. Back is a round arrow at the top left that stays while scrolling. One bar (`.pin`) sits on the tabs: Mark as read until it is read, then the comment box. While unread, the comment box still ends the comments, because Mark as read moves on to the next bulletin. The editor and the directory setup keep their own bars.
- **Keyboard**: `kbFit` uses visualViewport. While typing in the pinned box, `html.kb` hides the tabs and `--kb` lifts the bar onto the keyboard. Simulated only; not tried on a real iPhone from here.
- **Hearts on comments**: one tap gives the `love` reaction. Holding (450 ms), or tapping the comment itself, opens all five. The data did not change.
- **Hearts on bulletins**: `Posts.Hearts` is a list of person ids; phones get first names only. Action `postHeart`. Nobody is notified.
- **The bell**: `bellFor_` works out, from the comments each time, what was meant for this person: a tag, an answer to them, a comment on their bulletin, the same people an alert goes to. 30 days, 30 lines, only bulletins they can still see, and no words from the comment. `Team.Bell` keeps when they last looked. It comes with `boot`; action `bell` adds portraits and settles lines. New bulletins are deliberately not in it: the owner dislikes the same thing in two places.
- **Icon number**: bulletins to read, plus new lines under the bell that are not on one of those.
- **Comment emails**: `Team.CommentMail` = off stops emails about comments, replies and tags for that person. New bulletin and reminder emails are not affected. Phone alerts replace emails as before.
- SEED_VERSION 21 adds the three columns. Checks: `bell.js`, `server_test_bell.js`.

## v83 (2027-01-01): Home as a launchpad (owner's ask, yes to the pictures). App only, no server change

- **Full schedule** in the navy card is now an outlined, full-width button with an arrow. It opens the Studio tab. Only people the server gives Studio Today to have the card at all, so nobody gets a dead end.
- **Quick shortcuts** (`quickLinks`): a 2x2 grid under "You're all caught up", or under unread bulletins. It is the first four links in the first category (Essentials) of the person's own Resources, in order. One category only, so Open and close can't slide onto Home. There is no pin and no new column (owner: no data changes). To change the four, change the order of Resources. Entries without a link, and ones that open a screen in the app, are skipped. Three items leave no gap; none hides the section.
- **See all** opens Resources with any search or category cleared.
- These four being on Home and in Resources is the owner's deliberate exception to "not the same thing in two places".
- If the news feed design is built, it goes below the shortcuts, or the shortcuts move under the unread posts.
- Checks: `launchpad.js`.

## v84 (2027-01-01): reply wording, hearts in the list, a For you list that stays unread until tapped (owner's ask). Not live yet

- **Reply box**: always says "Write a reply...". Reply on a comment puts "Replying to (first name)" with an x above it. Threads were already one level deep (v78) and did not change.
- **Old private replies** (rows without Open) are labelled "Managers only", or "Only you and managers" to the person who wrote it. They still have no Reply button: an answer would be public and give away a private one.
- **Bulletins list**: hearts beside comments, filled when you gave one. Dates never break across lines; the counts move down together when there is no room.
- **For you**: a line now carries the start of the comment (120 characters, `text`), or `pic` when it is only a photo or video. This replaces the v82 choice to send no words. The words come from the same filtered list as before, so they follow who may read the comment, and go when it is removed.
- **Read on tap**: opening the list marks nothing. Tapping a line, or looking at that bulletin's comments, settles that bulletin's lines. "Mark all as read" settles the rest. So the number on the bell and the app icon is what is left, not what is new since last looking. The server's rules for `seen` did not change.
- Needs the server release first. An older server only means no words under the lines.
