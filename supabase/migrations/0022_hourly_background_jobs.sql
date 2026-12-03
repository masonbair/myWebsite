-- Hourly, not every 15 or 30 minutes: these runs used up the Vercel free plan's CPU allowance. Reminders stay every 5 minutes, since they are due at a set time.
-- cron.schedule with an existing name replaces that job's schedule. Spread across the hour so no two runs overlap.
select cron.schedule('hub-photos', '0 * * * *', $$ select public.hub_post_event('photos') $$);
select cron.schedule('hub-ideas', '15 * * * *', $$ select public.hub_post_event('ideas') $$);
select cron.schedule('hub-learn', '30 * * * *', $$ select public.hub_post_event('learn') $$);
select cron.schedule('hub-news', '45 * * * *', $$ select public.hub_post_event('news') $$);
