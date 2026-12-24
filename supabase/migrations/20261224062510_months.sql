-- Lets a calendar say how long its months are and what they are called.
-- Both are optional: [days of each month] and [name of each month].
alter table public.calendars add column month_days jsonb, add column month_names jsonb;
