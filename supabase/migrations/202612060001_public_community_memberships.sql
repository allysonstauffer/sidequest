begin;

-- Community pages are public, including their member counts and lists.
-- Match the existing production read policy without widening write access.
alter table public.community_memberships enable row level security;
grant select on public.community_memberships to anon, authenticated;

drop policy if exists "Users can view their community memberships"
  on public.community_memberships;
drop policy if exists "Anyone can view community memberships"
  on public.community_memberships;
create policy "Anyone can view community memberships"
  on public.community_memberships for select
  to anon, authenticated
  using (true);

-- The existing INSERT and DELETE policies still require user_id = auth.uid().
-- No UPDATE policy is added. Existing memberships are preserved.
notify pgrst, 'reload schema';

commit;
