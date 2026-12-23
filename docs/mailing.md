# «Mailing» — the company mail inside the IMS

## «Mailing» — reading and answering @safiacorp.uz mail in the IMS (2026-12-20)

**What it is.** A launcher app of its own, «Mailing» (`APPS` id `mailing`),
with one page «Pochta» `/mailing` (page key `mailing`): a person's own
@safiacorp.uz mailbox — read, reply, write, attach, archive, delete —
without leaving the platform. The operator's rulings (2026-12-19): it lives
INSIDE the IMS; everyone with a safiacorp mailbox may use it from the start,
not admins first; anyone adds THEIR OWN mailbox. The design canvas was approved
the same day («Looks right»). By default the page opens to every role but
guests (`DEFAULT_PAGE_ACCESS["mailing"]`: top- and shift-managers, brigadirs,
leaders, cause owners — admins always); anyone else is granted it on the
Access tab.

**How it reaches the mail.** The mail server (mail.safiacorp.uz, the «Aurora»
webmail) speaks plain **IMAP and SMTP**, and the platform uses exactly that —
`imaplib` / `smtplib`, no third-party library and no favour asked of the mail
server's admin. Aurora's own JSON API is closed to ordinary mailboxes
(`/api/openapi.json` answers 403 «restricted to the server administrator»), and
the operator ruled out asking for it: such a request reads as «we did not like
your app». The defaults are `mail.safiacorp.uz:993` SSL (IMAP) and `:465` SSL
(SMTP); both are set on the admin card.

- `backend/app/services/mail_proto.py` — the protocol: connecting, the
  certificate check, the per-profile connection pool (`POOL`), parsing
  BODYSTRUCTURE / headers / modified UTF-7 folder names, `is_automatic` (robots:
  `List-Id`, `Auto-Submitted`, `Precedence: bulk`, no-reply senders).
- `backend/app/services/mailing.py` — everything a person does: accounts,
  folders, the list (40 a page, paged by UID — `next_before`), reading, the
  thread, moving and its undo, sending, «waiting», people suggestions, the guard.
- `backend/app/routers/mailing.py` — `/api/mailing/*` (page `mailing`) and
  `/api/admin/mail*` (admin tab `mail`).
- `frontend/src/pages/Mailing.jsx` + `pages/mailing/*` — the page;
  `pages/admin/MailSettings.jsx` — the admin card «Pochta serveri».
- Tables (`create_all`): `mail_accounts` (one per IMS PROFILE), `mail_auth_fails`,
  `mail_done`. Settings in `app_settings`: `mail_server` (the card's settings and
  pins), `mail_last_probe`.

### The certificate — pinned by an admin, never skipped

The mail server's certificate is not signed by a public authority (Gmail refused
it on 2026-12-19 for that reason). The platform NEVER turns verification off for
a person's sign-in. Instead:

1. The admin card «Pochta serveri» (`/panel/mail`, admin tab `mail`) runs
   «Tekshirish»: it connects to both ports WITHOUT signing in and shows each
   port's certificate — subject, issuer, expiry and its **SHA-256 fingerprint**.
2. An admin compares that fingerprint with the one the mail server's own admin
   sees, and presses «Shu sertifikatga ishonish» (a confirm dialog repeats the
   whole fingerprint). Only a fingerprint the last check actually SAW can be
   trusted — a typed one is refused (`not_presented`).
3. Every connection then reads the certificate the server presents and compares
   its SHA-256 with the stored pins BEFORE any password is sent; no match → the
   ordinary public-chain verification, and failing that, nothing is sent.

A port whose certificate passes the public chain needs no pin. `ready` is
whether the last check found BOTH ports trusted (`null` before any check);
while it is `false` the connect screen says the mail is not set up yet and
nobody new can connect. A new certificate on the mail server (renewal) shows as
«untrusted» again on the card and must be trusted again; an old pin is removed
with «Ishonchni olib tashlash».

### The check runs by itself, and sending says so before a letter is written (2026-12-21)

On 2026-12-21 the operator's first letter from the IMS was refused with
«sertifikati tasdiqlanmagan». Production showed why (the report door,
`mail_last_probe` absent): **nobody had ever pressed «Tekshirish»**, so
nothing was pinned. The IMAP port's certificate passes the public chain, so
connecting and reading had worked without anybody looking. The SMTP port's
does not, and the first anyone heard of it was a letter refused at «Yuborish».

- **The first check is automatic**: `GET /api/mailing` runs it once when no
  check was ever stored (`mailing.ensure_checked`).
- **A refused certificate triggers a fresh check**: when a person's IMAP
  connection, connect or send fails with `cert_untrusted`, the server checks
  both ports again, at most every 10 minutes (`mailing.recheck`,
  `RECHECK_S`). The card «Pochta serveri» then already shows the refused
  port's certificate and its «Shu sertifikatga ishonish».
- **`send_ready`** (the SMTP port's own verdict) and **`server_admin`** (may
  open admin tab `mail`) ride on `GET /api/mailing`. While `send_ready` is
  `false`, both composers (the new letter and the docked reply) warn under the
  field before anything is typed (`SendNote` in `pages/mailing/MailCompose.jsx`).
  A viewer who may open the card gets «Pochta serveri»ni ochish» there, and so
  does a failed send's `cert_untrusted`. Everybody else is told an admin must
  confirm it.
- **The letter is not the price of fixing the server**: a new letter is set
  aside (`parkedLetter`, in memory) when its writer opens the card and comes
  back open when the mailbox opens again; a reply's text already waits in the
  reader's `drafts`. Every change on the card re-reads «Pochta»'s state, so the
  warning goes as soon as the certificate is trusted.
- **Trusting stays an admin's act**: nothing pins a certificate by itself.

### A person's mailbox

- **Tied to the IMS profile**, not the Telegram account: one account may hold
  several profiles, and each profile connects its own mailbox
  (`viewer_profile_key`). Only addresses on the configured domain connect.
- **The password is stored sealed with the server key** (`web_auth.seal_password`),
  used only to sign in to the mail server, and never sent back to the browser.
  The connect screen says so.
- **No admin path to anyone's mail.** No endpoint reads another profile's
  mailbox, an impersonated session (`imp`) is refused outright (403
  `impersonated`), and the admin card shows counts only (connected · waiting
  for a password · refused in 24 h), never whose.
- **A refused password is never retried.** The first refusal turns the account
  `auth_failed`; the page asks for the password again («Pochta paroli qabul
  qilinmadi», the address fixed) instead of trying the old one. The guard: 3 refused passwords
  per profile per 15 min, 4 refused sign-ins platform-wide per 10 min (the mail
  server must not block the platform's one address) — `429 too_many` /
  `platform_wait` with the minutes left. A send goes through the same guard.
- **The action register («Jurnal») records connect and disconnect only** (the
  mailbox address). Reading, moving, sending are a person's correspondence: they
  are in `_SKIP` (`/api/mailing/msg/`, `/api/mailing/send`).

### What the page does

- **The folders are the platform's sidebar** (2026-12-20, the operator: «2
  sidebars are actually bad ux»): «Yangi xat», the folders with their unread
  counts and the mailbox row (⋮ Yangilash · Pochtani uzish) are drawn by
  `MailNav` through `Layout`'s `sidebar`; there is no «Pochta» row, and the
  page is the list · the letter. The bar's title names the open folder. On a
  phone the folders are in the drawer and «Yangi xat» also sits beside the
  search.

- **«Javobingizni kutmoqda»** on top of the inbox: letters from the last 14 days
  sent straight to the person (in To, not Cc) by a PERSON (not a robot), not yet
  answered — each with how long it has waited (late after 24 h, red). Answering
  drops a letter by itself (`\Answered`); «Bajarildi» drops one without a reply
  (`mail_done`, undoable).
- The list: search (server-side IMAP SEARCH, Latin and Cyrillic), «Hammasi /
  O'qilmagan / Fayl bilan», day groups, refreshed every minute.
- The letter: the earlier letters of its thread above it, HTML in a sandboxed
  frame (`sandbox="allow-same-origin"`, no scripts — checked under the
  platform's CSP), **remote images removed** (tracking pixels; a note says how
  many), embedded `cid:` images served inline, links opened outside the app.
- Reply / reply-all docked under the letter (Ctrl+Enter sends), the quote added
  below the text; a new letter with colleagues suggested from recent mail (no
  robots), up to 50 recipients and 20 MB of files.
- Archive / trash / spam / back to inbox with «Bekor qilish» in the toast;
  «Butunlay o'chirish» only from the trash, behind a confirm. A missing Archive
  folder is created on first use.
- Files: in a browser they download; **inside Telegram (which cannot save a
  file) the bot DMs the file** (`/msg/attachment/send`).
- Errors come back as 4xx with `detail: {code, extra}` — never 401 (the
  platform would sign the person out) and never 5xx (read as a server restart).

### Formatting a new letter (2026-12-23)

«Yangi xat» is written in `RichTextEditor` with its `mail` prop: bold, italic,
underline, strikethrough, bullet and numbered lists, quote, link, clear — only
what every mail program draws. A paste from Word, Excel or a page keeps its
formatting; pictures inside a paste are dropped (attach them).

- The page sends `html` beside `text` (`POST /api/mailing/send`). The server
  passes it through an ALLOW-LIST (`mailing.outgoing_html`), makes typed web
  addresses links, and adds it as the second half of a `multipart/alternative`
  — the plain text always goes too (`mailing.fill_body`).
- **A letter with no formatting goes as plain text alone**, exactly as before.
- The docked REPLY is still plain text. If it gets the editor, never seed it
  with a received letter's HTML: the editor is the page itself, not the
  sandboxed frame.
- `clean_html` strips `on…=` handlers inside tags only: it used to cut a
  letter's own words («online = 5»).

### Testing it without the real server

The real server was not reachable from the build machine; everything was run
against a local **Dovecot** (IMAPS, self-signed certificate) and an **aiosmtpd**
SMTP server delivering by IMAP APPEND: the probe → untrusted → pin, connect
(wrong domain, wrong password, right), folders, paging, search, waiting, HTML
cleaning, attachments, reply with `In-Reply-To` and a Sent copy, done / undone,
archive and undo, trash and delete forever, a password changed elsewhere (→
`reconnect`), and the guard (→ 429). Unit tests: `tests/test_mailing_proto.py`.
**The first real sign-in against mail.safiacorp.uz is the first real test** —
an admin must open `/panel/mail`, press «Tekshirish», compare and trust the
fingerprint, and adjust the ports there if the server uses others.

**It works against the real server**: the same evening (v4.947.0) the
operator's own mailbox was connected on production and read its «Yuborilgan»
folder from mail.safiacorp.uz.
