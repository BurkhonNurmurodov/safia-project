# Task Sync API — change 5.1: task number and country

28 дек. 2026 г. · @Камрон

Change 5.1 to the Task Sync API Contract (version 5) adds the task’s country as a new editable field and returns the Hub’s task number in every answer to `POST /events`. Both changes are additive: the path stays `/v1`, and nothing that IMS sends today stops working.

## Summary

| What | Where it travels | Who changes it | Live in the Hub |
| --- | --- | --- | --- |
| `number` in the Task object | Hub → IMS, as today | Only the Hub | Already live (unchanged) |
| `number` in the `POST /events` answer | Hub → IMS | Only the Hub | From the Hub’s deploy of 5.1 |
| `country` received from IMS | IMS → Hub | Either app | From the Hub’s deploy of 5.1 |
| `country` sent to IMS | Hub → IMS | Either app | After IMS confirms its side is ready |

Why: Hub tasks belong to Uzbekistan or Kazakhstan, and the Hub card shows it (for example «КЗ · Казахстан»). Today the sync drops that value, so IMS cannot show it, and every task IMS creates lands in the Hub as Uzbekistan.

## Task number

The Hub’s display number of a task is the `number` field. The Hub shows it in a short form: `КР-048-1A2B` appears on the Hub card as «№48». HACCP protocols are numbered `НАССР-012`. IMS may show either the full number or the short form (`№` + the digits without leading zeros).

Where IMS receives it:

- **Full Task object** — in `task.created` from the Hub and in `GET /tasks/{id}`. This is unchanged from version 5.
- **Every 200 answer to `POST /events`** — new in 5.1. Duplicates carry it too:

```json
{"ok": true, "localId": "6f1c…", "number": "КР-048-1A2B", "duplicate": false}
```

**Tasks created in IMS.** The Hub gives every task its own `КР-` number and does not take the `number` IMS sends in `task.created`. IMS keeps its own number. It learns the Hub’s number from the answer to that `task.created`, with no extra call.

This clarifies the `number` row of the Task object: in the Hub, `number` is always the Hub’s own number. It is not editable, as before.

## Country field

`country` is a new row of the Task object. It follows the same rules as the other editable fields.

| Field | Type | Rules | Editable |
| --- | --- | --- | --- |
| `country` | `"UZ"` \| `"KZ"` | The country the task belongs to: ISO 3166-1 alpha-2 code. Default `"UZ"`. The Hub shows «УЗ · Узбекистан» or «КЗ · Казахстан». | Yes |

Where `country` appears:

- **Task object** — in `task.created` and `GET /tasks/{id}`, in both directions.
- **`task.updated`** — as the key `country` in `changes`, for example `{"changes": {"country": "KZ"}}`.
- **`fieldUpdatedAt`** — a new key `country`, in the full Task and in TaskSummary. Latest change wins; on equal times the Hub’s value wins.

Rules on receipt:

- The Hub reads the code without regard to case: `"kz"` and `"KZ"` are the same.
- Any other value gets `400 invalid_event` with the message `country: UZ или KZ`.
- A `task.created` without `country` creates a task in Uzbekistan, as today.
- A change of `country` in IMS shows in the Hub’s task history as a change made in IMS.

## Compatibility and rollout

The Hub sends `country` to IMS only after IMS confirms that its side reads it. Until then, IMS sees no new key anywhere except `number` in event answers, and the nightly comparison is unchanged.

1. **The Hub deploys 5.1.** From then on it accepts `country` from IMS and returns `number` in every event answer. The Hub team tells IMS the date.
2. **IMS builds its side:**
   - accept `country` in a Task, in `task.updated` and in `fieldUpdatedAt`, and store it;
   - show it on the synced-tasks page and let users set it;
   - send it when an IMS user changes it, and list it in IMS’s own Task and TaskSummary;
   - optionally store the Hub’s `number` from event answers and show it.
3. **IMS tells the Hub team it is ready.** The Hub team then switches on sending `country`.
4. **First night after the switch: a one-time backfill.** Every Hub TaskSummary gains a `country` time, so IMS’s 03:00 pull sees a difference on every task and fetches each one once with `GET /tasks/{id}`. That is expected, and later nights compare as usual.

IMS’s JSON reading must tolerate the extra `number` key in event answers. Standard JSON parsers do.

## Examples

An IMS user moves a task to Kazakhstan. IMS sends to the Hub:

```json
{
  "eventId": "9b2e4c1a-7f3d-4e5b-8a6c-1d2e3f4a5b6c",
  "type": "task.updated",
  "origin": "partner",
  "occurredAt": "2027-01-10T09:15:02.123Z",
  "actor": {"name": "Иванов Иван", "title": "Инженер"},
  "task": {"hub": "6f1c…", "partner": "IMS-1042"},
  "data": {"changes": {"country": "KZ"}}
}
```

The Hub answers:

```json
{"ok": true, "localId": "6f1c…", "number": "КР-048-1A2B", "duplicate": false}
```

Part of a full Task from the Hub after the switch:

```json
{
  "ids": {"hub": "6f1c…", "partner": "IMS-1042"},
  "number": "КР-048-1A2B",
  "title": "Внедрить контроль ГП в цехе",
  "country": "KZ",
  "fieldUpdatedAt": {"title": "2026-12-20T10:00:00.000Z", "country": "2027-01-10T09:15:02.123Z", "…": "…"}
}
```

## Joint test

- [ ] A task created in IMS with `country: "KZ"` shows «КЗ · Казахстан» in the Hub, and IMS stores the `number` from the answer.
- [ ] A task created in IMS without `country` arrives in the Hub as Uzbekistan.
- [ ] Changing the country in IMS changes it in the Hub, and the reverse after the switch.
- [ ] Both apps change the country of one task in the same second: both end with the Hub’s value.
- [ ] `"country": "RU"` gets `400 invalid_event`.
- [ ] After the switch, one night’s pull fills the country of every existing task in IMS.
