# Command Center: how to update it with SQL

The admin home page (`/admin`) is the Command Center. Every word on it comes
from five tables in the Supabase project **kindly-put-rooms**. Nothing is
hardcoded, so whatever you write here shows up on the next page load.

- Run the SQL in the Supabase SQL editor, or over any connection that uses the
  database owner or the `service_role` key. These tables are admin only: row
  level security is on and clients can never read them.
- `updated_at` is set automatically on every insert and update. The
  "Updated … ago" line at the top of the page shows the newest `updated_at`
  across all five tables, so touch at least one row on each daily pass.
- Dates are `'YYYY-MM-DD'` and times are `'HH:MM'` (24-hour, Pacific time).
- Put the client name in `client` exactly as it should read
  (e.g. `'Crema Cafe'`, `'FurnitureLand'`, `'Quality Furniture'`, `'Foreign Fleet'`).
  Every row shows the client first.

## 1. `cc_items`: the four lists

| column | type | notes |
|---|---|---|
| `id` | uuid | auto |
| `section` | text | `'action'` Needs my action now (red), `'heads_up'` Heads ups (yellow), `'moving'` Moving or done (green), `'upcoming'` Upcoming |
| `client` | text | client name, optional |
| `title` | text | required, one line |
| `detail` | text | optional, a sentence or two |
| `status` | text | optional free text chip, e.g. `'in progress'`, `'done'` |
| `priority` | 1–3 | 1 = top (gets a colored bar), default 2 |
| `due_date` | date | optional; past dates show as Overdue in red lists |
| `due_time` | time | optional, mostly for Upcoming |
| `kind` | text | Upcoming icon: `'shoot'`, `'meeting'`, `'deadline'`, `'other'` |
| `owner` | text | optional, who is on it |
| `link` | text | optional URL (room, doc, invoice) |
| `archived` | boolean | `true` hides the row; use this instead of deleting |

Upcoming hides rows whose `due_date` is in the past. Moving or done shows the
first 8 rows, the rest behind "Show more".

```sql
-- Add something that needs G
insert into cc_items (section, client, title, detail, priority, due_date, owner)
values ('action', 'Crema Cafe', 'Approve the December menu reel', 'Two cuts in the room.', 1, '2026-12-09', 'G');

-- Add a heads up
insert into cc_items (section, client, title)
values ('heads_up', 'Quality Furniture', 'Duplicate Google Business listing');

-- Add a shoot / meeting / deadline
insert into cc_items (section, client, title, kind, due_date, due_time, owner)
values ('upcoming', 'FurnitureLand', 'Showroom shoot', 'shoot', '2026-12-10', '15:00', 'G + Mohhamed');

-- Something got done: move it to the green list
update cc_items set section = 'moving', status = 'done' where id = '…';

-- Clear it off the board
update cc_items set archived = true where id = '…';

-- See what is on the board
select id, section, client, title, status, due_date from cc_items where not archived order by section, priority;
```

## 2. `cc_invoices`: Money

One row per invoice. The page adds up the totals itself:
**Still to collect** = `sent` + `overdue`, **Paid in <month>** = `paid` with
`paid_on` in the current month. A `sent` invoice past its `due_date` shows as
overdue automatically.

| column | type | notes |
|---|---|---|
| `client` | text | required |
| `label` | text | e.g. `'December retainer'` |
| `amount` | numeric | dollars, e.g. `1200` or `1200.50` |
| `status` | text | `'draft'`, `'sent'`, `'overdue'`, `'paid'`, `'void'` (void is hidden) |
| `issued_on`, `due_date`, `paid_on` | date | optional |
| `note` | text | optional |

```sql
insert into cc_invoices (client, label, amount, status, issued_on, due_date)
values ('Crema Cafe', 'December retainer', 1200, 'sent', '2026-12-01', '2026-12-15');

-- Mark it paid
update cc_invoices set status = 'paid', paid_on = '2026-12-12' where id = '…';
```

## 3. `cc_clients`: client cards

One row per card, keyed by `client`. The card also counts the client's open
items and invoices automatically (it matches names, so `'Quality Furniture'`
items count toward the `'FurnitureLand / Quality Furniture'` card).

| column | type | notes |
|---|---|---|
| `client` | text | primary key, the card title |
| `health` | text | `'good'` On track, `'watch'` Watch, `'at_risk'` At risk |
| `summary` | text | optional one-liner |
| `issues` | text[] | current issues, one per line |
| `next_steps` | text[] | next steps, one per line |
| `sort` | int | card order |
| `active` | boolean | `false` hides the card |

```sql
update cc_clients
set health = 'watch',
    summary = 'Holiday sale push through Dec 24.',
    issues = array['November invoice is late', 'Duplicate Google listing'],
    next_steps = array['Lock showroom shoot date', 'Merge GBP listings']
where client = 'FurnitureLand / Quality Furniture';

-- New client card
insert into cc_clients (client, sort) values ('New Client Co', 4);
```

## 4. `cc_team`: Team status

| column | type | notes |
|---|---|---|
| `name` | text | primary key |
| `role` | text | e.g. `'Operations assistant'` |
| `state` | text | `'ok'`, `'working'`, `'blocked'`, `'offline'` |
| `status` | text | what they are doing / last update |
| `sort` | int | order |

"Last update" is the row's `updated_at`; it turns yellow after 24 hours.

```sql
insert into cc_team (name, role, state, status, sort)
values ('Moe', 'Operations assistant', 'ok', 'Board updated for Monday.', 1)
on conflict (name) do update
set role = excluded.role, state = excluded.state, status = excluded.status;
```

## 5. `cc_metrics`: extra number tiles (optional)

Extra tiles shown next to the Money totals.

```sql
insert into cc_metrics (key, label, value, note, sort)
values ('mrr', 'Monthly retainers', '$4,150', '3 clients', 1)
on conflict (key) do update set label = excluded.label, value = excluded.value, note = excluded.note;
```
