-- =====================================================
-- L-Flow LINE診断フロー セッション管理テーブル
-- Supabase SQL Editor で実行してください
-- =====================================================

create table if not exists line_sessions (
  user_id          text        primary key,
  step             integer     not null default 0,
  -- 0: 未開始, 1-5: Q1-Q5回答待ち, 6: 診断完了

  -- スコア（タイプ判定用）
  score_starter    integer     not null default 0,  -- AI探求タイプ
  score_user       integer     not null default 0,  -- AI活用タイプ
  score_seller     integer     not null default 0,  -- AIパートナータイプ
  score_leader     integer     not null default 0,  -- DXリーダータイプ

  -- ステータス管理
  bot_status       text        not null default 'active',
  -- 'active' | 'stopped' | 'paused'

  -- 診断結果
  shindan_done     boolean     not null default false,
  result_type      text        not null default '',
  -- '' | 'A' | 'B' | 'C' | 'D'

  updated_at       timestamptz not null default now()
);

-- updated_at 自動更新トリガー
create or replace function update_lflow_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_lflow_updated_at on line_sessions;
create trigger trg_lflow_updated_at
  before update on line_sessions
  for each row execute procedure update_lflow_updated_at();

-- サービスロールキーでアクセスするため RLS は無効
alter table line_sessions disable row level security;

-- コメント
comment on table  line_sessions              is 'L-Flow LINEボット ユーザーセッション';
comment on column line_sessions.step         is '0:未開始 1-5:Q1-Q5回答待ち 6:診断完了';
comment on column line_sessions.bot_status   is 'active | stopped | paused';
comment on column line_sessions.result_type  is 'A:AI探求 B:AI活用 C:AIパートナー D:DXリーダー';
