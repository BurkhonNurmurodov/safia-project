# Telegram → Claude

## The Telegram connector for Claude (`/telegram-claude`, 2026-12-18)

The IMS is a **connector between a person's own Telegram account and Claude**
(claude.ai, Claude Desktop, the Claude phone app). The person signs their
Telegram account in on the IMS — a «userbot»: the IMS holds a Telegram
session for that account, like one more logged-in device — and adds the IMS
to Claude as a custom connector. Claude then reads, and if allowed acts in,
that account through 19 tools. Nothing happens unless the person asks Claude.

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
- **`services/tg_tools.py` — the 19 tools**: `telegram_whoami`,
  `telegram_list_chats`, `telegram_read_messages`,
  `telegram_search_messages`, `telegram_get_chat_info`,
  `telegram_list_members`, `telegram_find`, `telegram_download_media` (an
  image ≤ 5 MB is shown to Claude, text ≤ 300 KB read, else a blob ≤ 10 MB);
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

### Connecting, for a person

1. An admin enters `api_id` / `api_hash` (my.telegram.org → «API development
   tools») once, on the page's «Telegram API» card.
2. On `/telegram-claude`: phone → code from Telegram → password if the
   account has one.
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
- **Claude's servers call the MCP endpoint** from Anthropic's addresses; a
  bot-protection layer in front of the site that challenges non-browser
  clients would break the connector — exempt `/api/mcp/` and
  `/.well-known/oauth-*` there if it does.
- **A userbot is a full login.** Telegram restricts accounts that behave
  like bots (mass messages, mass adds); the page says so. Whoever holds the
  session holds the account — hence sealed at rest, never sent to the
  browser, and a disconnect that logs out at Telegram.
