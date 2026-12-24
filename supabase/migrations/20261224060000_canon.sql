-- Canon's data, one row for each thing in a world.
--
-- Classes (character, place, group, artifact, idea, event) are fixed, because the
-- app gives each its own behaviour. Types, relation types and calendars are rows,
-- so a new one never needs a change here.
--
-- Ids come from the app and are unique within a world. Foreign keys are checked
-- at the end of a transaction, so one save can hold changes in any order.

create table public.worlds (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '',
  -- Where entries were dragged to on the relations map.
  positions jsonb not null default '{}',
  -- Goes up with each save, so that two open copies cannot overwrite each other.
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);
create index worlds_owner on public.worlds (owner_id);

create table public.calendars (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  name text not null,
  abbr text not null,
  aliases jsonb not null default '[]',
  -- {calendarId, year, own}: this calendar's year `own` is the other one's year `year`.
  anchor jsonb,
  year_length double precision not null default 1 check (year_length > 0),
  months integer not null default 12 check (months > 0),
  note text,
  primary key (world_id, id)
);

create table public.entry_types (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  class_id text not null check (class_id in ('character', 'place', 'group', 'artifact', 'idea', 'event')),
  name text not null,
  primary key (world_id, id)
);

create table public.folders (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  type_id text not null,
  parent_id text,
  name text not null,
  primary key (world_id, id),
  foreign key (world_id, type_id) references public.entry_types deferrable initially deferred,
  foreign key (world_id, parent_id) references public.folders deferrable initially deferred
);

create table public.entries (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  -- Null for the free writing page, which has no class.
  type_id text,
  folder_id text,
  -- [{text, kind}], with exactly one of kind "main".
  names jsonb not null,
  summary text not null default '',
  body jsonb,
  image_id text,
  -- Artifacts only: there is just one of it in the world.
  is_unique boolean not null default false,
  -- {calendarId, year, month?, precision, approximate?}
  starts jsonb,
  ends jsonb,
  -- Events only: the ids of the entries that take part.
  involved jsonb,
  seq bigint generated always as identity,
  primary key (world_id, id),
  foreign key (world_id, type_id) references public.entry_types deferrable initially deferred,
  foreign key (world_id, folder_id) references public.folders deferrable initially deferred
);
create index entries_type on public.entries (world_id, type_id);
create index entries_folder on public.entries (world_id, folder_id);

create table public.relation_families (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  name text not null,
  colour smallint not null check (colour between 1 and 8),
  primary key (world_id, id)
);

create table public.relation_types (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  family_id text not null,
  forward text not null,
  inverse text not null,
  -- The classes that may stand on each side.
  from_classes jsonb not null,
  to_classes jsonb not null,
  -- Draw the first entry inside the second when that is a group.
  inside boolean not null default false,
  primary key (world_id, id),
  foreign key (world_id, family_id) references public.relation_families deferrable initially deferred
);

create table public.relations (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  type_id text not null,
  from_id text not null,
  to_id text not null,
  -- {eventId} or {date}
  starts jsonb,
  ends jsonb,
  secret boolean not null default false,
  seq bigint generated always as identity,
  primary key (world_id, id),
  foreign key (world_id, type_id) references public.relation_types deferrable initially deferred,
  foreign key (world_id, from_id) references public.entries deferrable initially deferred,
  foreign key (world_id, to_id) references public.entries deferrable initially deferred
);
create index relations_type on public.relations (world_id, type_id);
create index relations_from on public.relations (world_id, from_id);
create index relations_to on public.relations (world_id, to_id);

create table public.storylines (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  title text not null,
  primary key (world_id, id)
);

create table public.chapters (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  storyline_id text not null,
  title text not null,
  primary key (world_id, id),
  foreign key (world_id, storyline_id) references public.storylines deferrable initially deferred
);

create table public.scenes (
  world_id uuid not null references public.worlds (id) on delete cascade,
  id text not null,
  sort integer not null,
  chapter_id text not null,
  title text not null,
  status text not null check (status in ('Idea', 'Draft', 'Done')),
  body jsonb,
  pov_id text,
  place_id text,
  event_ids jsonb not null default '[]',
  date jsonb,
  primary key (world_id, id),
  foreign key (world_id, chapter_id) references public.chapters deferrable initially deferred,
  foreign key (world_id, pov_id) references public.entries deferrable initially deferred,
  foreign key (world_id, place_id) references public.entries deferrable initially deferred
);
create index scenes_pov on public.scenes (world_id, pov_id);
create index scenes_place on public.scenes (world_id, place_id);

-- Only the owner of a world can read or change anything in it.

alter table public.worlds enable row level security;
create policy "Owners only" on public.worlds for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.worlds from anon;
grant select, insert, update, delete on public.worlds to authenticated;

do $$
declare t text;
begin
  foreach t in array array['calendars', 'entry_types', 'folders', 'entries', 'relation_families', 'relation_types', 'relations', 'storylines', 'chapters', 'scenes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "Owners only" on public.%I for all to authenticated
         using (world_id in (select id from public.worlds where owner_id = (select auth.uid())))
         with check (world_id in (select id from public.worlds where owner_id = (select auth.uid())))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- A whole world in one answer, which also avoids the limit on rows per request.
create function public.load_world(p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
  rows jsonb;
  t text;
begin
  select to_jsonb(w) - 'owner_id' into result from public.worlds w where w.id = p_id;
  if result is null then return null; end if;
  foreach t in array array['calendars', 'entry_types', 'folders', 'relation_families', 'relation_types', 'storylines', 'chapters', 'scenes', 'entries', 'relations'] loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) - ''world_id'' order by x.%I), ''[]'') from public.%I x where x.world_id = $1',
      case when t in ('entries', 'relations') then 'seq' else 'sort' end, t)
      into rows using p_id;
    result := result || jsonb_build_object(t, rows);
  end loop;
  return result;
end $$;

-- Saves one set of changes completely or not at all, and returns the new revision.
-- p_changes is {table: {upsert: [row], delete: [id]}}. p_revision is the one the
-- changes were made on, or 0 for a new world.
create function public.save_world(p_id uuid, p_name text, p_positions jsonb, p_revision integer, p_changes jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  next_revision integer;
  t text;
  columns text;
  updates text;
begin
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

  foreach t in array array['calendars', 'entry_types', 'folders', 'entries', 'relation_families', 'relation_types', 'relations', 'storylines', 'chapters', 'scenes'] loop
    continue when not p_changes ? t;
    select string_agg(quote_ident(attname), ', ' order by attnum),
           string_agg(format('%1$I = excluded.%1$I', attname), ', ' order by attnum) filter (where attname not in ('world_id', 'id'))
      into columns, updates
      from pg_catalog.pg_attribute
      where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped and attidentity = '';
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

revoke execute on function public.load_world, public.save_world from public, anon;
grant execute on function public.load_world, public.save_world to authenticated;

-- Images are private files, in a folder named after their owner.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('images', 'images', false, 10485760, array['image/*']);
create policy "Owners read images" on storage.objects for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners add images" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners replace images" on storage.objects for update to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Owners delete images" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
