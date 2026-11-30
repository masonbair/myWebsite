# Hub setup

## Auth setup (Supabase dashboard)

1. Done 2026-11-04. On GitHub (Settings > Developer settings > OAuth Apps), create an OAuth app with Authorization callback URL `https://wsivoyqhtmpnxjakowpi.supabase.co/auth/v1/callback`.
2. Done 2026-11-04. In Supabase, open Authentication > Providers > GitHub. Paste the OAuth app's client id and client secret, then turn it on.
3. Done 2026-11-04. In Authentication > URL Configuration:
   - Site URL: `https://masonbair.com`
   - Redirect URLs:
     - `https://masonbair.com/hub/auth/callback`
     - `https://*-<vercel-team-slug>.vercel.app/hub/auth/callback` for preview deploys. The team slug is the part after `vercel.com/` in the Vercel dashboard URL, and it also ends every preview URL.
     - `masonbair-collector://auth/callback` for the mobile app
4. Done 2026-11-04 (checked: `hub_owner` holds one row, GitHub id 77211262, and `disable_signup` is true). After Mason's first sign-in, open Authentication > Sign In / Providers and turn off "Allow new users to sign up".

Deleting Mason's auth user (Authentication > Users) fails with "rows in hub_owner are never deleted". That is by design: the hub never loses its owner.

Vercel env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `HUB_OWNER_GITHUB_ID` (`77211262`, from `gh api users/masonbair --jq .id`). Without `HUB_OWNER_GITHUB_ID`, nobody gets in.

## Events: reminders, approval fire and daily backup (Supabase Vault)

Migration `0004_hub_events.sql` adds calls from the database to the site, all sent through pg_net:

| What | When | Calls |
| --- | --- | --- |
| `hub-reminders` cron job | every 5 minutes | `POST /api/hub/events/reminders` |
| `hub-backup` cron job | daily at 03:00 UTC | `POST /api/hub/events/backup` |

Approvals no longer go through the database: `0015_hub_approve_from_site.sql` dropped the `items_fire_approved` trigger, because pg_net's lone calls failed with HTTP/2 framing errors. The approve actions in `app/hub/actions.ts` start the routine directly with `ROUTINE_FIRE_URL` and `ROUTINE_FIRE_TOKEN`.

They read the site URL and a token from two Vault secrets. Until both exist, every call does nothing, and Mason's edits still save.

Never add the `net` schema to the exposed schemas in Supabase (Project Settings > Data API): pg_net's tables keep each queued request, bearer token included.

A reminder is sent once, up to 15 minutes late if a run fails or is late. If a backup fails, or the newest backup is over 36 hours old, the backup job sends "Hub backup failed: ..." to `NTFY_TOPIC`.

1. Make a token on your laptop: `openssl rand -hex 32`. Keep it in your password manager.
2. In Vercel (Project > Settings > Environment Variables, Production), add `HUB_EVENTS_TOKEN` set to that token. Also check `NTFY_TOPIC` is set (reminders need it) and `BLOB_STORE_ID` is set (backups need it). Add `HUB_TIME_ZONE` (an IANA zone such as `America/Denver`); it is required, and without it the reminders event answers 503 instead of guessing the zone due times are written in. Reminders use the zone from the phone's newest place ping instead when that ping is 7 days old or less and names a real zone; `HUB_TIME_ZONE` covers every other case. Leave `ROUTINE_FIRE_URL` and `ROUTINE_FIRE_TOKEN` unset until the cutover; until then the approved event answers 503 and fires nothing. Redeploy so the function sees the new values.
3. In the Supabase dashboard, open the project, then SQL Editor > New query, and run this with your own token pasted in:
   ```sql
   select vault.create_secret('https://masonbair.com', 'hub_events_url');
   select vault.create_secret('<token from step 1>', 'hub_events_token');
   ```
   The URL is the site root with no path and no trailing slash. Use the host that answers without a redirect (if `masonbair.com` redirects to `www.masonbair.com`, use the `www` one). Then clear the query text from the editor so the token is not kept in its history.
4. Check it, still in the SQL Editor:
   ```sql
   select public.hub_post_event('reminders');
   ```
   It returns a number (null means a secret is missing). A few seconds later:
   ```sql
   select status_code, content from net._http_response order by id desc limit 1;
   ```
   shows `200` and `{"reminded":[]}`. A `401` means the two tokens differ; a `503` means the Vercel env var is missing.
5. See the jobs and their runs: `select jobname, schedule from cron.job;` and `select * from cron.job_run_details order by start_time desc limit 10;`.

To change the token later, set the new value in Vercel and redeploy, then run:
```sql
select vault.update_secret((select id from vault.secrets where name = 'hub_events_token'), '<new token>');
```

## Restore a backup

Backups are private files in the Vercel Blob store at `hub-backups/YYYY-MM-DD.json`; the newest 30 are kept. Download one from Vercel (Storage > the blob store > Browser), then:

```sh
node scripts/hub-restore.ts hub-backups-2026-11-05.json --target postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

- It only restores into a database whose `items` table is empty, and stops with a non-zero exit otherwise.
- It refuses any host but `localhost`, `127.0.0.1` or `::1` unless you add `--i-know-this-is-live`. For the live project, use the direct connection string (Project Settings > Database) with the `postgres` user, after the migrations have been applied there.
- It runs in one transaction with `session_replication_role = replica`, so the hub guard triggers (which refuse done items, `claude` labels and Mason's comments from anyone but the signed-in owner) are skipped for the restore only.
- It restores items (with archive reason, client key and completed time), comments, `hub_state`, `memo_files`, and the `now_place`, `now_place_privacy` and `now_bake` rows (ids kept, identity sequences moved past them).
- It also restores `items_history` (earlier titles and descriptions) and `audit_log`, ids kept. Backups made before 2026-11-05 hold neither.
- It restores the Collector app's `collector_photo` rows (with `hidden`) and `collector_daylio_export` rows, ids kept. It does not restore `collector_heartbeat` or any Storage file (`photos`, `daylio` buckets).
- The phone will not upload those files again on its own: it remembers what it already sent. To fill the new buckets, clear the Collector app's data (Settings > Apps > Collector > Storage > Clear data) or reinstall it, then sign in again. Each upload then succeeds and its RPC is a no-op, because the restored row already exists. Clearing data also wipes the private places, the Daylio folder choice and the "Report my place" switch: mark home private again before turning reporting back on.
- A backup that holds a private place with no city (sent by the Collector app) restores only into a database that already has `0007_collector.sql` applied.
- It also restores the newsletter tables: sources, extraction runs, issues, shared articles, clusters, companies, topics and stories, ids kept and identity sequences moved. Issue `clean_text` and shared `fetched_text` are not in the backup, so they come back empty. The text can be rebuilt later from the raw emails kept in Blob. Trend tables are rebuilt from the restored stories. `news_sec_tickers` is not backed up (it downloads again). Built-in sources and topics already in the target are updated, not duplicated.
- It also restores the six Ideas Lab tables (`ai_usage`, `idea_settings`, `idea_reviews`, `idea_sources`, `idea_resurface`, `idea_recordings`), ids kept, inserts only. Replica mode also keeps the Ideas Lab intake trigger from queuing restored items again. Backups made before the Ideas Lab hold none of them and still restore.
- It does not restore `hub_owner`, `idea_google`, auth users, or the `updated_at` time of `hub_state` rows. Mason is recorded as the owner again on his first sign-in.
- Restoring into a new Supabase project: turn "Allow new users to sign up" on just long enough for Mason's first sign-in, then off again (see Auth setup, step 4).

## Agent connector (MCP)

Claude Code (and other agents) reach the hub through `https://masonbair.com/api/mcp/mcp`. It offers find, read, add, update, comment, merge-duplicate, the public now board, and three read-only idea tools (`ideas_list`, `idea_get` with every review version, `ai_costs` for ideas or news spend against its monthly budget) and five read-only newsletter tools; nothing can start a review, touch the calendar, write idea data, complete, delete, email, buy, book, deploy or merge.

- News tools: `news_search` (stories by text, topic, company, ticker, source, dates; shared-article stories included; headline, topics, companies, tone, date, source, private link), `news_trend` (stories and mentions per day, week or month for a topic or company), `news_movers` (coverage up or down over the last N days against the N before), `news_get_issue` (one issue's text and stories) and `news_costs` (spend by month against the cap). They read only the current extraction run, describe coverage and never advise, and are read-only.

- `HUB_AGENT_TOKEN` (already set in Vercel) is the bearer token. If it is unset the connector answers 503; a missing or wrong token gets 401.
- Requests carrying an `Origin` header (browsers) get 403, and bodies over 1 MB get 413, including chunked bodies that send no length.
- Agents can only change or comment on open items. When an agent (or the worker) changes an item's title or description, the old text is kept in `items_history` and shows on the item page under "Earlier versions".
- `X-Client-Name` names the agent in `audit_log` and in an added item's source (`agent:<name>`); letters, digits, `.`, `_`, `-`, up to 40 characters, otherwise `unknown`.

Production:
```sh
claude mcp add --transport http hub https://masonbair.com/api/mcp/mcp --header "Authorization: Bearer <HUB_AGENT_TOKEN>" --header "X-Client-Name: claude-code"
```

Local (`npm run dev`, with `HUB_AGENT_TOKEN` in `.env.local`):
```sh
claude mcp add --transport http hub-local http://localhost:3000/api/mcp/mcp --header "Authorization: Bearer $HUB_AGENT_TOKEN" --header "X-Client-Name: claude-code"
```

## Ideas Lab

The Ideas Lab (`/hub/ideas`) has Claude review each idea Mason saves, finds ideas in his inbox captures and recordings, and brings ideas back on a Google calendar named Ideas. Ideas stay ordinary hub items; the Lab adds its own tables beside them.

### 1. Order of going live

1. Deploy this branch's code to production first. It adds `/api/hub/events/ideas`, which the new cron job calls; if the job ran before the route existed, every call would fail.
2. Then Mason applies migration `0008_ideas_lab.sql` himself. Check what would run before running it:
   ```sh
   supabase db push --dry-run
   supabase db push
   ```
   The dry run should list only `0008_ideas_lab.sql`, plus `0007_collector.sql` if that one is not applied yet. Stop if it lists anything else.

The migration adds the Ideas Lab tables, their guards, the review claim, the Google token helpers (Vault secret `ideas_google_refresh_token`) and the `hub-ideas` cron job (every 15 minutes, `POST /api/hub/events/ideas`).

Timeout to check on the first preview run: `pg_net` gives up on its request after 30 seconds, but one ideas run lasts up to 270 seconds. Vercel should keep the function running after the caller hangs up. Check this once: start a run with pending work, then confirm `ai_usage` rows land more than 30 seconds after the run started (`select at from ai_usage order by at desc limit 5;`). If nothing lands after the 30-second mark, Vercel stopped the run; move the job into `after()` in the route so it runs once the response is sent.

Dates: idea footers, "Mentioned again" dates and the start of an idea's return schedule use Mason's local time (the zone of his latest place ping, else `HUB_TIME_ZONE`). The one exception is the database's enroll trigger for ideas he types in, which still uses the database's `current_date` (UTC).

Local testing: `scripts/ideas-local-stack.sh` starts a private stack (project `ideas-lab`, every port +100) from a copy of `supabase/` under `$TMPDIR/ideas-lab-supabase`, then `supabase db reset --workdir <that dir> && supabase test db --workdir <that dir>`.

### 2. Anthropic key

1. In the Anthropic Console (org "Mason's Individual Org"), make a workspace named `masonbair-ideas` and set its monthly spend limit to about $30. This is the hard stop; the app's own cap (below) stops earlier.
2. Make an API key in that workspace.
3. Add it to Vercel (myWebsite). Type the value at the prompt so it never lands in shell history, then redeploy:
   ```sh
   vercel env add ANTHROPIC_API_KEY_IDEAS production
   ```
   Newsletter trends use their own key, `ANTHROPIC_API_KEY_NEWS`; do not reuse it here.

### 3. Optional settings

Leave these unset unless you want to change the default. Add one the same way (`vercel env add <NAME> production`), then redeploy.

| Name | Default | What it does |
| --- | --- | --- |
| `IDEAS_MONTHLY_BUDGET_USD` | `20` | The app's monthly cap in dollars (see Costs below). |
| `IDEAS_WEB_SEARCH` | on | Set to `off` to stop reviews from searching the web. |
| `IDEAS_MEMO_DETECTION` | off | Set to `on` only at the memo cutover; see "Ideas Lab: memo detection" in `docs/hub-cutover-notes.md`. |

### 4. Google Calendar connect

The Ideas Lab adds idea returns to its own Google calendar named Ideas. It asks Google for one permission only, `https://www.googleapis.com/auth/calendar.app.created`: make its own calendars and manage events on them. It cannot see your other calendars or events.

Google Cloud (once, at console.cloud.google.com, signed in as the Google account whose calendar you want):

1. Project picker at the top, **New project**. Name it `masonbair hub`, **Create**, then select it.
2. **APIs & Services**, **Library**. Search **Google Calendar API**, open it, **Enable**.
3. **Google Auth Platform** (older consoles: **APIs & Services**, **OAuth consent screen**), **Get started**. App name `masonbair hub`, your email as support and contact email. Audience **External**. **Create**.
4. **Data Access**, **Add or remove scopes**. Paste `https://www.googleapis.com/auth/calendar.app.created` under **Manually add scopes**, **Add to table**, tick it, **Update**, **Save**.
5. **Audience**, **Publish app**, confirm, so the status reads **In production**. Do not leave it in Testing: Google expires a Testing app's tokens after 7 days.
6. **Clients**, **Create client**. Type **Web application**, name `hub`. Under **Authorized redirect URIs** add both:
   - `https://masonbair.com/hub/ideas/google/callback`
   - `http://localhost:3000/hub/ideas/google/callback` (local dev)

   A preview deploy uses its own address (`https://<preview host>/hub/ideas/google/callback`); add it only if you want to connect from that preview. **Create**, then copy the client ID and secret from the dialog.

Vercel (myWebsite). Type each value at the prompt, then redeploy:

```sh
vercel env add GOOGLE_OAUTH_CLIENT_ID production
vercel env add GOOGLE_OAUTH_CLIENT_SECRET production
```

Connect: open `/hub/ideas/settings` and tap **Connect Google Calendar**. Google shows an "unverified app" warning once; choose **Advanced**, then **Go to masonbair hub**, then allow. The hub keeps the lasting token in Supabase Vault (`ideas_google_refresh_token`) and makes the Ideas calendar.

- If the settings page says Google did not give a lasting token, remove `masonbair hub` at myaccount.google.com/permissions and connect again.
- **Disconnect** on the settings page revokes the token at Google and blanks it in Vault. The Ideas calendar and its events stay in your account, and connecting again reuses that calendar.
- Removing the app at myaccount.google.com/permissions also works; the job's next calendar call notices and marks Google disconnected.

Does `calendar.app.created` need Google verification? Not for this use. Google's verification page (https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) says verification is not needed "if you are the only user of your app", where you click past the unverified app screen. Only your account connects. Google's scope list (https://developers.google.com/workspace/calendar/api/auth) does not say whether this scope is sensitive; if step 4 lists it under "Your sensitive scopes", the answer stays the same. Verification would matter only if other people connected their calendars.

### 5. Phone

On the phone, open Google Calendar, then Settings, and turn on sync for the Ideas calendar. A new calendar can start hidden on Android, so ideas brought back would not show until you do.

### 6. Mac recording intake (read-only HiNote)

Until HiNote memos move to the hub, ideas spoken in Mac HiNote recordings reach the Ideas Lab through a small read-only job. The HiNote flow itself (hinote-sync, then todo-hub, then Todoist) is not touched.

- What it does: every 15 minutes `scripts/ideas-recording-sync.ts` lists `~/HiNotes/transcripts/*.txt` (hinote-sync's folder: `home = ~/HiNotes`, transcripts named `<recording stem>.txt`) and posts each new one to `POST /api/hub/ideas/recording` as `{ file: <stem>, recorded: <file mtime with its local offset>, transcript }`. `recorded` is local time with the offset the Mac had at that moment, such as `2026-11-09T16:25:03-05:00`, so a recording made while travelling keeps its true instant; idea footers show it in UTC. The hub keeps one `idea_recordings` row per file name and writes nothing else; the Ideas Lab job reads it like a memo.
- It never writes in the transcripts folder. It remembers what it sent in `~/.config/hub/ideas-recording-sent.json`. A 200 or 201 counts as sent. A 400 or 413 is marked `rejected <status>` and not sent again. A 401, a 5xx or no network stops the run without marking anything, so the next run tries again. It skips empty transcripts and ones changed in the last two minutes. Its log (`~/Library/Logs/ideas-recording.log`) holds file names and status codes only, never transcript text.
- Its first run skips the backlog: it sends nothing old (step 4).
- It refuses to run unless `~/.config/hub/ideas-recording-token` is a plain file of yours with mode 600.

Install (Mason, on the Mac; migration 0008 must be live first):

1. Make the token without printing it:
   ```sh
   mkdir -p ~/.config/hub && chmod 700 ~/.config/hub
   (umask 077 && openssl rand -hex 32 > ~/.config/hub/ideas-recording-token)
   chmod 600 ~/.config/hub/ideas-recording-token
   ```
2. In Vercel (myWebsite, Production) add `IDEAS_RECORDING_TOKEN` with the same value, then redeploy. Until it is set the route answers 503.
   ```sh
   vercel env add IDEAS_RECORDING_TOKEN production < ~/.config/hub/ideas-recording-token
   ```
3. Copy the script out of `~/Desktop`, since a launchd job cannot read Desktop files without a privacy grant. Copy it again after any change to the script:
   ```sh
   cp ~/Desktop/programming/myWebsite/scripts/ideas-recording-sync.ts ~/.config/hub/ideas-recording-sync.ts
   ```
4. Old transcripts are not sent unless you ask. On its first run (no `~/.config/hub/ideas-recording-sent.json` yet) the script marks every transcript already in the folder `skipped at install`, sends nothing and exits 0. From then on only new transcripts go. Each one sent costs a Haiku detection call and can file idea items that are never deleted, so a backlog could use up the month's cap. To send old ones on purpose, run it once by hand with an opt-in:
   ```sh
   node ~/.config/hub/ideas-recording-sync.ts ~/HiNotes/transcripts --since 2026-11-01   # those changed on or after that local date
   node ~/.config/hub/ideas-recording-sync.ts ~/HiNotes/transcripts --include-existing   # all of them
   ```
   This works before or after the first run: it sends the matching `skipped at install` files and leaves the rest skipped.
5. Fill the plist's placeholders and install it. `ABSOLUTE_NODE_24_PATH` is the full path of a Node 24 binary (`command -v node`, and check `node --version` prints v24). If that path changes (a Node upgrade under nvm), fill and reload the plist again.
   ```sh
   NODE="$(command -v node)"; "$NODE" --version
   sed -e "s#ABSOLUTE_NODE_24_PATH#$NODE#" -e "s#ABSOLUTE_HOME_PATH#$HOME#g" \
     ~/Desktop/programming/myWebsite/hub/ideas-recording/com.masonbair.ideas-recording.plist \
     > ~/Library/LaunchAgents/com.masonbair.ideas-recording.plist
   plutil -lint ~/Library/LaunchAgents/com.masonbair.ideas-recording.plist
   ```
6. Try one run by hand, then load the job (it also runs once at load):
   ```sh
   "$NODE" ~/.config/hub/ideas-recording-sync.ts; echo "exit $?"
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.masonbair.ideas-recording.plist
   launchctl print gui/$(id -u)/com.masonbair.ideas-recording | grep -E 'state|last exit'
   ```
   Exit 0 is a clean run. 1 means it stopped and will retry. 2 means it refused: the token file is missing, empty or not mode 600; the sent file is not valid JSON; `HUB_URL` is not https (plain http is allowed only to localhost or 127.0.0.1); or an argument is wrong.
7. Check: within 15 minutes of a new recording's transcript, its ideas show in the Ideas Lab with the footer `From HiNote recording <file>, recorded <YYYY-MM-DD HH:MM> UTC`. A recording the Ideas Lab could not read after three tries shows under "Could not read" as `HiNote recording <file>` with Try again.

Uninstall (also the first step of the memo-detection cutover in `docs/hub-cutover-notes.md`):

```sh
launchctl bootout gui/$(id -u)/com.masonbair.ideas-recording
rm ~/Library/LaunchAgents/com.masonbair.ideas-recording.plist
rm ~/.config/hub/ideas-recording-sync.ts
```

Keep `~/.config/hub/ideas-recording-sent.json` if you may install it again. To close the route as well, remove `IDEAS_RECORDING_TOKEN` in Vercel and redeploy (it then answers 503). Rows already in `idea_recordings` stay; they are never deleted.

### 7. Checks after going live

In the Supabase SQL Editor:

1. The job is scheduled:
   ```sql
   select jobname, schedule from cron.job where jobname = 'hub-ideas';
   ```
   One row, schedule `*/15 * * * *`.
2. The site answers the job:
   ```sql
   select public.hub_post_event('ideas');
   ```
   It returns a number (null means a Vault secret is missing; see "Events" above). A few seconds later:
   ```sql
   select status_code, content from net._http_response order by id desc limit 1;
   ```
   shows `200`. A `401` means the events tokens differ; a `503` means a Vercel env var is missing.

Then in the browser:

3. `https://masonbair.com/hub/ideas` loads.
4. Capture something with **Save as idea**. It lands in the Ideas list and gets a review within about 30 minutes. That is one paid review, about $0.25.

### 8. Costs and the cap

- A review costs about $0.25. Detection (finding ideas in captures and recordings) costs cents.
- The app adds up each month's spend in `ai_usage`. When it reaches `IDEAS_MONTHLY_BUDGET_USD` (default $20), new reviews pause, wait in order, and start again next month or when the cap is raised. The phone gets one "Idea reviews paused" notice that month.
- Detection keeps running a little past the cap (up to 1.25 times it) so no idea is lost, then stops too.
- The Console workspace limit (about $30) is the hard stop above both.
- See spend on `/hub/ideas/settings`, or through the connector's `ai_costs` tool.

### 9. Backups

The daily backup and `scripts/hub-restore.ts` include the six Ideas Lab tables: `ai_usage`, `idea_settings`, `idea_reviews`, `idea_sources`, `idea_resurface` and `idea_recordings`. `idea_google` is left out: it holds only connection state, and the Google token lives in Vault, so after a restore you connect Google again. See "Restore a backup" above.

## Site analytics (/hub/analytics)

Public page reads are counted in `proxy.ts` and written to Supabase through `analytics_record` (migration 0012). Nothing is stored per request: rows are daily counts. Visitor hashes are kept only for the current day, then turned into counts.

1. Vercel env (Production and Preview): `ANALYTICS_SALT` = a long random string, e.g. the output of `openssl rand -hex 32`. Without it, bots and page views are still counted but unique visitors are not.
2. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must already be set (the hub uses them).
3. Run `supabase db push` for 0012. It adds a pg_cron job, `analytics-roll-visitors`, at 05:10 UTC.
4. New public routes: add them to `KNOWN_PATHS` in `lib/analytics/classify.ts`, or they show as "other".

Abuse limits: per day, at most 5,000 distinct count rows (the rest fold into one "overflow" row), 20,000 visitor hashes and 200 unknown-bot samples. If junk traffic ever gets heavy, add a Vercel Firewall rate-limit rule (Project → Firewall → Rules → Rate limit, e.g. 120 requests per minute per IP on `/`). Check the plan price first.

## Timeline (/hub/timeline)

One plain-words summary per project per day, written by the `daily-log` Claude skill (`~/.claude/skills/daily-log`) through the connector's `log_day` tool. Rows are never deleted; agents can only write today and the two days before (UTC), so a past day stays as it was. Every write is in `audit_log` with action `timeline`.

1. Run `supabase db push` for 0013.
2. Add the connector for the skill once, with `HUB_AGENT_TOKEN`: `claude mcp add --scope user --transport http hub https://masonbair.com/api/mcp/mcp --header "Authorization: Bearer <HUB_AGENT_TOKEN>" --header "X-Client-Name: daily-log"`.
3. The hourly timer is `~/.claude/skills/daily-log/run-hourly.sh` under launchd. It only starts Claude when a day's commits changed.

## Sessions queue (/hub/sessions)

A list of Claude Code sessions on the laptop that finished big work or are waiting on Mason. The hook script `hub/hooks/hub-session.sh` reports each session event to `POST /api/hub/sessions`:

| Claude Code hook | What the site does |
| --- | --- |
| `Stop` (a turn finished) | Haiku reads the last prompt (up to 600 characters) and reply (up to 1,500) and decides whether it is big enough to queue. It writes one short line; the raw text is not stored. |
| `StopFailure` | Queues "Stopped on an error" as needing Mason. No Haiku call. |
| `UserPromptSubmit` (Mason replied) | Takes the session off the page. |
| `SessionEnd` | Marks it closed; it stays a day, greyed out. |

- A session that newly lands on the page sends one ntfy push to `NTFY_TOPIC`, linking to the page. A later turn of a session already on the page updates its row without a second push. If `NTFY_TOPIC` is unset, nothing is pushed and the queue still works.
- On the page, Clear takes one session off and Clear all takes every one off. A cleared session comes back, with a new push, the next time it finishes something big.
- Auth: the hook sends `HUB_AGENT_TOKEN` as a bearer token (401 if wrong, 503 if unset). Bodies over 1 MB, odd session ids and oversized text get 400 or 413. Only the owner can see or clear the page.

Switch it on:

1. Run `supabase db push` for `0018_claude_sessions.sql` (skip if already applied).
2. In Vercel (Production), set `ANTHROPIC_API_KEY_SESSIONS` (without it every finished turn is skipped). `SESSIONS_MONTHLY_BUDGET_USD` is optional (default $3; each call is a fraction of a cent). `HUB_AGENT_TOKEN` and `NTFY_TOPIC` are already set. Redeploy.
3. On the laptop, save the token where the hook reads it (needs `jq` and `curl`):
   ```sh
   mkdir -p ~/.config/hub-session && chmod 700 ~/.config/hub-session
   printf '%s\n' '<HUB_AGENT_TOKEN>' > ~/.config/hub-session/token && chmod 600 ~/.config/hub-session/token
   ```
4. Copy the hook somewhere stable, so it does not move with this repo's branches: `cp hub/hooks/hub-session.sh ~/.claude/hooks/hub-session.sh && chmod +x ~/.claude/hooks/hub-session.sh`.
5. Add it to `~/.claude/settings.json` under `hooks`, merged with any hooks already there. `async: true` keeps a slow network from holding up Claude:
   ```json
   "hooks": {
     "Stop":             [{ "hooks": [{ "type": "command", "command": "~/.claude/hooks/hub-session.sh", "async": true }] }],
     "StopFailure":      [{ "hooks": [{ "type": "command", "command": "~/.claude/hooks/hub-session.sh", "async": true }] }],
     "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "~/.claude/hooks/hub-session.sh", "async": true }] }],
     "SessionEnd":       [{ "hooks": [{ "type": "command", "command": "~/.claude/hooks/hub-session.sh", "async": true }] }]
   }
   ```
6. Check it: finish a turn in any session, then open masonbair.com/hub/sessions. To pause reporting in one shell, set `HUB_SESSION_OFF=1`. Sessions Claude runs without anyone watching (`CLAUDE_CODE_SESSION_ATTENDED=0`) are never reported.

## Newsletter trends

Forwarded newsletters arrive by email, get read by Claude, and feed `/trends` and `/hub/news`. Do these steps in order.

Migration push order: migrations 0008, 0012 and 0013 are already live, so push `0009_news.sql`, `0011_news_more_senders.sql` and `0010_news_topics_cron.sql` with `supabase db push --include-all` (0011 may follow 0009; 0010 last, after Resend and Gmail forwarding work).

1. Gmail filter and export. Make a filter for the six newsletter senders with "Apply label: Newsletters" and "Also apply to matching conversations". Then in Google Takeout export Mail, only the label Newsletters, and send the `.mbox` path to Claude. Do the filter and export in each Gmail account that gets newsletters (there are two), so you end up with one `.mbox` file per account.
2. Anthropic key. Done on 2026-11-09: workspace `masonbair-news` (monthly limit $30; raise to $75 for the import month) and its key set as `ANTHROPIC_API_KEY_NEWS` in Vercel Production. Add the same `ANTHROPIC_API_KEY_NEWS` to Preview too, and put it in the worktree's `.env.local`.
3. Sender rows. Done: exact `sender_addresses` for four newsletters in `0009_news.sql` and for Morning Brew and The Rundown AI in `0011_news_more_senders.sql` (push 0011 any time after 0009). No domain matching. Mail that matches no newsletter is held back, not read.
4. Push 0009. Mason runs `supabase db push` for `0009_news.sql`. Claude never pushes. Phone-collector's `0007` may land after `0008` and `0009`; once a later-numbered migration is on the live database, a plain `supabase db push` refuses the older file, so push it with `supabase db push --include-all`.
5. Deploy. Merge and let Vercel deploy. Nothing reads mail yet.
6. Resend and its webhook.
   - Sign up (free plan). Add the domain `in.masonbair.com` with receiving turned on. Resend shows an MX record: at IONOS (where masonbair.com DNS lives) add it with host `in`. Leave the main domain's `mx00.ionos.com` and `mx01.ionos.com` records alone. Wait until Resend says verified. The inbound address is `news@in.masonbair.com`.
   - Protection bypass. In Vercel, turn on "Protection Bypass for Automation" for the project and copy the secret. Keep it private. It goes only in the test webhook URL below.
   - Add a webhook for the event `email.received`. While testing, use `<preview URL>/api/news/inbound?x-vercel-protection-bypass=<bypass secret>`. At launch, change it to `https://masonbair.com/api/news/inbound`. Then make a full-access API key (reading received mail needs full access).
   - Vercel env, in both Preview and Production: `RESEND_API_KEY` (the full-access key), `RESEND_INBOUND_SECRET` (the webhook signing secret from Resend), `NEWS_FORWARD_FROM` (a comma-separated list of every Gmail address that forwards newsletters, for example `you@gmail.com, you2@gmail.com`), and optionally `NEWS_MONTHLY_BUDGET_USD` (default 25). Redeploy so the functions see them.
   - Testing on a preview writes to the live database and the live Blob store, because there is only one. So the preview also needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `BLOB_STORE_ID` set for Preview. Without them the inbound route fails.
7. Gmail forwarding. Settings > Forwarding > Add a forwarding address: `news@in.masonbair.com`. Gmail sends a confirmation mail. Open `/hub/news`, find it under "Held back", and click the confirmation link. Then edit the step 1 filter to also forward to that address. Do this whole step in each Gmail account, and list every account in `NEWS_FORWARD_FROM`. Mail from an account that is not in the list waits under "Held back".
8. Push 0010. After review of the topics work, Mason runs `supabase db push` for `0010_news_topics_cron.sql`. This starts the news job (every 30 minutes). Push it before any job run and before any backfill `collect`: both write `ai_usage.news_issue_id`, which only 0010 adds.
9. Backfill, only after go-live. Mason chose Sonnet 5.5 for the 12-month import (about $90 through the Batch API, measured 2026-11-09) and raises the `masonbair-news` Console limit for that month himself. Run `import` once per Takeout file, then `estimate`; read the estimate and type `yes` to submit, and `yes` again at `collect` to pay for the duplicate checks. The in-app monthly cap stays $25 (`NEWS_MONTHLY_BUDGET_USD`); the import and the model comparison never count toward it.

How it is checked: a mail is processed only when Gmail forwarding names one of the `NEWS_FORWARD_FROM` addresses as the sender and a DKIM signature (the mail's proof of origin) that matches the From domain verifies. Any other mail waits in `/hub/news` under "Held back" and is never picked up for reading: the job that claims issues takes only pending, failed and stuck ones, never held ones.

When Vercel pauses the Blob store (it did from 2026-11-12 to about 2026-12-12, after the import used the free request limit), new mail is still saved and read, but without its original email: the issue's `raw_path` stays empty for good. `/hub/news` then says "File storage is paused", and a held-back email shows the text saved at arrival instead of the original. Any other Blob error still answers 502 so Resend retries.

Held-back mail that is really a newsletter (a new sender address, say) can be sent on from its page under "Held back": pick the newsletter and press Release. It is read on the next run.

Turning a newsletter private or switching a topic off changes what the public trend tables may show, but rows already counted stay until their dates are rebuilt. Rebuild every date once in the Supabase SQL editor: `select public.news_refresh_trends('2000-01-01', current_date);`

### Import past newsletters and re-run extraction

`scripts/news-backfill.ts`, run with `npm run news:backfill -- <command>`. It reads its settings from the shell. Load them once per terminal: `vercel env pull --environment=production .env.production.local`, then `set -a; . ./.env.production.local; set +a`. It needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY_NEWS`, and `BLOB_STORE_ID` with `VERCEL_OIDC_TOKEN` (good for 12 hours; pull again when it expires). It refuses a Supabase URL that is not https unless you pass `--local`, which also keeps raw emails in a temp folder instead of Blob.

Two traps from the first import (2026-11-12):
- `vercel env pull` writes the literal text `[SENSITIVE]` for every Sensitive variable, including `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY_NEWS`. After loading the file, export the real values from a local `.env.local` that has them, and `export HUB_TIME_ZONE=America/New_York`.
- The Blob store only accepts the laptop's token when its connection to `my-website` includes the Development environment. Turn Development on in the store's project connection for the import, then set it back to Production + Preview.

1. Fill each newsletter's `sender_addresses` or `sender_domains` in `news_sources` first. Mail that matches no newsletter is held back (quarantined), not read.
2. `import --mbox <Takeout .mbox> --since <YYYY-MM-DD>`: stores every message dated on or after that day as a `backfill` issue. It prints counts per newsletter, duplicates (safe to run twice), held-back mail, and mail before the date. Run `import` once for each Takeout file (one per account). A newsletter that sits in both accounts is stored once, because its Message-ID matches.
3. `reclean`: refills empty issue text from the raw email in Blob (after a restore, or if cleaning failed at import).
4. `estimate [--model claude-sonnet-5-5|claude-haiku-5-5|claude-opus-5-5]`: prints the issue count per newsletter and the cost at batch (half) price. It counts input tokens on 10 sample issues and assumes 2,500 output tokens per issue. It also shows the most the later grouping step can cost, and skips issues whose text is empty. Then it asks `Type yes to submit`. Anything else sends nothing. `submit` does the same.
5. `collect`: run it once the batches end (usually within an hour, at most 24). It writes the stories under a new `backfill` run, logs each issue's cost in `ai_usage` (purpose `backfill`, not counted toward the monthly cap), and moves issues to done. Then it shows the most that grouping the new stories (Haiku calls at full price) can cost and asks `Type yes to cluster`; any other answer skips it, and running `collect` again asks again. Trends for the run's dates are rebuilt either way. Issues that failed go to the daily job as `failed`. Running it again is safe.
6. Re-run after a prompt or topic change: `estimate --rerun --from <YYYY-MM-DD> --to <YYYY-MM-DD>`, type `yes`, then `collect`. New stories go under a new `rerun` run that becomes current; old rows stay, so a bad run can be undone by pointing issues back at the old run.

## Learn to Earn (/hub/learn)

Each morning the site writes two practice cards. You answer them on `/hub/learn` (typed or as a voice note), Claude grades them, and a good grade earns signed Instagram bonus minutes (at most +10 a day) that Focus Lock picks up. Design: `docs/superpowers/specs/2026-11-12-learn-to-earn-design.md`.

What each setting does:

| Name | What it is |
| --- | --- |
| `ANTHROPIC_API_KEY_LEARN` | The Claude key for writing cards and grading. Unset: no cards are written and answers wait. |
| `LEARN_GRANT_PRIVATE_KEY` | The Ed25519 signing seed for bonus grants. Unset or bad: answers are still graded, but no minutes are granted. |
| `LEARN_FOCUSLOCK_TOKEN` | Lets Focus Lock read the day's signed grants (`/api/learn/grants`). It can never create one. |
| `LEARN_HINOTE_TOKEN` | Lets hinote-sync list voice clips waiting for a transcript and send each transcript once. |
| `LEARN_ROUTINE_TOKEN` | Lets the Daily Learn email read today's questions (`/api/learn/today`). |
| `LEARN_MONTHLY_BUDGET_USD` | Optional. The monthly Claude cap for this feature, default 10. At the cap, no new cards are written and answers wait until next month. |

Steps, in this order (only you run these):

1. **Read the migration's security review** (in the `fix(learn): security review fixes for 0014` commit message), then apply it:
   ```sh
   cd ~/Desktop/programming/myWebsite && supabase db push
   ```
2. **Make the signing key.** The private key goes to a file and is never printed:
   ```sh
   mkdir -p ~/.config/learn && chmod 700 ~/.config/learn
   (umask 077 && node -e '
   const { generateKeyPairSync } = require("node:crypto");
   const fs = require("node:fs");
   const dir = process.env.HOME + "/.config/learn/";
   const { privateKey, publicKey } = generateKeyPairSync("ed25519");
   fs.writeFileSync(dir + "grant-private-key", privateKey.export({ format: "der", type: "pkcs8" }).subarray(16).toString("base64"), { mode: 0o600 });
   fs.writeFileSync(dir + "grant-public-key", publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("base64") + "\n");
   console.log("Saved. Private key written to file only.");
   ')
   ```
   Keep `grant-private-key`. Losing it means a new key and a new Focus Lock build.
3. **Make the three tokens:**
   ```sh
   for t in focuslock hinote routine; do (umask 077 && openssl rand -hex 32 > ~/.config/learn/$t-token); done
   ```
4. **Add them to Vercel (myWebsite, Production) as Sensitive**, read from the files so nothing lands in shell history:
   ```sh
   vercel env add LEARN_GRANT_PRIVATE_KEY production --sensitive < ~/.config/learn/grant-private-key
   vercel env add LEARN_FOCUSLOCK_TOKEN production --sensitive < ~/.config/learn/focuslock-token
   vercel env add LEARN_HINOTE_TOKEN production --sensitive < ~/.config/learn/hinote-token
   vercel env add LEARN_ROUTINE_TOKEN production --sensitive < ~/.config/learn/routine-token
   vercel env add ANTHROPIC_API_KEY_LEARN production --sensitive
   ```
   Type the Anthropic key at the last prompt. Make it in its own Console workspace (for example `masonbair-learn`) with a monthly limit of about $15; the app's $10 cap stops earlier.
5. **Redeploy.** A Vercel env change reaches only deploys started after it.
6. **Hand off:**
   - `~/.config/learn/grant-public-key` to the Focus Lock agent. It is public and safe to share. Never share `grant-private-key`.
   - `focuslock-token` to the phone, per the Focus Lock plan.
   - `hinote-token` to hinote-sync, per its plan, with `LEARN_VOICE_URL=https://masonbair.com/api/learn/voice`.
   - `routine-token` to the Daily Learn routine (the coordinator adds the routine section once you OK it).
7. **Check the next morning:**
   - `/hub/learn` shows two cards.
   - Without a token, the grants endpoint refuses. This prints `401`:
     ```sh
     curl -s -o /dev/null -w '%{http_code}\n' "https://masonbair.com/api/learn/grants?date=$(date +%F)"
     ```

Costs: about $0.10 to $0.30 a day (one Sonnet call with web search to write the cards, Opus to grade each answer, Haiku for each reading takeaway), logged in `ai_usage` under the feature `learn`.
