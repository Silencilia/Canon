-- Concept art can have several versions, each with a name. image_id stays the primary one.
alter table public.entries add column art jsonb;
comment on column public.entries.image_id is 'The primary version of the concept art, shown wide.';
comment on column public.entries.art is '[{imageId, name}]: every version of the concept art, in order. Null when there is only one, without a name.';

-- Format 6 is format 5 with versions of concept art. Older copies of the app keep
-- working: they are still let in, and what they save leaves the versions alone.
create or replace function public.check_format(p_format integer) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_format is null or p_format not in (4, 5, 6) then
    raise exception 'this database needs format 6' using errcode = 'PT426';
  end if;
end $$;

create or replace function public.save_world(p_id uuid, p_name text, p_positions jsonb, p_revision integer, p_changes jsonb, p_format integer) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  next_revision integer;
  t text;
  columns text;
  updates text;
begin
  perform public.check_format(p_format);
  if p_revision = 0 then
    insert into public.worlds (id, name, positions) values (p_id, p_name, p_positions)
      on conflict (id) do nothing returning revision into next_revision;
  else
    update public.worlds set name = p_name, positions = p_positions, revision = revision + 1, updated_at = now()
      where id = p_id and revision = p_revision returning revision into next_revision;
  end if;
  if next_revision is null then
    raise exception 'stale world' using errcode = 'PT409';
  end if;

  foreach t in array array['calendars', 'entry_types', 'folders', 'entries', 'relation_families', 'relation_types', 'relations', 'storylines', 'chapters', 'scenes', 'texts'] loop
    continue when not p_changes ? t;
    select string_agg(quote_ident(attname), ', ' order by attnum),
           string_agg(format('%1$I = excluded.%1$I', attname), ', ' order by attnum) filter (where attname not in ('world_id', 'id'))
      into columns, updates
      from pg_catalog.pg_attribute
      where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped and attidentity = ''
        -- A copy must not clear what it does not know about.
        and not (t = 'entries' and (p_format < 5 and attname = 'avatar_id' or p_format < 6 and attname = 'art'));
    execute format('delete from public.%I where world_id = $1 and id in (select jsonb_array_elements_text($2))', t)
      using p_id, coalesce(p_changes -> t -> 'delete', '[]');
    execute format(
      'insert into public.%1$I (%2$s)
         select %2$s from jsonb_populate_recordset(null::public.%1$I,
           (select coalesce(jsonb_agg(r || jsonb_build_object(''world_id'', $1) order by n), ''[]'') from jsonb_array_elements($2) with ordinality as e (r, n)))
         on conflict (world_id, id) do update set %3$s', t, columns, updates)
      using p_id, coalesce(p_changes -> t -> 'upsert', '[]');
  end loop;
  return next_revision;
end $$;
