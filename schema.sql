-- Tournament schema (SPEC §5). Ratings are NOT stored — they are derived on every
-- board read from the games table. Only players, the scheduled/scored games, the
-- round lifecycle, and a single meta row are persisted.

create table if not exists players (
  id   serial primary key,
  name text not null
);

create table if not exists rounds (
  round_no int  primary key,
  status   text not null default 'active' check (status in ('active', 'locked')),
  sit_out  int[] not null default '{}'      -- forced + fairness sit-outs (SPEC §3)
);

create table if not exists games (
  id       serial primary key,
  round_no int  not null references rounds(round_no),
  team_a   int[] not null,                  -- exactly 2 player ids
  team_b   int[] not null,                  -- exactly 2 player ids
  net      int  not null,                   -- which net within the round
  score_a  int,                             -- null until reported
  score_b  int,
  status   text not null default 'scheduled'
           check (status in ('scheduled', 'reported', 'confirmed'))
);

create index if not exists games_round_idx on games (round_no);

-- Single-row table holding tournament-wide state.
create table if not exists meta (
  id            int  primary key default 1 check (id = 1),
  current_round int  not null default 0,
  phase         text not null default 'rounds' check (phase in ('rounds', 'final')),
  final_four    int[] not null default '{}'
);

insert into meta (id) values (1) on conflict (id) do nothing;
