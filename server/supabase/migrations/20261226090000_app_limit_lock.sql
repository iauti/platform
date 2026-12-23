-- The app limit under concurrency.
--
-- check_app_limit counted the account's projects without a lock, so two create_app calls for the
-- same Free account running at once could both count 0 and both insert. It now takes the
-- account's row lock (SELECT … FOR UPDATE) before counting. create_app and create_project call it
-- in the transaction that inserts the project, so a second call waits for the first to commit and
-- then counts its project (READ COMMITTED: the count is a new statement, a new snapshot).
-- A row lock needs a VOLATILE function (it was STABLE).

create or replace function ops.check_app_limit(p_account uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare lim integer; owned integer; plan_name text;
begin
  if ops.is_admin() then return; end if;
  select a.plan into plan_name from ops.accounts a where a.id = p_account for update;
  lim := ops.plan_app_limit(coalesce(plan_name, 'free'));
  if lim is null then return; end if;
  select count(*) into owned from ops.projects p where p.account_id = p_account;
  if owned >= lim then
    raise exception 'app_limit: the % plan includes % app(s)', initcap(coalesce(plan_name, 'free')), lim
      using errcode = 'PT402', hint = 'Upgrade to Pro to add more apps.';
  end if;
end $$;

revoke execute on function ops.check_app_limit(uuid) from public, anon, authenticated;
