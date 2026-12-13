-- 小倉城天守再建之記：クラウド保存の表と権限
-- Supabase の SQL Editor に貼って一度だけ実行する（何度実行しても同じ状態になる）。

-- 1ユーザー1行。保存データ（js/store.js の state）を丸ごと state に入れる。
create table if not exists public.castle_saves (
  user_id          uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  state            jsonb not null,
  updated_at       timestamptz not null default now(),  -- 最後に記録を送った時刻
  created_at       timestamptz not null default now(),  -- 登録日（初めてクラウドに保存した日）
  last_seen_at     timestamptz,                         -- 最後にアプリを開いた時刻（効果測定用）
  first_session_at timestamptz                          -- 初めて修練を記録した時刻（効果測定用）
);

-- 本人の行しか読めず、書けない。anon（ログインしていない人）には何も許さない。
alter table public.castle_saves enable row level security;

drop policy if exists "own row: select" on public.castle_saves;
drop policy if exists "own row: insert" on public.castle_saves;
drop policy if exists "own row: update" on public.castle_saves;
drop policy if exists "own row: delete" on public.castle_saves;

create policy "own row: select" on public.castle_saves
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own row: insert" on public.castle_saves
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own row: update" on public.castle_saves
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own row: delete" on public.castle_saves
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.castle_saves from anon;
grant select, insert, update, delete on public.castle_saves to authenticated;

-- 登録日は作られたときの値から変えさせない（クライアントが送ってきても無視する）
create or replace function public.castle_saves_keep_created_at()
returns trigger language plpgsql as $$
begin
  new.created_at := old.created_at;
  return new;
end $$;

drop trigger if exists castle_saves_keep_created_at on public.castle_saves;
create trigger castle_saves_keep_created_at
  before update on public.castle_saves
  for each row execute function public.castle_saves_keep_created_at();
