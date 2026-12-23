-- Sent-mail ledger: insert before send, so two racing triggers never send the same mail twice.
--
-- A key names the kind of mail, what it is about and its period (packages/notifications
-- deliveryKey): `plan-changed:<account>:Free>Pro:2026-12-23:email:<user>`. The edge functions
-- claim it (ops_api.mail_claim) before handing the mail to Brevo; only the call that inserted the
-- row sends. A failed send deletes it again (ops_api.mail_release). Keys hold ids only, never an
-- address or content. Rows older than 400 days are swept by mail_claim itself (the longest period
-- a key covers is a month).
--
-- thread_reply_v2 also returns the new message's id, so a reply mail is keyed per message.

create table ops.mail_log (
  key text primary key check (char_length(key) <= 400),
  kind text not null check (char_length(kind) <= 64),
  created_at timestamptz not null default now()
);
create index mail_log_created on ops.mail_log (created_at);
alter table ops.mail_log enable row level security;
create policy "no direct access" on ops.mail_log
  for all to anon, authenticated using (false) with check (false);
revoke all on ops.mail_log from public, anon, authenticated;
grant all on ops.mail_log to service_role;

create or replace function ops_api.mail_claim(p_key text, p_kind text)
returns boolean language plpgsql set search_path = '' as $$
declare inserted integer;
begin
  insert into ops.mail_log (key, kind) values (p_key, p_kind) on conflict (key) do nothing;
  get diagnostics inserted = row_count;
  if random() < 0.01 then
    delete from ops.mail_log where created_at < now() - interval '400 days';
  end if;
  return inserted > 0;
end $$;

create or replace function ops_api.mail_release(p_key text)
returns void language sql set search_path = '' as $$
  delete from ops.mail_log where key = p_key
$$;

create or replace function ops_api.thread_reply_v2(p_key text, p_token text, p_body text)
returns jsonb language plpgsql set search_path = '' as $$
declare r ops.reports; mid uuid;
begin
  select rr.* into r from ops.reports rr join ops.projects p on p.id = rr.project_id
  where p.public_key = p_key and rr.thread_token = p_token;
  if r.id is null then raise exception 'unknown thread' using errcode = 'P0002'; end if;
  insert into ops.messages (project_id, report_id, author, body) values (r.project_id, r.id, 'user', p_body)
  returning id into mid;
  update ops.reports set status = 'open'
  where project_id = r.project_id and id = r.id and status in ('replied', 'closed');
  return jsonb_build_object('project_id', r.project_id, 'report_id', r.id, 'message_id', mid);
end $$;

revoke execute on function ops_api.mail_claim(text, text) from public, anon, authenticated;
revoke execute on function ops_api.mail_release(text) from public, anon, authenticated;
grant execute on function ops_api.mail_claim(text, text) to service_role;
grant execute on function ops_api.mail_release(text) to service_role;
