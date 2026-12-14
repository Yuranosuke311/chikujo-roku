-- 効果測定（Supabase の SQL Editor で実行。表の持ち主の権限で全員分を数える）
-- 成果仮説：公開から1か月で、妹以外の登録者 5人以上、うち週3日以上使う人が 2人以上なら継続（仮置き）

-- 1) 登録者数と、登録から7日以内に修練した回数（先行指標）
select
  count(*)                                                        as 登録者,
  count(*) filter (where first_session_at is not null)            as 一度でも修練した人,
  count(*) filter (where first_session_at < created_at + interval '7 days') as 登録7日以内に修練した人
from public.castle_saves;

-- 2) 直近28日に修練した日数（週あたり）で並べる
select
  user_id,
  state->>'name'                                                  as 名前,
  created_at::date                                                as 登録日,
  last_seen_at::date                                              as 最後に開いた日,
  (select count(distinct (s->>'at')::timestamptz::date)
     from jsonb_array_elements(state->'sessions') s
    where (s->>'at')::timestamptz > now() - interval '28 days')    as 直近28日の修練日数,
  round((select count(distinct (s->>'at')::timestamptz::date)
     from jsonb_array_elements(state->'sessions') s
    where (s->>'at')::timestamptz > now() - interval '28 days') / 4.0, 1) as 週あたり
from public.castle_saves
order by 直近28日の修練日数 desc;

-- 3) 日誌の科目を自分で変えた人の割合（科目の編集が役に立っているか）
--    成果仮説：ログインした人の 3割以上が科目を変えていれば役に立っている、1割未満なら初めの科目で足りている（仮置き）
select
  count(*)                                                        as 登録者,
  count(*) filter (where state->'subjects' is not null
    and state->'subjects' <> '[{"name":"国語","color":"#a63c2e"},{"name":"数学","color":"#32485e"},{"name":"英語","color":"#5a6b45"},{"name":"理科","color":"#9c7c34"},{"name":"社会","color":"#6d4a68"},{"name":"その他","color":"#4c453b"}]'::jsonb)
                                                                  as 科目を変えた人
from public.castle_saves;

-- 4) 偶然の合戦を入れた日（2026-12-14 公開）の前後4週間で、修練した日1日あたりの出陣回数を比べる
--    成果仮説：後の方が 0.3回以上多ければ続ける。変わらなければ確率や出方を見直す（仮置き・2027年1月末に判断）
with s as (
  select (x->>'at')::timestamptz as at, coalesce(x->>'battleBy', '') as battle_by, (x->>'battle')::boolean as battle
    from public.castle_saves, jsonb_array_elements(state->'sessions') x
),
t as (
  select case when at >= '2026-12-14' then '後' else '前' end as 期間, at::date as d, battle_by, battle
    from s
   where at >= timestamptz '2026-12-14' - interval '28 days' and at < timestamptz '2026-12-14' + interval '28 days'
)
select 期間,
       count(*)                                         as 出陣回数,
       count(distinct d)                                as 修練した日数,
       round(count(*)::numeric / nullif(count(distinct d), 0), 2) as 一日あたり出陣,
       count(*) filter (where battle_by = 'chance')     as 偶然の合戦
  from t
 group by 期間
 order by 期間 desc;

-- 5) 初陣の巡見（はじめの一城を引く）を入れる前と後で、始めた日の出陣と、始めて7日以内の修練を比べる
--    「後」＝初陣の巡見で始めた人（state.firstCastle がある）。「前」＝小倉城で始めた人（この項目がない）
--    成果仮説：後の方が「始めた日に出陣した人の割合」で +10pt 以上なら続ける。差がなければ演出を短くする。
--    下がれば元に戻す（仮置き・導入から4週間後か、後の人が30人になった時点で判断）
with u as (
  select coalesce(state->>'firstCastle', '（小倉城で開始）')                        as 初めの城,
         case when state->>'firstCastle' is null then '前' else '後' end         as 期間,
         coalesce((state->>'firstDrawAt')::timestamptz, (state->>'createdAt')::timestamptz) as started_at,
         (select min((x->>'at')::timestamptz) from jsonb_array_elements(state->'sessions') x) as first_at
    from public.castle_saves
)
select 期間, 初めの城,
       count(*)                                                                   as 人数,
       count(*) filter (where first_at::date = started_at::date)                  as 始めた日に出陣,
       round(100.0 * count(*) filter (where first_at::date = started_at::date) / nullif(count(*), 0), 1) as 始めた日に出陣_割合,
       count(*) filter (where first_at < started_at + interval '7 days')          as 七日以内に修練,
       round(100.0 * count(*) filter (where first_at < started_at + interval '7 days') / nullif(count(*), 0), 1) as 七日以内に修練_割合
  from u
 group by rollup (期間, 初めの城)
 order by 期間 desc nulls last, 初めの城;
