# Home Maintenance

**Live:** https://afonsobranco.github.io/home-maintenance/

A tracker for the recurring jobs around the house: cleaning the AC filters, descaling the coffee machine, servicing the boiler, testing the smoke alarms. Each job has its own interval, and the home screen shows what's overdue, what's due this week and what's coming up. Everything is stored on your device: no accounts, no network calls.

- **Jobs:** name, room or area (Kitchen, Bathroom, Living room, Bedroom, Outdoor, Whole house; add, rename or remove your own), how often (every N days, weeks, months or years, or once a year in a given month, like "every October"), when it was last done, notes, a how-to link, estimated cost and time, and who does it.
- **Common jobs:** a picker with 30 typical household jobs and suggested intervals. Tick the ones that apply and either start counting today or mark them due now. Everything is editable afterwards.
- **What's due:** Overdue, Due this week (Monday to Sunday), Coming up (next 30 days) and Later, with labels such as "3 days overdue" or "Due in 5 days" and a ring showing how far through its interval each job is. Filter by room and by person.
- **Mark done:** tap the ring to mark a job done today, or open it to log another date with a note and cost. Each job keeps its history and the next due date is worked out from the last time it was done. Snooze by 3 days, a week or two weeks. Every change can be undone.
- **History:** jobs done this month and this year, money spent, a breakdown by area and the full log.
- **Calendar reminders:** export an `.ics` file with one repeating event per job (or for a single job), each with a 9:00 alert on the day. Calendars don't update by themselves, so export again after changes; stable UIDs mean events are replaced rather than duplicated.
- **Notifications (optional):** if you allow them, the app shows one notification when you open it and something is overdue, at most once a day.
- **Backup:** JSON export and import with a preview and a choice to merge or replace, plus a gentle reminder when the last backup is over 30 days old.
- Light and dark mode (follows the system, with a toggle), installable PWA that works offline, made for phones first.

## How the dates work

- Next due = last done + the interval. Month and year intervals stay on the same day of the month, or the month's last day when it's shorter (done 31 January, every month → 28 or 29 February; done 29 February, every year → 28 February).
- "Every October" jobs are due during October and become overdue after 31 October. Doing one in the two months before (from 1 August) counts for that year.
- A job that was never done is due from the day you add it (seasonal ones from their next month).
- Snoozing moves the due date from today, or from the due date if it hasn't arrived yet. Marking the job done clears the snooze.
- Dates use the device's calendar day, so daylight-saving changes never shift a due date.

The intervals in the common jobs are general suggestions, not professional advice. For gas appliances (boiler, esquentador), follow your installer's or supplier's recommendation.

## Files

- `index.html`: markup and styles
- `core.js`: dates, due maths, stats, `.ics` and backup (no DOM, tested in Node)
- `app.js`: the interface
- `sw.js`, `manifest.webmanifest`, `icons/`: PWA (network first, cache fallback, scoped to `/home-maintenance/`)

Data lives in `localStorage` under keys prefixed `home-maintenance-` (`home-maintenance-data`, `home-maintenance-theme`, `home-maintenance-ui`), because the origin is shared with the other tools on afonsobranco.github.io.

## Tests

```bash
npm test
```

Part of [Tuna's Utility Tools](https://afonsobranco.github.io/).
