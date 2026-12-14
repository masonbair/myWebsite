-- Visitor recommendations from the site's corner bubble get their own list instead of landing in the inbox.
alter table public.items drop constraint items_list_check;
alter table public.items add constraint items_list_check check (list in ('inbox', 'todo', 'ideas', 'recommendations'));
