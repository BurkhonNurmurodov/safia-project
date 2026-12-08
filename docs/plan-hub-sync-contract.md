# Task Sync API Contract

Dec 8, 2026 · @Камрон

We propose connecting the Safia «Пищевая безопасность и Халяль» hub (the Hub) with Safia IMS (the Partner app), so that both apps hold the same tasks. This document introduces the Hub, describes the page we ask you to add, and sets out the API terms. Version 4 includes the IMS team's three reviews of Dec 8, 2026. How each suggestion was handled is listed under Changes after the IMS review.

## About the Hub

The Hub is Safia's internal workspace for food safety and Halal control. The Quality Control department (ДКК) and department directors use it to track and close food-safety issues across the company.

A task in the Hub is one issue that must be fixed: for example, a nonconformity found during an inspection. Each task has:

- a department, a responsible person and co-executors
- a deadline and a priority
- a link to the requirement or standard it is based on
- before and after photos and documents as evidence
- comments and a full change history
- a director who approves or returns the result

The Hub also manages HACCP protocols. These are issues discussed by the HACCP group and approved by several reviewers. For each closed task, the Hub prints a protocol with the decision, the approver and a confirmation stamp.

## What we propose

The same tasks should be visible and workable in both apps, with no copying by hand:

- A task created in either app appears in the other within seconds.
- A change made in either app reaches the other: a field edit, a status change, a comment, a photo or file, archiving or deletion.
- Both apps are equal. Either app may change any task and set any status, including closing it.

## The page in your app

We ask you to add a dedicated page in your app for these tasks. The page should let your users:

1. See the list of synced tasks with their status, department, responsible person and deadline.
2. Open a task and see its description, comments, files and photos, and its decision.
3. Create a new task.
4. Edit a task's fields, change its status, add comments, and attach files and photos.
5. Archive, restore or delete a task.

The page's design is up to you. The API terms below define only what data travels between the apps and how.

## Review and next steps

1. The IMS team reviewed the first draft on Dec 8, 2026 and sent 18 suggestions and 5 questions.
2. This version answers all of them. See Changes after the IMS review.
3. The IMS team confirmed version 4 on Dec 8, 2026, and started building its side.
4. Together we agree the schedule. Both teams then build and test, following the Before go-live checklist at the end of this document.

## Changes after the IMS review

We accept items 1–15 and the clarifications in section C as written. Items 16 and 17 are not adopted. Item 18 is replaced by a different deletion rule.

| # | IMS suggestion | Decision |
| --- | --- | --- |
| 1 | When both apps edit a field at the same time, the Hub's value wins | Accepted |
| 2 | Status and archive get their own change times; every `fieldUpdatedAt` key is listed | Accepted |
| 3 | `updatedAt` = the time of the latest change; the nightly check doesn't compare it | Accepted |
| 4 | HACCP block split into fields; decisions are add-only, with IDs | Accepted |
| 5 | Comment, file and decision IDs are UUIDs | Accepted |
| 6 | Nightly check = each app pulls and repairs only its own copy | Accepted. It also replaces the separate initial load. |
| 7 | `task.created` for a task the receiver already has is merged; every `200` carries `localId` | Accepted |
| 8 | `task.created` carries no comments or files; they follow as separate events | Accepted |
| 9 | `file.added` gets 90 s to answer, and answers only once the file is saved | Replaced: files are stored only in the Hub, so no app downloads files from the other (see Files and photos). |
| 10 | No local delete because of a `410` | Accepted |
| 11 | Deletion markers are kept and listed for good | Accepted |
| 12 | A `400` doesn't block the task's later events | Accepted |
| 13 | Only the Hub creates the next occurrence of a recurring task | Accepted |
| 14 | The «Результат:» comment has the same ID on both sides | Accepted |
| 15 | Change times in the future are refused | Accepted |
| 16 | Every person carries a Verifix employee ID | Not adopted. People are matched by name, and both apps offer `GET /directory` with their exact spellings. |
| 17 | The protocol shows in which app a decision was made | Not adopted. A decision from either app prints the same way. The receiver records the source in the task's history only. |
| 18 | The receiver may keep a hidden copy of a deleted task | Replaced. The app where the task is deleted erases it; the other app archives it (see Delivery). |
| C | Clarifications on `decision.action`, `413`, `GET /tasks/{id}` and `coowners` | Accepted |

Answers to the IMS team's questions:

1. **Verifix IDs:** the Hub doesn't store them. People are matched by name.
2. **Closing a HACCP protocol before every reviewer has decided:** intended. Either app may close it.
3. **Which tasks sync:** every Hub task, including HACCP protocols and archived tasks.
4. **Removing a photo uploaded by mistake:** an administrator in either app can remove a file, and the removal syncs (`file.removed`).
5. **Volume:** the Hub team will send the figures separately.

The IMS team's second review raised three more points, and the Hub team added one change. Version 3 includes:

- **Restored copies** give their comments, files and HACCP decisions new UUIDs (see Delivery).
- **A task that arrives already closed** creates no recurring occurrence (see Statuses).
- **Files are stored in the Hub.** IMS uploads its files to the Hub, and the Hub serves short-lived links for display. This replaces item 9 and the 90-second download limit. A 90-second limit now applies to uploads (see Files and photos).

The IMS team's third review accepted the file design and raised five more points. All five are accepted in version 4:

1. **IMS may keep its own copy of any file.** The Hub's copy is still the one the sync uses, and a removed file is deleted from IMS's copy too.
2. **A failed upload keeps its bytes in IMS** until an administrator retries it. IMS lists a file only after the Hub has confirmed its upload.
3. **Viewing files doesn't count toward the rate limit.** `GET /files/{id}` and `GET /files/{id}/link` are outside the 10-requests-per-second limit.
4. **File copies for restored tasks** have their own rules: order, retries, the 90-second limit, and answers for unknown or deleted tasks.
5. **Deletion** erases the task's file details. The files themselves stay in the Hub.

The go-live checklist has one more test: short-lived links on phones, on mobile data and plant Wi-Fi, in the Telegram mini app and the IMS Android app.

## How sync works

Each app keeps its own database. Neither app is the master: both can create and change any task, and both end up holding the same data.

1. A user changes a task in one app (the sender).
2. In the same database transaction, the sender writes an **event** describing the change to its outbox.
3. The sender POSTs the event to the other app (the receiver) within seconds.
4. The receiver saves the change and only then answers `200`. The sender marks the event delivered and sends that task's next event.
5. With no `200`, the event stays in the outbox and is retried (see Delivery).
6. Every night each app pulls the other app's task list and repairs its own copy (see Nightly reconciliation).

Rules both apps follow:

- **Everything syncs:** every Hub task, including HACCP protocols and archived tasks, plus field edits, status changes, comments, files and photos, archiving and deletion.
- **Either app may set any status**, including `done` and `rejected`, and may close a HACCP protocol. A close in one app is a full, valid close in the other.
- **The latest change wins**, field by field. When the times are equal, the Hub's value wins.
- **Comments, files and HACCP decisions are only added.** The one exception: an administrator may remove a file (`file.removed`).
- **Files are stored only in the Hub.** IMS uploads its files to the Hub and may keep its own copy.
- **Deletion:** the app where the task is deleted erases it. The other app moves it to its archive.
- **No echo.** An app never sends back a change that it received from the other app.
- **People and departments are sent as names**, as plain text.

## Authentication and transport

- **HTTPS only**, with JSON bodies encoded as UTF-8 (`Content-Type: application/json`).
- **One secret key per direction**, each at least 32 random characters. The Hub uses key A to call the Partner, and the Partner uses key B to call the Hub.
- **Header on every request:** `Authorization: Bearer <key>`. The receiver compares keys in constant time. A wrong or missing key gets `401`.
- **Key rotation:** a receiver accepts two keys at once (current and next) during a rotation, so neither side has downtime.
- **Keys are never sent in URLs, logs or chat.** They are exchanged once, through a secure channel agreed between the teams.
- **Times** are ISO 8601 in UTC with milliseconds, for example `2026-12-08T09:15:02.123Z`. **Dates** (deadlines) are `YYYY-MM-DD` and are read in Asia/Tashkent time.
- **Versioning:** every path starts with `/v1`. A breaking change gets a new version path, and both versions run in parallel until both apps have switched.

**App keys, not user keys.** Each app generates one key for the other app as a whole. No key is issued per user, and no user signs in to the other app. The `actor` in an event names the person for the receiver's history only. It grants that person no rights.

**Permissions are each app's own.** Each app's administrators decide which of their own users may see the synced tasks and what they may do: create, edit, change status, approve, archive, delete or remove files. The other app does not check those permissions again, and it accepts every valid change that arrives with the key.

## Endpoints each app implements

Both apps expose the first four endpoints below under their own base URL. The four file endpoints exist only in the Hub, because the Hub stores all files. The Hub's base URL is `https://safiya-directors-hub.safiadkk06.chatgpt.site/hub/api/partner-sync/v1`. IMS chooses its own base URL and sends it to the Hub team.

| Method | Path | Where | Purpose | Success response |
| --- | --- | --- | --- | --- |
| `POST` | `/events` | Both apps | Receive one event. | `200` with `{"ok":true,"localId":"…","duplicate":false}`. Every `200` carries `localId`, duplicates included. |
| `GET` | `/tasks?cursor=…&limit=200` | Both apps | List every task, including archived ones, and every deletion marker ever made. Used by the nightly pull. | `200` with `{"tasks":[TaskSummary],"nextCursor":"…"\|null}` |
| `GET` | `/tasks/{id}?side=hub\|partner` | Both apps | Return one full task. `side` says whose ID `{id}` is. | `200` with a full Task object |
| `GET` | `/directory` | Both apps | The exact spelling of this app's people's and departments' names. | `200` with `{"people":[{name,department,title}],"departments":[{name}]}` |
| `POST` | `/files` | Hub only | Upload one file from IMS (multipart, up to 20 MB). | `200` with the full FileMeta, including `url` |
| `GET` | `/files/{id}` | Hub only | Download one file's bytes. This is the file's permanent `url`. | `200` with the bytes and their `Content-Type` |
| `GET` | `/files/{id}/link` | Hub only | Get a link that opens the file without a key for 15 minutes. | `200` with `{"url":"…","expiresAt":"…"}` |
| `POST` | `/files/{id}/copy` | Hub only | Copy a file to a restored task under a new ID. Body: `{task, newId}`. | `200` with the new FileMeta |

`localId` is the receiver's own ID for the task. An app that doesn't yet know the other app's ID for a task stores it from the `localId`, from an event's `task`, or from the other app's TaskSummary.

**TaskSummary** is a short form used for comparison: `ids`, `deleted`, `archived`, `status`, `haccpRound`, `fieldUpdatedAt`, `commentIds`, `fileIds`, `removedFileIds` and `decisionIds`. A deletion marker is listed as `{ids, deleted:true, deletedAt}`. The cursor is opaque: the caller passes back the `nextCursor` it received, until `nextCursor` is `null`.

The 1 MB body limit applies to requests only. Responses, such as a full task from `GET /tasks/{id}`, may be larger.

## Task object

A full task looks the same in both directions. A field marked **editable** can be changed from either app and travels in `task.updated`.

| Field | Type | Rules | Editable |
| --- | --- | --- | --- |
| `ids` | `{hub: string\|null, partner: string\|null}` | Each app's own ID for the task, at most 100 characters. The creating app fills in its own; the other is added after the first delivery. | No |
| `number` | string | The display number from the creating app, for example `КР-042-1A2B`. | No |
| `kind` | `"task"` \| `"haccp"` | `haccp` = a HACCP protocol. | No |
| `title` | string | Required, 1–300 characters. | Yes |
| `description` | string | Up to 20,000 characters. | Yes |
| `department` | `{name}` | Department name. An unknown name goes to «Уточнить отдел». | Yes |
| `owner` | `{name}` | Responsible person, full name. | Yes |
| `coowners` | `[{name}]` | Co-executors. The list is replaced as a whole. | Yes |
| `reviewer` | `{name}` \| null | Person who approves the result. | Yes |
| `due` | `YYYY-MM-DD` \| null | Deadline. | Yes |
| `priority` | `normal` \| `high` \| `critical` | Default `normal`. | Yes |
| `standard` | string | Requirement or standard reference, up to 300 characters. | Yes |
| `recurrence` | `none` \| `daily` \| `weekly` \| `monthly` | Repeat schedule. | Yes |
| `help` | string | «Нужна помощь» note, up to 2,000 characters. Empty = no help needed. | Yes |
| `status` | see Statuses | Changes only through `task.status_changed`. | Via status event |
| `decision` | `{id, action, note, by:{name,title}, at}` \| null | The latest approval decision. `action` is `done`, `revision` or `rejected`, and equals the status it comes with. | Via status event |
| `archived` | boolean | Changes only through `task.archived` and `task.unarchived`. | Via archive events |
| `recurrenceOf` | `{hub, partner}` \| null | Set by the Hub on the next occurrence of a recurring task: the IDs of the task it follows. | No |
| `haccp.participants` | `[{name}]` | HACCP group members on this protocol. Replaced as a whole. | Yes |
| `haccp.reviewers` | `[{name}]` | People who must decide. Replaced as a whole. | Yes |
| `haccp.result` | string | The submitted result. | Yes |
| `haccp.correctiveMeasures` | string | Corrective measures. | Yes |
| `haccp.urgent` | boolean | Urgent protocol. | Yes |
| `haccp.round` | integer ≥ 1 | The current round. It only grows: the receiver keeps the larger number. | Via status event |
| `haccp.decisions` | `[{id, by:{name,title}, action, note, at, round}]` | Reviewers' decisions. `action` is `done` or `revision`. | Add only |
| `comments` | `[{id, author:{name}, text, at}]` | Text up to 20,000 characters. | Add only |
| `files` | `[FileMeta]` | Stored in the Hub; IMS may keep its own copy. See Files and photos. | Add; admin removal |
| `createdAt` | ISO time | When the task was created. | No |
| `updatedAt` | ISO time | The latest of the `fieldUpdatedAt` times and the `at` of the newest comment, file or HACCP decision. For display only; never compared. | No |
| `fieldUpdatedAt` | `{key: ISO time}` | One change time per key (listed below). This drives “latest change wins”. | No |

The `haccp.*` fields exist only when `kind` is `haccp`.

**Keys of `fieldUpdatedAt`.** `fieldUpdatedAt` has one time for each of these keys. The `changes` of a `task.updated` use the same keys, except `status` and `archived`, which change only through their own events. `decision` shares the time of `status`.

```
title, description, department, owner, coowners, reviewer, due, priority,
standard, recurrence, help,
haccp.participants, haccp.reviewers, haccp.result, haccp.correctiveMeasures, haccp.urgent,
status, archived
```

**IDs.** Every comment, file and decision `id` is a UUID created by the app that made it. Task IDs remain each app's own.

**Lists.** `coowners`, `haccp.participants` and `haccp.reviewers` are replaced as a whole. If both apps change the same list at the same time, the later list wins.

**HACCP rounds.** The current round's decisions are those whose `round` equals `haccp.round`. A new round removes nothing.

**Names.** A name is the person's full name exactly as the other app spells it, for example `Цой Татьяна Вильгельмовна`. Each app sends the spelling given by the other app's `GET /directory`. The receiver matches on the exact name, ignoring case and repeated spaces. An unmatched name is still stored and shown as text.

## Statuses

Both apps use exactly these six status codes. The Partner may show its own labels, but it sends and receives only these codes.

| Code | Hub label | Meaning |
| --- | --- | --- |
| `new` | Новая | Created, and work has not started. |
| `progress` | В работе | Work is in progress. |
| `review` | На проверке | The result was submitted and waits for a decision. |
| `revision` | Доработка | Returned for rework. |
| `done` | Выполнено | Approved and closed. |
| `rejected` | Отклонено | The result was rejected and the task is closed. |

Rules:

- **Either app may move a task to any status, from any status.** The receiver applies the change as sent and does not re-check its own workflow rules. Each app decides which of its own users may set `done`, `revision` or `rejected`.
- **Moving to `done`, `revision` or `rejected` carries a `decision`.** The decision gives who decided (`by.name`, `by.title`), when (`at`) and an optional `note`. The receiver shows it as a normal approval. On the Hub, a decision made in IMS prints exactly like one made in the Hub, with the «SAFIYA · ПОДТВЕРЖДЕНО В СИСТЕМЕ» stamp. The receiver records the event's `origin` in the task's history. No signature image is sent.
- **Moving to `review` carries the submitted result** in `resultText`. Both apps add it as a comment that starts with «Результат:», with `id` = the event's `eventId`. The sender creates that comment the same way when its own user submits. The comment is added even when the status in the same event loses on time.
- **Moving back from `done` or `rejected`** clears `decision` on both sides. The reason goes in `note`.
- **HACCP decisions:** each reviewer's decision is a `task.status_changed` event with `haccpDecision` and no `status`. It doesn't touch the status or its time. A decision is added even when a status in the same event loses on time.
- **HACCP close:** a protocol set to `done` by either app closes in both apps, even if some listed reviewers have not decided.
- **HACCP resubmission:** a new round travels as a move to `review` with `haccpRound` = the new round number.
- **Recurring tasks:** only the Hub creates the next occurrence, whichever app closed the task, and at most once per task. It does so only when a task it already holds changes to `done`, through `task.status_changed` or a status the nightly pull merges. A task the Hub first receives already closed, through `task.created` or a pull, creates no occurrence. The Hub sends the occurrence as a normal `task.created` with `recurrenceOf` set. IMS never creates occurrences.

## Events

Every change is one event, sent as `POST /events`. Each event uses the same envelope.

```json
{
  "eventId": "5b1e0c6a-3f7d-4a52-9d0e-2c8b7f41a9e3",
  "type": "task.updated",
  "origin": "hub",
  "occurredAt": "2026-12-08T09:15:02.123Z",
  "actor": { "name": "Цой Татьяна Вильгельмовна", "title": "Директор ДКК" },
  "task": { "hub": "9f3c…", "partner": "P-1042" },
  "data": { }
}
```

- `eventId`: a UUID the sender creates once. A retry resends the same `eventId`. It is also the ID of the «Результат:» comment (see Statuses).
- `origin`: `hub` or `partner`, the app where the change was made. It is never the relaying app.
- `occurredAt`: when the user made the change, not when the event was sent. An `occurredAt` more than 5 minutes ahead of the receiver's clock gets `400 invalid_event`.
- `actor`: the person who made the change, shown in the receiver's history.
- `task`: the task's IDs that the sender knows. The receiver finds the task by its own ID if present, otherwise by the sender's ID.

| `type` | `data` contents |
| --- | --- |
| `task.created` | `{ "task": <full Task object> }`, with `comments: []` and `files: []`. Right after it, the sender sends each existing comment as `comment.added`, oldest first. Its files follow as `file.added` from the Hub, or as uploads with `POST /files` from IMS. HACCP decisions stay inside the task. A `task.created` for a task the receiver already has (matched by `ids`) is merged by the normal rules and answered `200`. |
| `task.updated` | `{ "changes": { "<key>": <new value>, … } }`, using the editable `fieldUpdatedAt` keys only |
| `task.status_changed` | `{ "status"?, "resultText"?, "decision"?, "note"?, "haccpDecision"?, "haccpRound"? }`. `status` may be left out only when the event carries a `haccpDecision`. |
| `comment.added` | `{ "comment": { "id", "author":{name}, "text", "at" } }` |
| `file.added` | `{ "file": <FileMeta> }`, sent by the Hub only. IMS uploads its files with `POST /files` instead. |
| `file.removed` | `{ "fileId", "reason" }`, sent only when an administrator removes a file |
| `task.archived` | `{ }` |
| `task.unarchived` | `{ }` |
| `task.deleted` | `{ "reason"? }` |

Example: the Partner moves a task to done.

```json
{
  "eventId": "e2a7c1d4-8b3f-4e6a-9f20-6d5c3b1a7e98",
  "type": "task.status_changed",
  "origin": "partner",
  "occurredAt": "2026-12-08T11:02:40.000Z",
  "actor": { "name": "Маматов Максуджон", "title": "Директор по производству" },
  "task": { "hub": "9f3c…", "partner": "P-1042" },
  "data": {
    "status": "done",
    "decision": {
      "id": "3c9e5b72-1f4d-4a8e-b6c0-2d7f9a1e5b34",
      "action": "done",
      "note": "",
      "by": { "name": "Маматов Максуджон", "title": "Директор по производству" },
      "at": "2026-12-08T11:02:40.000Z"
    }
  }
}
```

A deadline extension request is internal to each app. Only the approved new deadline syncs, as `task.updated` with `due`.

## Files and photos

**The Hub stores every file.** The Hub's copy of a file is the one the sync uses. IMS may also keep its own copy of any file. It may keep the bytes of its own uploads after the Hub's `200`, and it may fetch a Hub file from `url` in the background, never while answering an event. When a file is removed (`file.removed`), IMS deletes its own copy too. An event never contains file bytes.

**FileMeta:** `{ id, name, mimeType, size, sha256, stage, uploadedBy:{name}, at, url }`

- `id`: a UUID created by the app where the file was uploaded.
- `stage`: `before` (photo before the fix), `after` (photo after the fix) or `document`.
- `size`: at most 20 MB (20,971,520 bytes). A larger file gets `413`.
- `mimeType`: one of `image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`, `video/mp4`, DOCX (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`) or XLSX (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`).
- `url`: the file's permanent address in the Hub, `https://safiya-directors-hub.safiadkk06.chatgpt.site/hub/api/partner-sync/v1/files/{id}`. The Hub sets it. Opening it requires the key, like every other call.

**A file uploaded in the Hub.** The Hub sends `file.added` with the full FileMeta, including `url`. IMS saves the metadata and answers `200`. It does not download the file.

**A file uploaded in IMS:**

1. IMS sends the file to the Hub with `POST /files`, as `multipart/form-data` with three parts: `task` (the task's IDs), `meta` (the FileMeta without `url`) and `file` (the bytes). IMS creates the file's `id`, so a retried upload never creates a second file.
2. The Hub checks the bytes against `sha256`, saves the file and attaches it to the task. It then answers `200` with the full FileMeta, including `url`. A repeated upload with the same `id` gets `200` with the same FileMeta.
3. IMS saves the FileMeta. It may keep the bytes as its own copy. Until that `200`, the bytes stay only in IMS's outbox, and the upload is retried like any event.
4. The upload counts as one of the task's events. It is sent in order, after the task's `task.created`, and the Hub answers within 90 seconds.
5. The Hub sends no `file.added` back for an upload, because the `200` already carries the FileMeta.

**A failed upload.** An upload that fails, after 72 hours or on a `400` or `413`, keeps its bytes in IMS, and the task's next events go on. The administrator's retry button sends it again. IMS lists a file in its TaskSummary and in its full Task only after the Hub's `200` for its upload.

**Unknown or deleted tasks.** An upload or copy for a task the Hub doesn't have gets `404 task_unknown`. One for a task deleted in the Hub gets `410 task_deleted`.

**Showing a file to IMS users.** IMS users open files through IMS, never through the permanent `url`. IMS has three options:

- show IMS's own copy of the file;
- fetch the file from `url` with its key and pass it on to the user;
- call `GET /files/{id}/link`, which returns `{url, expiresAt}`: a link that opens without a key for 15 minutes, so a phone or the Telegram mini app can show the photo directly.

**Removing a file.** Only an administrator may remove a file, for example a photo uploaded by mistake.

- An IMS administrator's removal goes to the Hub as `file.removed`. The Hub deletes the file's bytes and metadata.
- A Hub administrator's removal goes to IMS as `file.removed`. IMS deletes the metadata.
- Both apps list the removed ID in `removedFileIds`, so the file is never added back.

**Files of deleted tasks.** When a Hub user deletes a task, the Hub erases the task but keeps its files. That way the copy archived in IMS can still open its photos and documents. When IMS deletes a task, the Hub archives the task together with its files.

**Files of restored copies.** When IMS restores an archived task, it copies each file with `POST /files/{id}/copy` and the body `{task, newId}`. The Hub copies the bytes under the new ID and answers with the new FileMeta. The copy is one of the restored task's events: it is sent in order, after the copy's `task.created`, and the Hub answers within 90 seconds. It works for files whose task the Hub has erased. A repeated copy with the same `newId` gets `200` with the same FileMeta. The Hub sends no `file.added` back for a copy.

The nightly pull never downloads files. Signature images and the organisation seal are not synced.

## Delivery

**Delivered = `200`.** A change counts as delivered only when the receiver answers `200`. The receiver answers `200` only once the change is saved, files included.

**Outbox.** The sender saves each event to an outbox table in the same transaction as the change itself. A change is never saved without its event, and an event is never sent for a change that failed.

**Retries.** An event is retried until the receiver confirms it. The retry waits are 30 s, 1 min, 2 min, 5 min, 15 min and 30 min, then hourly for up to 72 hours. After 72 hours the event is marked failed and the app's administrator is alerted. The nightly pull then repairs that task, except for an upload (see Files and photos).

**Order.** Events for the same task are sent one at a time, oldest first. A task's next event is sent only after the previous one gets `200`. A waiting event holds up only its own task, not other tasks.

**Failed events.** After a `400` or `413`, the sender marks that event failed, alerts its administrator, and goes on to the task's next event. One exception: if the failed event is a `task.created`, the task's queue waits until the administrator retries it. Each app gives its administrator a retry button.

**Duplicates.** The receiver remembers each `eventId` for at least 30 days. An event it has already applied gets `200` with `"duplicate":true` and the `localId`, and nothing changes.

**Unknown task.** An event for a task the receiver has never seen gets `404` with `"code":"task_unknown"`. The sender then sends a `task.created` with the current task, followed by its comments, its files and the waiting event.

**Latest change wins.** For every key in `fieldUpdatedAt`, the receiver keeps the time that key last changed. For an incoming change:

- **Later time:** the value is updated, and the new time is stored.
- **Equal time:** the value from `origin: hub` wins. IMS applies an equal-time Hub change; the Hub keeps its own value against an equal-time IMS change.
- **Earlier time:** the value is left as is, and the receiver still answers `200`.

Comments, files and HACCP decisions are merged by `id`. Both apps keep their server clocks synced with NTP.

**No echo.** A change applied from a received event, or by the nightly pull, never goes into the receiver's outbox, so it is not sent back. A new change that follows from it, such as the next occurrence of a recurring task, is a new event.

**Deletion.**

- The app where a user deletes a task erases the task, its comments, its history and its file details. The files themselves stay in the Hub (see Files of deleted tasks). It keeps a deletion marker (both IDs and the deletion time) for good, and `GET /tasks` lists every marker.
- The app that receives `task.deleted` doesn't erase the task. It moves it to its archive, marked as deleted in the other app («Удалена в IMS» or «Удалена в Hub»), and stops syncing it. `GET /tasks` lists it as `deleted: true`, and further events for it get `410`.
- Restoring such a task creates a **new** task: a copy with a new ID in the restoring app, sent to the other app as `task.created` with the other app's ID empty, followed by its comments and files. The archived original and the deletion marker stay as they are, so the old task never comes back. The copy's comments, files and HACCP decisions get new UUIDs. Their text, authors, times and file bytes are copied unchanged, and the copied files are stored in the Hub under their new IDs (see Files and photos).
- A `410` never causes a local delete. The sender drops the event and sends nothing more for that task. It shows the task to its users as deleted in the other app, and alerts its administrator. The task is archived only on a `task.deleted` event or by the nightly pull.

## Nightly reconciliation

Each app pulls the other app's task list every night and repairs only its own copy. The Hub pulls at 02:00 and IMS at 03:00, Asia/Tashkent time. Each app also lets its administrator run the pull on demand.

The pull pages through the other app's `GET /tasks`. For each TaskSummary:

| The other app | This app | This app does |
| --- | --- | --- |
| `deleted: true` | Has the task, not yet archived as deleted | Archives it as deleted in the other app and stops syncing it |
| `deleted: true` | Has a deletion marker, or has it archived as deleted | Nothing |
| Has the task | Has a deletion marker | Nothing. The other app sees the marker in its own pull. |
| Has the task | Doesn't have it, no marker | `GET /tasks/{id}` and creates the task. Files stay in the Hub. |
| Has the task | Has it; `fieldUpdatedAt`, `commentIds`, `fileIds`, `removedFileIds`, `decisionIds` or `haccpRound` differ | `GET /tasks/{id}` and merges by the event rules |

A task that exists only in this app, with no marker in the other app, is left alone: the other app's pull creates it. Nothing goes into the outbox, so nothing is echoed.

The pull checks what it reads exactly as `POST /events` does, including the 5-minute future limit. A field that fails the check is skipped and reported, and the rest of the task is still merged.

Each run writes a report: tasks checked, tasks repaired, errors. When anything was repaired or failed, the administrator is alerted.

**Initial load:** each app's first pull, run on demand, brings across all of the other app's existing tasks. No separate initial-load code is needed.

## Errors

An error response is `{"error":{"code":"…","message":"…"}}`. `message` is for people and may be in Russian; `code` is for programs.

| HTTP | `code` | Meaning | Sender does |
| --- | --- | --- | --- |
| `200` | — | Applied, or a duplicate that was already applied. An event answer always carries `localId`. | Mark the event delivered and send the task's next event. |
| `400` | `invalid_event` | The event breaks this contract (a missing field, a bad value, a time more than 5 minutes ahead). | Mark it failed, alert the administrator, go on to the next event. For a `task.created`, wait for the administrator's retry. |
| `401` | `unauthorized` | Missing or wrong key. | Retry on the normal schedule and alert the administrator. |
| `404` | `task_unknown` | The receiver doesn't have the task. | Send `task.created`, its comments and its files, then the event again. |
| `404` | `file_not_found` | A file call for a file the Hub doesn't have. | Keep the metadata, mark the file unavailable, don't retry. |
| `410` | `task_deleted` | The task was deleted in the receiving app. | Drop the event, send nothing more for the task, show it as deleted in the other app, alert the administrator. Never delete locally. |
| `413` | `too_large` | An event body over 1 MB, or an uploaded file over 20 MB. | Same as `400`. |
| `422` | `file_mismatch` | An uploaded file doesn't match its `sha256`. | Upload again on the normal schedule. |
| `429` | `rate_limited` | Too many requests. The `Retry-After` header gives the wait in seconds. | Wait, then retry. |
| `5xx` or timeout | — | The receiver failed or was unreachable. | Retry on the normal schedule. |

A receiver answers within 10 seconds. The exceptions are `POST /files` and `POST /files/{id}/copy` (90 seconds) and `GET /files/{id}`. The sender treats a longer wait as a timeout. Limit: 10 requests per second per caller. `GET /files/{id}` and `GET /files/{id}/link` are not counted in that limit.

## Before go-live

- [ ] IMS sends its base URL.
- [x] The Hub team sends its host name: safiya-directors-hub.safiadkk06.chatgpt.site.
- [ ] Both teams exchange keys A and B through a secure channel.
- [ ] Both apps offer `GET /directory`, and each sends names in the other's spelling.
- [ ] Both apps sync their server clocks with NTP.
- [ ] Each side's firewall or anti-bot layer lets the other's server calls through. Test this from the real servers with the real keys.
- [ ] Joint test on test copies of both apps:
  - [ ] Create a task on each side, edit it, set every status, add a comment and a photo.
  - [ ] Edit the same field in both apps in the same second: both end with the same value.
  - [ ] A task whose comments total over 1 MB syncs.
  - [ ] A 20 MB video uploaded in IMS is stored in the Hub, and an IMS user can open it through a short-lived link.
  - [ ] A short-lived link opens on a phone on mobile data and on the plant Wi-Fi, inside the Telegram mini app and the IMS Android app.
  - [ ] An administrator removes a photo: it disappears in both apps and doesn't come back.
  - [ ] Close the same recurring task in both apps at once: exactly one next occurrence appears.
  - [ ] A HACCP reviewer's decision and a status change made at the same time in the other app: both are kept.
  - [ ] Delete a task in each app: it is erased there and archived in the other. Restoring it from the archive creates a new task in both apps.
  - [ ] Delete a task while the other app is offline for more than 72 hours: after both nightly pulls, it is erased in one app, archived in the other, and doesn't come back.
  - [ ] Take one app offline for 10 minutes while changes are made: nothing is lost after it returns.
- [ ] Initial load: each app runs its first pull on demand.
