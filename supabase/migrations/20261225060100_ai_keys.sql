-- The key each person has for an AI provider.
--
-- The key itself is encrypted in Vault, and this table only points at it. Nobody can
-- read either through the API: there are no policies and no grants for signed-in
-- people. Only the `ai` Edge Function can, and it never sends a key back.

create table public.ai_keys (
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('openai', 'xai', 'anthropic', 'google', 'deepseek')),
  secret_id uuid not null,
  -- The last four characters, so that its owner can tell which key this is.
  hint text not null,
  model text not null,
  in_use boolean not null default false,
  primary key (user_id, provider)
);
create unique index ai_keys_one_in_use on public.ai_keys (user_id) where in_use;
alter table public.ai_keys enable row level security;
revoke all on public.ai_keys from public, anon, authenticated;
grant select, delete on public.ai_keys to service_role;

-- However a row goes, even with its owner's account, the key goes too.
create function public.forget_ai_key() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.secret_id;
  return old;
end $$;
create trigger forget_ai_key after delete on public.ai_keys for each row execute function public.forget_ai_key();

-- Makes one provider the one that is used, and sets its model.
create function public.use_ai_key(p_user uuid, p_provider text, p_model text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.ai_keys set in_use = false where user_id = p_user and in_use and provider <> p_provider;
  update public.ai_keys set in_use = true, model = p_model where user_id = p_user and provider = p_provider;
end $$;

-- Stores a key, or replaces the one there. A new key is the one used from then on.
create function public.save_ai_key(p_user uuid, p_provider text, p_key text, p_model text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  known uuid;
  kept text;
begin
  select secret_id, model into known, kept from public.ai_keys where user_id = p_user and provider = p_provider;
  if known is null then
    insert into public.ai_keys (user_id, provider, secret_id, hint, model)
      values (p_user, p_provider, vault.create_secret(p_key, 'ai:' || p_user || ':' || p_provider), right(p_key, 4), p_model);
  else
    perform vault.update_secret(known, p_key);
    update public.ai_keys set hint = right(p_key, 4) where user_id = p_user and provider = p_provider;
  end if;
  perform public.use_ai_key(p_user, p_provider, coalesce(kept, p_model));
end $$;

-- The key of one provider, or of the one in use.
create function public.read_ai_key(p_user uuid, p_provider text default null) returns table (provider text, model text, key text)
language sql stable security definer set search_path = '' as $$
  select k.provider, k.model, s.decrypted_secret
    from public.ai_keys k join vault.decrypted_secrets s on s.id = k.secret_id
   where k.user_id = p_user and case when p_provider is null then k.in_use else k.provider = p_provider end
$$;

revoke execute on function public.forget_ai_key, public.use_ai_key, public.save_ai_key, public.read_ai_key from public, anon, authenticated;
grant execute on function public.use_ai_key, public.save_ai_key, public.read_ai_key to service_role;
