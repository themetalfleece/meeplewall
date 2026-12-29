# Removing a collection on request

A visitor asks for removal with a message on BoardGameGeek, sent from the account itself to `themetalfleece` (`platform.md` 14). The sender's name on BGG is the proof: check that it is the name to remove, and never act on a name written only in the text. Someone who can no longer use the account emails legal@meeplewall.com, and you decide case by case. Removal is by hand, with the SQL below (`sync.md` 9).

## What removal does

In one transaction, under the lock every sync request takes, so no sync can start for the name halfway through:

1. Adds the lower-cased name to `blocked_usernames`, for good. Every sync request and every sync job checks it, so the name is never fetched again, and its page answers 404 with `noindex`.
2. Deletes the user from `bgg_users`, which deletes its stored collection and sync log with it. The games stay: they are public BGG data that other collections share.
3. Deletes the name's rows in `ip_sync_requests`, the per-IP cap's record of who queued it.
4. Removes a waiting `collection` job for the name, and any spent one that still names it: a later sync's enqueue clears a spent job's key, so `remove_job` alone cannot reach it. A job already running stops at its next blocklist check, writes nothing and is deleted when it returns. If BGG answered "still building" just before, the job may have queued its next try, with the name in it; that try finds the sync row gone and returns at once. Only if it fails at that moment, after the block has run, does graphile-worker keep it, with the name in its payload, as a spent job until the sync worker's daily prune deletes it, within 8 days: the prune takes jobs spent over 7 days ago, once a day.

## Running it

Connect to the production database with `psql`, set the name, and paste the block. The name is passed as a psql variable, so any quote in it is escaped.

```sql
\set username 'TheUsername'
begin;
select pg_advisory_xact_lock(4118652203);
insert into blocked_usernames (username) values (lower(:'username')) on conflict do nothing;
delete from bgg_users where lower(bgg_username) = lower(:'username');
delete from ip_sync_requests where username = lower(:'username');
select graphile_worker.remove_job('collection:' || lower(:'username'));
select graphile_worker.complete_jobs(array(
  select jobs.id
  from graphile_worker._private_jobs as jobs
  join graphile_worker._private_tasks as tasks on tasks.id = jobs.task_id
  where tasks.identifier = 'collection'
    and lower(jobs.payload->>'username') = lower(:'username')
    and jobs.locked_at is null
));
commit;
```

`4118652203` is `SYNC_REQUEST_LOCK_KEY` in `packages/collection-sync/src/requests/caps.ts`. `packages/collection-sync/src/maintenance/removal.test.ts` runs this block against a test database, so a schema change that breaks it fails the tests.

### Then Umami's page views

Umami keeps each page view's path for 12 months, so the name's collection pages (`/u/<name>` and every game in it, `/u/<name>/g/...`) stay in its `umami` database as views and as the referrer of the view after them. Page views carry the site's name as their title, never the page's. Connect to the `umami` database with `psql`, set the same name, and paste:

```sql
\set username 'TheUsername'
begin;
create temporary table removed_events on commit drop as
  select event_id, session_id
  from website_event
  where lower(url_path) = lower('/u/' || :'username')
    or starts_with(lower(url_path), lower('/u/' || :'username') || '/')
    or lower(referrer_path) = lower('/u/' || :'username')
    or starts_with(lower(referrer_path), lower('/u/' || :'username') || '/');
delete from event_data where website_event_id in (select event_id from removed_events);
delete from website_event where event_id in (select event_id from removed_events);
delete from session
where session_id in (select session_id from removed_events)
  and not exists (
    select 1 from website_event where website_event.session_id = session.session_id
  );
commit;
```

No test runs Umami, so this block was run by hand once, on 2026-12-22, against the compose Umami 3.5.1: it deleted the named user's two views and left the others. Run it again there after an Umami upgrade. Umami stores a path decoded, so set a name with a space as it is, with its plain space. `.agents/skills/vendor-umami/SKILL.md` has the rest.

If the name is listed in `apps/web/curated-collections.json`, remove its entry and deploy, so the home page stops naming it and each visitor's offline copy of the home page drops it the next time the page loads online. The name stays in the public repository's history.

Then reply to the request. If a sync was running, say the last copy of the name, in the job queue, goes within 8 days. Social previews and search results that crawled the page before can take days to drop it; the page itself is gone at once.

## After restoring a backup

A database backup taken before a removal still holds the collection and not the blocked name. After restoring one, run the removal again for every name removed since it was taken, from the requests you were sent, before the web app and the sync worker start.

## Undoing it

Delete the name's row from `blocked_usernames`. Its collection comes back the next time someone visits its page.
