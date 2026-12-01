-- =============================================================================
-- 0038_trading_no_timer_default.sql
--
-- Why: hosts did not want a clock on trading. Paper trading rounds were always
-- timed (90 s by default), which rushes a class that is still reading charts.
-- The timer becomes an option the host turns on, and a new game starts each
-- student with $10,000 instead of $100,000.
--
--   1. round_seconds = 0 means "no timer", and is the new default. With a
--      timer it is still 30..600. Null is now refused (it used to slip past
--      the range check and fall back to 90).
--   2. A round without a timer has closes_at null: trading stays open until the
--      host locks the round. place_order and cancel_order already treat a null
--      closes_at as "no deadline", so they do not change.
--   3. extend_round only moves a deadline that exists. Before, adding time to a
--      round with none would have started a countdown.
--   4. starting_wealth defaults to 10000.
--
-- Sessions store their full config when they are created, so games that already
-- exist keep their timer and starting cash, and so does "Run again" on them.
-- Anything a host picks explicitly still wins over a default.
--
-- Each function is its latest definition (0035, 0032, 0033, 0037) with only the
-- change above. MIRRORED by lib/markets/trading/config.ts.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Defaults: 0035's list with no timer and $10,000.
-- MIRRORS TRADING_DEFAULTS in lib/markets/trading/config.ts.
-- ---------------------------------------------------------------------------
create or replace function public._trading_config_defaults()
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'game_type', 'trading',
    'num_rounds', 25,
    'period', 'quarter',
    'starting_wealth', 10000,
    'round_seconds', 0,
    'universe_size', 25,
    'allow_late_join', false,
    'show_full_leaderboard_to_students', true,
    'margin_enabled', true,
    'initial_margin', 0.5,
    'maint_long', 0.25,
    'maint_short', 0.30,
    'shorting_enabled', true,
    'borrow_fee', 0.003,
    'borrow_spread', 0.05,
    'spread', 0.001,
    'commission', 0,
    'headlines', true,
    'friction_profile', 'standard',
    'friction_assignment', 'session',
    'friction_arms', jsonb_build_array('low', 'high'),
    'friction_overrides', '{}'::jsonb,
    'research_mode', false
  );
$$;

-- ---------------------------------------------------------------------------
-- The round clock: a deadline only when the game has a timer. The trigger that
-- calls this (0032) is unchanged.
-- ---------------------------------------------------------------------------
create or replace function public.rounds_trading_deadline()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_secs int;
begin
  if public._is_trading_session(new.session_id) then
    select coalesce((s.config->>'round_seconds')::int, 0) into v_secs
      from public.sessions s where s.id = new.session_id;
    if v_secs > 0 then
      new.closes_at := now() + make_interval(secs => v_secs);
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- extend_round: the host adds time to the open round (5..600 s at a go, never
-- more than an hour from now). A round with no timer is refused.
-- ---------------------------------------------------------------------------
create or replace function public.extend_round(p_session_id uuid, p_seconds int)
returns public.rounds
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_session public.sessions%rowtype;
  v_round   public.rounds%rowtype;
begin
  select * into v_session from public.sessions where id = p_session_id;
  if not found then raise exception 'session not found'; end if;
  if v_session.host_id is distinct from auth.uid() then
    raise exception 'not authorized: host only';
  end if;
  if coalesce(v_session.config->>'game_type', '') <> 'trading' then
    raise exception 'only paper trading rounds have a timer';
  end if;
  if p_seconds is null or p_seconds not between 5 and 600 then
    raise exception 'extend by 5..600 seconds';
  end if;
  update public.rounds
     set closes_at = least(greatest(closes_at, now()) + make_interval(secs => p_seconds),
                           now() + interval '1 hour')
   where session_id = p_session_id and round_number = v_session.current_round and status = 'open'
     and closes_at is not null
  returning * into v_round;
  if not found then
    if exists (select 1 from public.rounds r
                where r.session_id = p_session_id and r.round_number = v_session.current_round
                  and r.status = 'open') then
      raise exception 'this round has no timer';
    end if;
    raise exception 'no open round to extend';
  end if;
  return v_round;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_trading_session: 0037's, accepting round_seconds = 0.
-- ---------------------------------------------------------------------------
create or replace function public.create_trading_session(p_config jsonb default '{}'::jsonb,
                                                         p_start_year int default null)
returns table (id uuid, join_code text, universe_size int)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid       uuid := auth.uid();
  v_config    jsonb;
  v_hist      int := public._trading_history_years();
  v_rounds    int;
  v_period    text;
  v_n         int;
  v_cal_first int;
  v_cal_last  int;
  v_first_y   int;
  v_last_y    int;
  y           int;
  v_end       int;
  v_count     int;
  v_years     int[] := '{}';
  v_start     int;
  v_index     int;
  v_jan1      int;
  v_win_first int;
  v_win_last  int;
  v_hist_first int;
  v_base_day  int;
  v_code      text;
  v_alphabet  text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_id        uuid;
  v_slot      smallint := 0;
  v_used      text[] := '{}';
  v_name      text;
  v_ticker    text;
  v_about     text;
  v_close     double precision;
  v_scale     double precision;
  v_source    text;
  v_license   text;
  r           record;
  k           text;
  i           int;
  v_data      text;
  v_sim_day   int := public._mkt_day(make_date(public._market_sim_year(), 1, 1));
begin
  if v_uid is null then
    raise exception 'must be signed in to create a session';
  end if;

  -- defaults, then the host's options, then the keys only the server sets
  v_config := public._trading_config_defaults() || coalesce(p_config, '{}'::jsonb);
  v_config := v_config - 'data_source' - 'data_license' - 'history_years' - 'start_year';
  v_config := v_config || jsonb_build_object('game_type', 'trading', 'history_years', v_hist);

  -- validation
  v_period := v_config->>'period';
  if v_period is null or v_period not in ('year', 'half', 'quarter', 'month', 'week') then
    raise exception 'period must be year, half, quarter, month or week'; end if;
  v_rounds := (v_config->>'num_rounds')::int;
  if v_rounds is null or v_rounds not between 1 and 100 then
    raise exception 'num_rounds must be 1..100'; end if;
  if (v_config->>'starting_wealth')::numeric not between 1000 and 10000000 then
    raise exception 'starting cash must be between $1,000 and $10,000,000'; end if;
  if v_config->>'round_seconds' is null
     or ((v_config->>'round_seconds')::int <> 0
         and (v_config->>'round_seconds')::int not between 30 and 600) then
    raise exception 'round_seconds must be 0 (no timer) or 30..600'; end if;
  v_n := (v_config->>'universe_size')::int;
  if v_n is null or v_n not between 5 and 25 then
    raise exception 'universe_size must be 5..25'; end if;
  if (v_config->>'initial_margin')::numeric not between 0.25 and 1 then
    raise exception 'initial_margin must be 0.25..1'; end if;
  if (v_config->>'maint_long')::numeric not between 0.1 and (v_config->>'initial_margin')::numeric then
    raise exception 'maint_long must be 0.1..initial_margin'; end if;
  if (v_config->>'maint_short')::numeric not between 0.1 and 1 then
    raise exception 'maint_short must be 0.1..1'; end if;
  if (v_config->>'borrow_fee')::numeric not between 0 and 0.5 then
    raise exception 'borrow_fee must be 0..0.5'; end if;
  if (v_config->>'borrow_spread')::numeric not between 0 and 0.2 then
    raise exception 'borrow_spread must be 0..0.2'; end if;
  if (v_config->>'spread')::numeric not between 0 and 0.02 then
    raise exception 'spread must be 0..0.02'; end if;
  if (v_config->>'commission')::numeric not between 0 and 100 then
    raise exception 'commission must be 0..100'; end if;
  if (v_config->>'friction_profile') not in ('low', 'standard', 'high') then
    raise exception 'friction_profile must be low, standard or high'; end if;
  foreach k in array array['allow_late_join', 'show_full_leaderboard_to_students', 'margin_enabled',
                           'shorting_enabled', 'headlines', 'research_mode'] loop
    if jsonb_typeof(v_config->k) <> 'boolean' then
      raise exception '% must be true or false', k; end if;
  end loop;

  -- which market (0037): real history, or the simulated one. Absent means real
  -- history when any is loaded, else simulated.
  v_data := v_config->>'market_data';
  if v_data is null then
    v_data := case when exists (select 1 from public.market_calendar c where c.day < v_sim_day)
                   then 'historical' else 'simulated' end;
  end if;
  if v_data not in ('historical', 'simulated') then
    raise exception 'market_data must be historical or simulated'; end if;
  if v_data = 'simulated' and p_start_year is not null then
    raise exception 'a simulated market has no era to pick'; end if;
  v_config := v_config || jsonb_build_object('market_data', v_data);

  -- the data we hold
  -- the data we hold of the chosen kind: real history lies before 2100, the
  -- simulated market from 2100 on
  select min(c.day), max(c.day) into v_cal_first, v_cal_last from public.market_calendar c
   where (c.day >= v_sim_day) = (v_data = 'simulated');
  if v_cal_first is null then
    raise exception '%', case when v_data = 'simulated' then 'no simulated market data is loaded'
                              else 'no market data is loaded' end;
  end if;
  v_first_y := extract(year from public._mkt_date(v_cal_first))::int + v_hist;
  -- a history starting on Jan 2 still counts as "from Jan 1"
  if v_cal_first > public._mkt_day(make_date(v_first_y - v_hist, 1, 1)) + 10 then
    v_first_y := v_first_y + 1;
  end if;
  v_last_y := extract(year from public._mkt_date(v_cal_last))::int;

  if p_start_year is not null then
    if p_start_year < v_first_y then
      raise exception 'the earliest start year is %', v_first_y; end if;
    select r2.to_day into v_end from public._trading_period_range(p_start_year, v_period, v_rounds) r2;
    if v_end > v_cal_last then
      raise exception 'not enough market data after % for % rounds of that length', p_start_year, v_rounds; end if;
    if public._trading_index_for(p_start_year, v_end, v_hist) is null then
      raise exception 'no index fund history covers that window'; end if;
    select count(*) into v_count from public._trading_eligible(p_start_year, v_end, v_hist);
    if v_count < 5 then
      raise exception 'only % companies have data for that window (5 needed)', v_count; end if;
    v_start := p_start_year;
    v_n := least(v_n, v_count);
  else
    for y in v_first_y .. v_last_y loop
      select r2.to_day into v_end from public._trading_period_range(y, v_period, v_rounds) r2;
      exit when v_end > v_cal_last;
      continue when public._trading_index_for(y, v_end, v_hist) is null;
      select count(*) into v_count from public._trading_eligible(y, v_end, v_hist);
      if v_count >= v_n then v_years := v_years || y; end if;
    end loop;
    if cardinality(v_years) = 0 then
      raise exception 'no era has enough market data for % companies over % rounds of that length', v_n, v_rounds;
    end if;
    v_start := v_years[1 + floor(random() * cardinality(v_years))::int];
  end if;

  select r2.to_day into v_end from public._trading_period_range(v_start, v_period, v_rounds) r2;
  v_jan1 := public._mkt_day(make_date(v_start, 1, 1));
  select min(c.day) into v_win_first from public.market_calendar c where c.day >= v_jan1;
  select max(c.day) into v_win_last  from public.market_calendar c where c.day <= v_end;
  select min(c.day) into v_hist_first from public.market_calendar c
   where c.day >= public._mkt_day(make_date(v_start - v_hist, 1, 1));
  select max(c.day) into v_base_day from public.market_calendar c where c.day < v_win_first;
  v_index := public._trading_index_for(v_start, v_end, v_hist);

  select string_agg(distinct i2.source, ', '), bool_or(i2.license = 'dev-only')::text
    into v_source, v_license
    from public.market_instruments i2
   where i2.id = v_index
      or i2.id in (select e.instrument_id from public._trading_eligible(v_start, v_end, v_hist) e limit v_n);
  v_license := case when v_license = 'true' then 'dev-only' else 'display-licensed' end;
  v_config := v_config || jsonb_build_object('universe_size', v_n, 'data_source', v_source,
                                             'data_license', v_license);

  -- unique, human-typeable join code (as create_session)
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.sessions s where s.join_code = v_code);
  end loop;

  insert into public.sessions (join_code, host_id, status, current_round, config)
  values (v_code, v_uid, 'lobby', 0, v_config)
  returning sessions.id into v_id;

  insert into public.market_session_secrets (session_id, start_year, host_picked_year,
    history_first_day, window_first_day, window_last_day, data_source, data_license)
  values (v_id, v_start, p_start_year is not null, v_hist_first, v_win_first, v_win_last,
          v_source, v_license);

  -- Slot 0: the index fund, priced near $100 at the start of Year 1.
  v_close := public._instrument_close(v_index, v_base_day);
  v_scale := exp(ln(40) + random() * (ln(160) - ln(40))) / v_close;
  insert into public.session_instrument_secrets (session_id, slot, instrument_id, price_scale)
  values (v_id, 0, v_index, v_scale);
  select p.name, p.ticker, coalesce(p.about, 'Holds the whole market for a tiny yearly fee.')
    into v_name, v_ticker, v_about
    from public.market_name_pool p where p.kind = 'index_fund' order by random() limit 1;
  insert into public.session_instruments (session_id, slot, kind, name, ticker, sector, about)
  values (v_id, 0, 'index_fund', coalesce(v_name, 'Total Market Index Fund'),
          coalesce(v_ticker, 'TMIX'), 'Index fund', v_about);
  v_used := v_used || coalesce(v_ticker, 'TMIX');

  -- Slots 1..n: the companies in a RANDOM order, so the slot number cannot leak
  -- size rank; each start price drawn log-uniformly from $15 to $250, so neither
  -- a famous price level nor a few-cent adjusted price gives a company away.
  for r in
    select e.instrument_id, e.sector
      from (select * from public._trading_eligible(v_start, v_end, v_hist) limit v_n) e
     order by random()
  loop
    v_slot := v_slot + 1;
    v_close := public._instrument_close(r.instrument_id, v_base_day);
    if v_close is null or v_close <= 0 then
      raise exception 'instrument % has no price before the window', r.instrument_id;
    end if;
    v_scale := exp(ln(15) + random() * (ln(250) - ln(15))) / v_close;
    insert into public.session_instrument_secrets (session_id, slot, instrument_id, price_scale)
    values (v_id, v_slot, r.instrument_id, v_scale);

    -- a fake name from the same sector, never a ticker we hold real data for
    select p.name, p.ticker into v_name, v_ticker
      from public.market_name_pool p
     where p.kind = 'equity' and p.sector = r.sector and p.ticker <> all (v_used)
       and not exists (select 1 from public.market_instruments mi where upper(mi.real_ticker) = p.ticker)
     order by random() limit 1;
    if not found then
      select p.name, p.ticker into v_name, v_ticker
        from public.market_name_pool p
       where p.kind = 'equity' and p.ticker <> all (v_used)
         and not exists (select 1 from public.market_instruments mi where upper(mi.real_ticker) = p.ticker)
       order by random() limit 1;
      if not found then raise exception 'the fake-name pool is exhausted'; end if;
    end if;
    v_used := v_used || v_ticker;
    select ms.about into v_about from public.market_sectors ms where ms.sector = r.sector;
    insert into public.session_instruments (session_id, slot, kind, name, ticker, sector, about)
    values (v_id, v_slot, 'equity', v_name, v_ticker, r.sector,
            coalesce(v_about, 'A large company.'));
  end loop;

  return query select v_id, v_code, v_n;
end;
$$;

revoke all on function public._trading_config_defaults()         from public, anon, authenticated;
revoke all on function public.rounds_trading_deadline()          from public, anon, authenticated;
revoke all on function public.extend_round(uuid, int)            from public, anon;
grant execute on function public.extend_round(uuid, int)            to authenticated;
revoke all on function public.create_trading_session(jsonb, int) from public, anon;
grant execute on function public.create_trading_session(jsonb, int) to authenticated;
