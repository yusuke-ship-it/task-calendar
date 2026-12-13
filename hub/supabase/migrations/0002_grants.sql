-- 新しい Supabase プロジェクトでは、SQL で作った表に Data API 用の権限が自動で付かない。
-- アプリのサーバー側（service_role）だけに読み書きを許可する。
-- スマホ側（anon / authenticated）は表を直接さわらず、ログインにだけ Supabase を使うので許可しない。
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
