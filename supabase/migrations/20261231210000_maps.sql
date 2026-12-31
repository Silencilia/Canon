-- Maps of the world. Each is one row, because its regions, places and roads share borders
-- and points, and so change together. What they stand for is an entry, and that entry
-- holds the name, the texts and the events.
create table public.maps (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  name text not null default '',
  -- {left, top, width, height}: the part of the map in use.
  frame jsonb not null,
  -- {x, y, length, distance, unit}: a bar on the map and what its length stands for.
  scale jsonb,
  -- [{id, entryId, parentId, colour, capitalId, shape}]. A shape is a list of rings, and a ring is x, y, x, y…
  regions jsonb not null default '[]',
  -- [{id, entryId, icon, x, y}]
  places jsonb not null default '[]',
  -- One network: {nodes: [{id, x, y, placeId}], links: [[id, id]]}.
  roads jsonb not null default '{"nodes": [], "links": []}',
  -- {kind: shape}. Wherever there is none, there is ocean.
  ground jsonb not null default '{}',
  primary key (world_id, id)
);

alter table public.maps enable row level security;
create policy "Owners only" on public.maps for all to authenticated
  using (world_id in (select id from public.worlds where owner_id = (select auth.uid())))
  with check (world_id in (select id from public.worlds where owner_id = (select auth.uid())));
revoke all on public.maps from anon;
grant select, insert, update, delete on public.maps to authenticated;

-- Format 9 is format 8 with maps. Older copies of the app keep working: they never send
-- any, so what they save leaves the maps alone.
create or replace function public.check_format(p_format integer) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_format is null or p_format not in (4, 5, 6, 7, 8, 9) then
    raise exception 'this database needs format 9' using errcode = 'PT426';
  end if;
end $$;

create or replace function public.load_world(p_id uuid, p_format integer) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
  rows jsonb;
  t text;
begin
  perform public.check_format(p_format);
  select to_jsonb(w) - 'owner_id' into result from public.worlds w where w.id = p_id;
  if result is null then return null; end if;
  foreach t in array array['calendars', 'entry_types', 'folders', 'relation_families', 'relation_types', 'storylines', 'chapters', 'scenes', 'entries', 'relations', 'texts', 'maps'] loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) - ''world_id'' order by x.%I), ''[]'') from public.%I x where x.world_id = $1',
      case when t in ('entries', 'relations') then 'seq' when t = 'texts' then 'id' else 'sort' end, t)
      into rows using p_id;
    result := result || jsonb_build_object(t, rows);
  end loop;
  return result;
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

  foreach t in array array['calendars', 'entry_types', 'folders', 'entries', 'relation_families', 'relation_types', 'relations', 'storylines', 'chapters', 'scenes', 'texts', 'maps'] loop
    continue when not p_changes ? t;
    select string_agg(quote_ident(attname), ', ' order by attnum),
           string_agg(format('%1$I = excluded.%1$I', attname), ', ' order by attnum) filter (where attname not in ('world_id', 'id'))
      into columns, updates
      from pg_catalog.pg_attribute
      where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped and attidentity = ''
        -- A copy must not clear what it does not know about.
        and not (t = 'entries' and (p_format < 5 and attname = 'avatar_id' or p_format < 6 and attname = 'art' or p_format < 7 and attname = 'forms' or p_format < 8 and attname in ('is_generic', 'staged')));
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
