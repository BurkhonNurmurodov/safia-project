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

## Still to come

1. **The «API» page** — tabs and endpoints per profile, tokens copyable by
   their owner, «Profillar» for admins (see the operator's brief in the
   session of 2026-11-27).
2. **Blocks**: an owner switches off any grantable right for one admin or
   for every regular admin (later ones included); admins grant only what they
   hold. «Backup» should be blocked for regular admins on day one — a dump
   carries `super_admins` and a restore overwrites it.
3. The UI still offers the refused buttons on another admin's row; hiding
   them needs a per-row flag from the server.
