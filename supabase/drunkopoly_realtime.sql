-- Send Drunkopoly changes to players' screens as they happen.
-- The app still refreshes on a timer, so it works with or without this.
-- Safe to run more than once.
do $$
declare
  t text;
begin
  foreach t in array array['games', 'players', 'money_events', 'sip_events'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- To undo:
-- alter publication supabase_realtime
--   drop table public.games, public.players, public.money_events, public.sip_events;
