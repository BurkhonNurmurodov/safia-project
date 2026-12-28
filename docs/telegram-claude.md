# Telegram → Claude

## The Telegram connector for Claude (`/telegram-claude`, 2026-12-18)

The IMS is a **connector between a person's own Telegram account and Claude**
(claude.ai, Claude Desktop, the Claude phone app). The person signs their
Telegram account in on the IMS — a «userbot»: the IMS holds a Telegram
session for that account, like one more logged-in device — and adds the IMS
to Claude as a custom connector. Claude then reads, and if allowed acts in,
that account through 20 tools. Nothing happens unless the person asks Claude.

**The operator's rulings (2026-12-18)**, asked one by one before building:

- **Direction: Claude uses Telegram.** An MCP server Claude calls; no bot in
  Telegram talks to Claude, no messages are pushed to Claude.
- **Each user their own account.** A connection belongs to the IMS PROFILE
  that made it (`tgc_accounts.profile_key`, «role:id»), and Claude only ever
  reaches the account of the profile that approved it. Nobody — an admin
  included — sees or uses another profile's account.
- **The Claude apps: claude.ai / Desktop / mobile** — a remote connector by
  URL with OAuth sign-in through the IMS login. Claude Code and the API work
  too, they speak the same protocol, but were not the target.
- **Powers: all four** — read chats and messages; send, reply, forward, mark
  read; files and media both ways; manage chats (edit / delete own messages,
  create groups and channels, add / remove members, join / leave).
- **Who: admins first, grantable** — page key `telegram-claude`, default
  access `[]` (admins only), in `ADMIN_PAGES`; an admin grants it on the
  Permissions tab like any page.
- **Chat scope: all except excluded** — the person ticks the chats Claude
  must never see (`tgc_excluded_chats`); every tool refuses them, a global
  search drops their hits, and a chat list leaves them out.
- **Safety: read-only switch + the Claude app's own approval.** Every
  connection starts READ-ONLY (`allow_write` false, set again on every new
  sign-in); the person flips «O'qish va harakat» (with a confirm). Write
  tools carry `destructiveHint` / `readOnlyHint: false`, so the Claude app
  asks before each one.

### The pieces

- **`services/tg_userbot.py` — THE Telegram client** (Telethon 1.46,
  MTProto). A session is a Telethon `StringSession`, **sealed at rest**
  (`web_auth.seal_password`) in `tgc_accounts.session_sealed`, with the
  phone sealed beside it and only a masked phone shown. **There is no
  standing connection**: each call opens a client on a fresh event loop in a
  thread (`run`), does its work and disconnects, under a Postgres advisory
  lock per account (`pg_try_advisory_lock(730125, id)`, 25 s wait →
  `busy`) — two workers (the supervisor's swap, blue-green) holding the same
  session at once would make Telegram kill it (`AUTH_KEY_DUPLICATED`).
  `receive_updates=False`; the entity cache (ids → access hashes, never
  phones, ≤ 3000) is kept in `tgc_accounts.entities` so an id Claude was
  given still resolves next time. Telegram's refusals become `TgcError`
  codes (`flood` with seconds, `session_revoked` → the row turns `revoked`,
  `timeout`, `network`, …). Sign-in: phone → code (`pending_code`) →
  two-step password if any (`pending_password`) → `connected`. Telegram
  shows the session under «Devices» as «Safia IMS». Disconnect logs out at
  Telegram and deletes the row.
- **The API pair is ONE for the whole platform** — `api_id` / `api_hash`
  from my.telegram.org, kept in `app_settings` (`tgc_api_id`, `tgc_api_hash`
  sealed), entered on the page's «Telegram API» card by the page's admins
  (`page.admin.telegram-claude`). The hash is never shown back. Until it is
  entered nobody can connect.
- **`services/tg_tools.py` — the 20 tools**: `telegram_whoami`,
  `telegram_list_chats`, `telegram_read_messages`,
  `telegram_search_messages`, `telegram_get_chat_info`,
  `telegram_list_members`, `telegram_find`, `telegram_download_media` (an
  image ≤ 5 MB is shown to Claude, text ≤ 300 KB read, else a blob ≤ 10 MB),
  `telegram_transcribe_voice` (a voice message as text — below);
  write: `telegram_send_message`, `telegram_forward_messages`,
  `telegram_mark_read`, `telegram_send_file` (base64, text, or an https URL
  the IMS fetches — public addresses only, ≤ 20 MB, every redirect
  re-checked), `telegram_edit_message`, `telegram_delete_messages`,
  `telegram_create_group`, `telegram_add_members`,
  `telegram_remove_member`, `telegram_join_chat`, `telegram_leave_chat`. A
  chat is named by its id, `@username`, a t.me link or «me» (`parse_ref`).
  Times are Tashkent.
- **A chat's unsent DRAFT reaches Claude (2026-12-19)** — the operator's
  phone died mid-message and Claude could not find the half-written text:
  `telegram_list_chats` printed each chat's last message but dropped the
  draft Telegram keeps for it in the cloud. Each chat now carries `draft`
  (`_draft_out` — the WHOLE text, never cut like `last`, its save time and
  the message it replies to) where it holds one, and `drafts_only` lists only
  those chats, reading the main list AND the archived folder unless
  `archived` is given. Read-only, no new tool (still 19). A draft exists only
  once Telegram has synced it — a phone that died seconds after the last
  keystroke may still hold those words alone.
- **A voice message is read as TEXT (2026-12-28)** — a colleague answered
  Claude with a 31-second voice message, and Claude cannot hear a file: the
  bytes `telegram_download_media` brought were a blob it could do nothing
  with. The operator: «I have telegram premium which allows to turn the
  voice message to text inside the telegram itself». So the text is
  TELEGRAM'S OWN transcription (`messages.transcribeAudio`, `transcribe` in
  `tg_tools.py`) — nothing is sent to an AI of ours, no speech model runs on
  the server, and the text is never logged (`tgc_log` names the tool and the
  chat, as for every call).
  - **`telegram_transcribe_voice`** (read-only, the 20th tool): a voice
    message or a round video → `{chat, message, transcript}`. Anything else
    is refused before Telegram is asked (`is_speech`).
  - **An OPENED voice message carries its text too** — `telegram_download_media`
    adds `transcript` beside the file when the account has Premium, because
    opening is all Claude can do with a recording. An account WITHOUT
    Premium has a few free tries a week: opening spends none (the answer
    says how to spend one), the tool spends one when asked and reports
    `free_tries_left`. A refusal there never costs the file.
  - **A beginning is never passed off as the whole message.** Telegram
    answers a longer recording `pending` and finishes it through an update,
    and this client receives none (`receive_updates=False`), so the same
    request is asked again — 1 · 2 · 2 · 3 · 3 · 4 · 5 s, 20 s in all
    (`VOICE_WAITS`; 8 s when opening, `VOICE_WAITS_OPENING`, inside the 50 s
    a call has). Still unfinished, what there is comes back with
    `pending: true` and a note to ask again; a refusal while waiting keeps
    what was already written.
  - Telegram's refusals are worded: no Premium and no tries left, «could not
    transcribe», not a voice message. Telethon 1.46 has no class for the
    last two — they are read off the error's code.
- **`services/tg_mcp.py` — the MCP server** (Streamable HTTP, stateless,
  JSON answers, no SSE): `initialize`, `ping`, `tools/list`, `tools/call`,
  empty resources / prompts. Its `instructions` tell Claude it acts as the
  person, to confirm recipient and text before a write, not to work around
  an excluded chat, and to send the person to the page when read-only.
  **Every call is logged** in `tgc_log` — tool, the chat as named, ok /
  error, ms, the Claude client's name — **never a message text**; the page
  shows the last 200.
- **`services/mcp_oauth.py` — the OAuth 2.1 server Claude signs in with**:
  RFC 9728 protected-resource metadata and RFC 8414 server metadata (issuer
  = the site root, `settings.webapp_url`'s origin), dynamic client
  registration (RFC 7591) and client-id metadata documents (fetched only
  from claude.ai / claude.com / anthropic.com), **redirects only to
  claude.ai / claude.com over https or a loopback address**, PKCE S256 only,
  a code lives 5 minutes and is spent even by a failed exchange, access
  tokens 1 h, refresh tokens 90 days and rotated on use (the old pair stops),
  RFC 7009 revoke. Tokens are stored as SHA-256 only. **A token is only as
  alive as the IMS sign-in that approved it** (`grant_live`): a web session
  must still be live, an admin still an admin, a Telegram role still held,
  the same profile still active, and the page still open to it — take the
  page away and Claude stops on its next call.
- **`routers/tg_claude.py`** — the page API `/api/tg-claude…`, the consent
  API `/api/tg-claude/oauth/client|approve`, the OAuth endpoints
  `/.well-known/oauth-*` and `/api/mcp/oauth/register|authorize|token|revoke`,
  and the MCP endpoint `POST /api/mcp/telegram` (401 + `WWW-Authenticate`
  naming the metadata without a token; GET / DELETE 405). `/api/mcp/` is out
  of the CSRF guard (`security._EXEMPT_PREFIXES`) and the action register
  (`action_log._SKIP`) — a bearer token, not a cookie; the page's own changes
  ARE registered (`tgc.*`). Errors reach the page as `code` or `code|extra`
  strings, worded by `tgc.err.<code>`.
- **Pages**: `/telegram-claude` (`pages/TelegramClaude.jsx`, nav group
  «lab») — the account card (sign-in, disconnect, «revoked» → reconnect),
  «Claude nima qila oladi» (the read-only switch), the excluded chats (picked
  from the live chat list), «Claude'ga ulash» (the connector URL, four steps,
  the Claude apps connected — each revocable), «Claude nima qildi» (the log),
  and for the page's admins the API card. `/connect/claude`
  (`pages/ConnectClaude.jsx`) is the consent screen `authorize` sends the
  browser to — no app shell; it names the client, the IMS profile and the
  Telegram account, and «Ruxsat berish» / «Rad etish» answer Claude. An
  impersonated session (`imp`) may look but never approve or change.
- **Tables** (made by `create_all`): `tgc_accounts`, `tgc_excluded_chats`,
  `tgc_log`, `mcp_oauth_clients`, `mcp_oauth_codes`, `mcp_oauth_tokens`.

### The lock — «Qulf» (`services/tg_vault.py`, 2026-12-19)

**The operator's ask**: «I don't want every razrabotchik of this project to
access my own telegram» — they should reach their Telegram from any Claude,
and nobody else should, not even in their own Claude. Three ways were put to
them (a phone approval per use, a key the server does not keep, closing the
admin gaps); **they chose the key the server does not keep**. Asked how long
an opened lock should last: **«I should start and end sessions manually.
After I close it shouldn't be able to use my telegram.»** — so no timer and no
deploy closes it; only the person does.

- **The session is sealed with the person's OWN key, not the server's.**
  Before this it was `web_auth.seal_password` (`DATA_ENCRYPTION_KEY` /
  `SECRET_KEY`), which any deploy or shell on the box could open at any hour.
  Now every profile has a VAULT KEY (32 random bytes); the session and
  Telethon's peer cache (`entities` → `{"sealed": "vk1$…"}`) are sealed with
  it (`vk1$`, the platform's own HMAC-SHA256 keystream with its own labels — no
  third-party crypto library is installed, and a vault seal never opens as a
  server seal or back).
- **The vault key is stored only WRAPPED** by each way in (`tgc_vault_keys`):
  a **passkey** — WebAuthn's PRF extension: after Face ID / a fingerprint the
  device hands out a secret tied to the passkey and a salt we keep; the key
  is unwrapped with it and nothing is verified by signature (a wrong secret
  simply does not open) — or a **passphrase** (≥ 12 characters, scrypt
  n=2^15). Neither secret is ever stored, logged or put in the action
  register. Up to 10 ways; the last cannot be removed.
- **OPEN** (`POST /api/tg-claude/vault/open`): one way proven → the vault key
  is kept on `tgc_vaults.open_sealed`, sealed with the server key, so it
  outlives the ~18 backend deploys a day. **CLOSE** (`…/vault/close`) wipes
  it: from then on nothing on the server opens the session.
  Wrong answers: 5 in a row, then 10 minutes' wait (`vault_wait`).
- **Everything that opens the session asks first** — `tg_vault.key_for` in
  `tg_userbot.run`, at the top of every MCP tool call (even
  `telegram_whoami`, which reads no Telegram) and before a login starts.
  Closed → `locked`; no lock yet → `vault_none`; Claude is told to tell the
  owner and not retry. **It is mandatory for every profile**: a connection
  made before the lock is refused until its person sets one, and the first
  way in re-seals that old session under the new key (`_adopt`) — the page
  advises reconnecting afterwards, because the old session lived under the
  server key and could have been copied.
- **The first way in creates the lock and leaves it open**; a further way
  needs it open (it wraps the key the open lock holds). «Qulfni o'chirish»
  (`…/vault/reset`) forgets every way and the key — only with no Telegram
  session stored, so a lost lock is: disconnect (Telegram cannot be told
  while closed — end «Safia IMS» in Telegram's «Devices»), reset, set a new
  one.
- **The page**: the «Qulf» card above the account card — not set (passkey or
  passphrase), closed (open with either), open (one «Yopish» button), and the
  ways in, each removable from its ⋮. A passkey is offered only in a real
  browser: inside Telegram or the Android app the card says so and offers
  «Brauzerda ochish»; the passphrase works everywhere. An impersonated
  session reads, never acts.
- **What it does NOT stop** (told to the operator before building): code
  deployed WHILE the lock is open, or an unlock page changed to catch the
  secret as it is typed — a server cannot fully guard against the people who
  write it. Gitea approval on `main` or a connector on a server only the
  person deploys were offered for that and not chosen.

### Connecting, for a person

1. An admin enters `api_id` / `api_hash` (my.telegram.org → «API development
   tools») once, on the page's «Telegram API» card.
2. On `/telegram-claude`: set the lock («Qulf» — a passkey or a
   passphrase), then phone → code from Telegram → password if the account
   has one. Close the lock when done; open it again to use Telegram.
3. claude.ai → Settings → Connectors → «Add custom connector», URL
   `https://production.safiacorporate.uz/api/mcp/telegram` → «Connect» →
   sign in to the IMS **in that browser window** (a browser login — the
   generated password) → «Ruxsat berish».
4. Optional: tick the chats to hide; switch on «O'qish va harakat» to let
   Claude write.

### What was not tested, and the risks the person carries

- **Telegram itself was never reached while building** — the build sandbox
  cannot open Telegram's servers. The OAuth → MCP chain, the refusals and
  the log were tested (`tests/test_tg_claude.py`); the sign-in and every
  tool against a real account were not, and the first real sign-in is the
  first test.
- **Re-asking a `pending` transcription was written from Telegram's
  documented behaviour, not seen**: the tests fake Telegram, so the first
  real voice message is its test. If Telegram does not finish an asked-again
  recording, the answer still says `pending` — it never invents an ending.
- **Claude's servers call the MCP endpoint** from Anthropic's addresses; a
  bot-protection layer in front of the site that challenges non-browser
  clients would break the connector — exempt `/api/mcp/` and
  `/.well-known/oauth-*` there if it does.
- **A userbot is a full login.** Telegram restricts accounts that behave
  like bots (mass messages, mass adds); the page says so. Whoever holds the
  session holds the account — hence sealed with the person's own key (the
  lock above), never sent to the browser, and a disconnect that logs out at
  Telegram (only while the lock is open).
- **The passkey was never tried on a real phone** — the build sandbox has a
  headless browser with no authenticator. The PRF path follows the WebAuthn
  spec (Chrome 116+, Safari 18+); the passphrase path was tested end to end.
