-- Every place ping, oldest first, with the same effective privacy as now_current_place, for the /places stats.
-- A ping inside a private place comes back with no city, so a private city can never reach a caller.
create function public.now_place_history()
returns table (city text, region text, country text, private boolean, updated_at timestamptz)
language sql stable set search_path = ''
as $$
  select case when e.private then null else e.city end,
         e.region, e.country, e.private, e.updated_at
  from (
    select p.id, p.city, p.region, p.country, p.updated_at,
           p.private or coalesce((
             select v.private from public.now_place_privacy v
             where public.now_norm_text(v.city) = public.now_norm_text(p.city)
               and public.now_country_code(v.country) = public.now_country_code(p.country)
               and (v.private or v.region = public.now_norm_text(p.region))
             order by v.id desc
             limit 1
           ), false) as private
    from public.now_place p
  ) e
  order by e.updated_at, e.id;
$$;

revoke execute on function public.now_place_history() from public, anon, authenticated;
grant execute on function public.now_place_history() to service_role;
