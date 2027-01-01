-- Add explicit editorial control over the featured writing card.
alter table public.posts
  add column if not exists is_featured boolean not null default false;

-- At most one published post can be featured at a time.
create unique index if not exists posts_single_featured_published_idx
  on public.posts (is_featured)
  where is_featured = true and status = 'published';

-- Switch the featured article atomically from the authenticated writing studio.
create or replace function public.set_featured_post(target_post_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.posts
  set is_featured = false
  where is_featured = true;

  if target_post_id is not null then
    update public.posts
    set is_featured = true
    where id = target_post_id
      and status = 'published';

    if not found then
      raise exception 'Only an existing published post can be featured.';
    end if;
  end if;
end;
$$;

grant execute on function public.set_featured_post(uuid) to authenticated;
