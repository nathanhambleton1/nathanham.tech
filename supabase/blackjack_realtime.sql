-- Send blackjack changes to players' screens as they happen.
-- The app still refreshes on a timer, so it works with or without this.
-- Safe to run more than once.
do $$
declare
  t text;
begin
  foreach t in array array[
    'blackjack_games', 'blackjack_players', 'blackjack_hands', 'blackjack_actions', 'blackjack_chip_requests'
  ] loop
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
--   drop table public.blackjack_games, public.blackjack_players, public.blackjack_hands,
--     public.blackjack_actions, public.blackjack_chip_requests;
