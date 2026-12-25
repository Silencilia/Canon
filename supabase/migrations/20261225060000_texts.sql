-- What the user writes moves out of entries, storylines, chapters and scenes into
-- `texts`, one row for each thing in each language. The languages are independent:
-- saving one never touches another, and a language nothing is written in has no row.
-- A new language only needs a new value in the check on `lang`.
--
-- An entry's other names stay on the entry, because they belong to no language.

create table public.texts (
  world_id uuid not null references public.worlds (id) on delete cascade,
  -- Made by the app from the three below, such as "entry_id:mara:zh".
  id text not null,
  lang text not null check (lang in ('en', 'zh')),
  -- Exactly one of these says what the text belongs to.
  entry_id text,
  storyline_id text,
  chapter_id text,
  scene_id text,
  title text not null default '',
  summary text not null default '',
  body jsonb,
  primary key (world_id, id),
  check (num_nonnulls(entry_id, storyline_id, chapter_id, scene_id) = 1),
  unique (world_id, entry_id, lang),
  unique (world_id, storyline_id, lang),
  unique (world_id, chapter_id, lang),
  unique (world_id, scene_id, lang),
  foreign key (world_id, entry_id) references public.entries on delete cascade deferrable initially deferred,
  foreign key (world_id, storyline_id) references public.storylines on delete cascade deferrable initially deferred,
  foreign key (world_id, chapter_id) references public.chapters on delete cascade deferrable initially deferred,
  foreign key (world_id, scene_id) references public.scenes on delete cascade deferrable initially deferred
);

alter table public.texts enable row level security;
create policy "Owners only" on public.texts for all to authenticated
  using (world_id in (select id from public.worlds where owner_id = (select auth.uid())))
  with check (world_id in (select id from public.worlds where owner_id = (select auth.uid())));
revoke all on public.texts from anon;
grant select, insert, update, delete on public.texts to authenticated;

-- Sort what is already written by the language it is in. src/data/migrate.ts does
-- the same for backups, and a test holds the two together.

-- A few names in the other script do not change the language of a text.
create function pg_temp.lang_of(t text) returns text language sql immutable as $$
  select case when han > 0 and han * 2 >= latin then 'zh' else 'en' end
  from (select length(regexp_replace(t, '[^㐀-䶿一-鿿豈-﫿𠀀-𪛟々〇]', '', 'g')) as han,
               length(regexp_replace(normalize(t, NFC), '[^A-Za-zÀ-ÖØ-öø-ʸḀ-ỿ]', '', 'g')) as latin) n
$$;
-- The words of a body, including what its links say.
create function pg_temp.words(body jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(case when n ->> 'type' = 'entryLink' then n #>> '{attrs,label}' else n ->> 'text' end, ''), '')
  from jsonb_path_query(body, 'strict $.** ? (@.type() == "object" && (@.type == "text" || @.type == "entryLink"))', silent => true) n
$$;
-- An editor that was emptied still holds a paragraph.
create function pg_temp.written(body jsonb) returns jsonb language sql immutable as $$
  select case when exists (
    select 1 from jsonb_path_query(body, 'strict $.** ? (@.type() == "object" && exists (@.type) && @.type != "doc" && @.type != "paragraph")', silent => true)
  ) then body end
$$;

with old as (
  select world_id, 'entry_id' as kind, id as owner, summary, body,
         coalesce((select n ->> 'text' from jsonb_array_elements(names) n where n ->> 'kind' = 'main' limit 1), '') as title
    from public.entries
  union all select world_id, 'storyline_id', id, '', null, title from public.storylines
  union all select world_id, 'chapter_id', id, '', null, title from public.chapters
  union all select world_id, 'scene_id', id, '', body, title from public.scenes
), sorted as (
  select world_id, kind, owner, lang,
         case when pg_temp.lang_of(title) = lang then title else '' end as title,
         case when pg_temp.lang_of(summary) = lang then summary else '' end as summary,
         case when pg_temp.lang_of(pg_temp.words(body)) = lang then body end as body
    from old cross join unnest(array['en', 'zh']) as lang
)
insert into public.texts (world_id, id, lang, entry_id, storyline_id, chapter_id, scene_id, title, summary, body)
  select world_id, kind || ':' || owner || ':' || lang, lang,
         case kind when 'entry_id' then owner end, case kind when 'storyline_id' then owner end,
         case kind when 'chapter_id' then owner end, case kind when 'scene_id' then owner end,
         title, summary, body
    from sorted
   where title ~ '\S' or summary ~ '\S' or pg_temp.written(body) is not null;

update public.entries set names = coalesce(
  (select jsonb_agg(n order by i) from jsonb_array_elements(names) with ordinality as e (n, i) where n ->> 'kind' <> 'main'), '[]');
alter table public.entries rename column names to aliases;
comment on column public.entries.aliases is '[{text, kind}]: other names, in any language. The main name in each language is its title in texts.';

-- Everything in these columns is in texts now.
alter table public.entries drop column summary, drop column body;
alter table public.storylines drop column title;
alter table public.chapters drop column title;
alter table public.scenes drop column title, drop column body;

-- Both functions now ask which shape of data the app works with. A copy of the app
-- from before this change is refused, instead of saving a world without its texts.

create function public.check_format(p_format integer) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_format is distinct from 4 then
    raise exception 'this database needs format 4' using errcode = 'PT426';
  end if;
end $$;

drop function public.load_world(uuid);
create function public.load_world(p_id uuid, p_format integer) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  result jsonb;
  rows jsonb;
  t text;
begin
  perform public.check_format(p_format);
  select to_jsonb(w) - 'owner_id' into result from public.worlds w where w.id = p_id;
  if result is null then return null; end if;
  foreach t in array array['calendars', 'entry_types', 'folders', 'relation_families', 'relation_types', 'storylines', 'chapters', 'scenes', 'entries', 'relations', 'texts'] loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) - ''world_id'' order by x.%I), ''[]'') from public.%I x where x.world_id = $1',
      case when t in ('entries', 'relations') then 'seq' when t = 'texts' then 'id' else 'sort' end, t)
      into rows using p_id;
    result := result || jsonb_build_object(t, rows);
  end loop;
  return result;
end $$;

drop function public.save_world(uuid, text, jsonb, integer, jsonb);
create function public.save_world(p_id uuid, p_name text, p_positions jsonb, p_revision integer, p_changes jsonb, p_format integer) returns integer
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

revoke execute on function public.check_format, public.load_world, public.save_world from public, anon;
grant execute on function public.check_format, public.load_world, public.save_world to authenticated;
