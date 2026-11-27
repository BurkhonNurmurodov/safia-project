# Owners among the admins (2026-11-27)

**Never move this record into a topic file.** «Yordamchi» reads `CLAUDE.md`
and every `docs/*.md` except `plan-*.md` (`services/assistant_docs.py`), and
regular admins use «Yordamchi»: the operator's rule is that other admins must
not even know owners exist. Code comments point here, never to a topic file.

## The relation (the operator, 2026-11-27)

> The super admin should be able to block the admins rights. Until then
> they're pretty much the same. One admin can't login as another nor change
> permissions of the another or delete the profiles of another. In short they
> can't do anything over each other. Only in things related permissions and
> profiles. But on other pages they can re-write each other's changes.
> But the super admin can do anything over regular admins.

Settled with the operator the same day:

- **Owners** (`super_admins`, by Telegram ACCOUNT): Burkhon Nurmurodov and
  Abbos Mustafakulov, seeded once by `startup.seed_owners` from
  `admin_guard.SEED`. No screen adds one — a third owner is a deliberate edit.
- **Between regular admins**, on permissions and profiles, nobody acts on
  another's ADMIN profile: no «log in as», no password reveal / reset /
  rename / disable / sign-out / delete, no profile edit, delete, unassign,
  role switch or photo, no grant written to their profile or account, no
  account deletion. Their OTHER profiles (a brigadir profile on the same
  account) stay every admin's to manage — the operator's answer.
- **Making or taking away admin** is an owner's alone: creating an admin
  profile, switching a profile into or out of admin, adding / approving /
  removing the admin role on an account. A request to become an admin goes to
  the owners only (bot card and `/pending`), and only an owner's tap approves
  it. Rejecting stays open to any admin who has the card (only owners do).
- **Owners do anything to a regular admin, nothing to each other** («equals»).
- **An impersonated session is never an owner's** (`imp` in the JWT), and
  inside one nobody counts as "self" either.
- **Hidden**: a refusal reads «Another admin's profile cannot be changed» —
  the regular admins' own rule, nothing more. «Jurnal» hides from a non-owner
  every row an owner made on an admin target (`admin:*` profile keys, admin
  accounts) and every `owner.*` action, in the list, the counts, the export
  and the single row (`routers/logs._owners_hidden`). No response to a
  non-owner names owners.

`services/admin_guard.py` is THE answer; every door calls it:
`profiles.py` (create, update, switch-role, delete, unassign, every
web-login action through `_web_guard`, bulk logins, photo set / delete),
`admin.py` (add / edit / remove a role on an account, delete an account,
`PUT /capabilities`, `POST /capabilities/copy`), `telegram_bot.py`
(registration fan-out, `/pending`, the approve button). Tests:
`tests/test_admin_guard.py`.

## Blocks — rights switched off for regular admins (2026-11-27)

The operator: «Super admins should be able to block the permissions of the
regular admins» and «admins should be able to give permissions (that they
have only)». Settled: per admin AND for every regular admin at once (`*`,
admins made later included); anything grantable can be switched off.

- **Where**: a third view of the Permissions tab, «Adminlar», offered only
  when `/api/my-capabilities` says `owner: true` (sent to owners alone).
  `pages/admin/AdminRights.jsx`: the target («Barcha adminlar» or one admin —
  owners are never listed), then the whole catalog as a tree; a tick = off; on
  one admin what is off for everyone shows ticked and locked. Saving replaces
  that target's set (`PUT /api/admin/rights`, `routers/admin_rights.py`; both
  routes answer **404** to anyone but an owner). The «API» page is offered as
  `page.view.api` though it is no grant.
- **How a block bites** (`admin_guard.blocked_caps`, cached 30 s; `admin_blocks`):
  `capabilities.caller_caps` hands an admin the catalog LESS their blocks, so
  `has_cap`, `require_cap`/`require_tab`, `is_admin_or`, `page_admin`,
  `leaders_admin`, `capability_tabs` all follow; `caller_denied_pages` returns
  an admin's blocked `page.view.*` pages and `role_can_access` now denies an
  admin those (only those). The browser follows the same answers:
  `canAccessPage` applies `deniedPages` to admins, `adminAllows`, the
  sidebar's admin rows, `RequireTab`, `RequireProfilesManage` and the
  launcher read an admin's `capTabs` (everything not blocked; empty only while
  loading). A blocked page or tab simply is not there — no message names a block.
- **Never on an owner**, `*` included; a «log in as» session is the impersonated
  admin's, blocks and all.
- **Grant only what you hold**: `PUT /admin/capabilities` refuses any grant,
  revoke or deny of a right switched off for the caller («Only rights you hold
  can be granted»); `POST /admin/capabilities/copy` leaves those rights out of
  the mirror (the targets' own stay as they were); `PUT /admin/page-access`
  keeps the role ticks of a blocked page as they were.
- **Hidden**: writes are `owner.rights` in «Jurnal» (hidden from non-owners by
  action); the capability audit never sees blocks (own table).
- **Still open**: ~75 direct `role === "admin"` checks in the browser and ~95
  in the server short-cut individual buttons and handler branches; a blocked
  admin may still SEE such a button on a page they can open, and the server
  refuses it only where the endpoint goes through the guards above (every
  page and admin-panel door does). «Backup» is not blocked by default — the
  operator decides (a dump carries `super_admins` / `admin_blocks`, a restore
  overwrites them).

## The «API» page is the owners' (2026-11-27, evening)

The operator: «I've changed my mind. The API page is only for super admins and
only they can grant this access to anyone.»

- `api_tokens.manages` = `admin_guard.is_owner`: only an owner sees every
  token, runs «Profillar», makes tokens for others. `page.admin.api` left the
  catalog (no grant reaches it).
- A REGULAR admin no longer has the page: `caller_denied_pages` adds `api` for
  an admin who is no owner unless their admin profile has a tab on «Profillar»
  — an owner may give one, like to anybody (`_target_profile` refuses only an
  owner's own profile; the picker lists regular admins' profiles).
- Tokens: an owner's admin profile has every API; a regular admin's has the
  tabs given to it; a token from before profile keys is alive only while its
  account is an owner's (`api_tokens._legacy_tabs`).
- Every owner action on the page is `owner.api` in «Jurnal» (hidden from
  other admins). The «API» row left the owners' blocking screen — nothing to
  block once the page is the owners' by default.
- The topic file (docs/ext-api.md) says «a closed list of managers», never
  owners — «Yordamchi» reads it.

## Still to come

1. ~~The «API» page~~ — built in v4.685.0 (docs/ext-api.md, «Access per profile and per API»).
2. ~~Blocks~~ — built (above).
3. The UI still offers the refused buttons on another admin's row; hiding
   them needs a per-row flag from the server.
