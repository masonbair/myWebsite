---
title: Push migrations with a one-command SUPABASE_ACCESS_TOKEN, not `supabase login`, because the machine's CLI login may be another account Mason is using
applies_when: running `supabase db push` (or any linked supabase CLI command) from a worktree of this repo
date: 2026-12-15
---

**Symptom:** `supabase db push --remote` fails with `DbConfigLoginRoleStatusError ... 403: Your account does not have the necessary privileges`. In a fresh worktree it fails earlier with `ProjectRefNotLinkedError`, or with `DbConfigIpv6Error`.
**Cause:** The CLI login is machine-wide and can belong to a different Supabase account that Mason is busy with. Asking him to run `supabase login` would log him out of that work. A fresh worktree also lacks the gitignored `supabase/.temp` link files.
**Do instead:**
1. Copy `supabase/.temp/{project-ref,linked-project.json,pooler-url,postgres-version}` from a linked checkout into the worktree.
2. Ask Mason to copy a personal access token from the masonbair account (Account → Access Tokens), then run:
   `! cd <worktree> && SUPABASE_ACCESS_TOKEN="$(pbpaste)" supabase db push --remote --yes`
   The token lasts for that one command only, so his own login stays as it is.
**Evidence:** 0024_music_plays.sql was applied this way on 2026-12-15, after the 403.
