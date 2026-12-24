-- Where an entry was dragged to in its list. Null for one that was never placed.
alter table public.entries add column sort_order double precision;
