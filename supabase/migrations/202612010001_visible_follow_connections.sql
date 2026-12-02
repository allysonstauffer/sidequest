begin;

drop policy if exists "Users can view their follows"
  on public.user_follows;
drop policy if exists "Members can view follow connections"
  on public.user_follows;
create policy "Members can view follow connections"
  on public.user_follows for select
  to authenticated
  using (true);

create or replace function public.get_profile_follow_connections(
  p_user_id uuid,
  p_kind text,
  p_offset integer default 0
)
returns table (connection_id uuid)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_user_id is null or p_kind is null or p_kind not in ('followers', 'following')
     or p_offset is null or p_offset < 0 then
    raise exception 'Invalid follow list request';
  end if;

  return query
    select case when p_kind = 'followers' then f.follower_id else f.followed_id end
    from public.user_follows f
    where (p_kind = 'followers' and f.followed_id = p_user_id)
       or (p_kind = 'following' and f.follower_id = p_user_id)
    order by f.created_at desc,
      case when p_kind = 'followers' then f.follower_id else f.followed_id end
    limit 51 offset p_offset;
end;
$$;

revoke all on function public.get_profile_follow_connections(uuid, text, integer) from public, anon;
grant execute on function public.get_profile_follow_connections(uuid, text, integer) to authenticated;

notify pgrst, 'reload schema';

commit;
