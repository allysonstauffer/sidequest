begin;

do $$
declare
  typo_id text;
begin
  select id into typo_id
  from public.hobby_categories
  where lower(name) = 'hikinh';

  if typo_id is null then
    return;
  end if;

  if typo_id = 'hiking' or not exists (
    select 1 from public.hobby_categories
    where id = 'hiking' and lower(name) = 'hiking'
  ) then
    raise exception 'Cannot merge hikinh: the Hiking category is missing or invalid.';
  end if;

  delete from public.user_hobbies as typo
  where typo.hobby = typo_id
    and exists (
      select 1 from public.user_hobbies as existing
      where existing.user_id = typo.user_id
        and existing.hobby = 'hiking'
    );

  update public.user_hobbies set hobby = 'hiking' where hobby = typo_id;
  update public.projects set hobby = 'hiking' where hobby = typo_id;
  update public.sidequests set hobby = 'hiking' where hobby = typo_id;
  update public.communities set hobby = 'hiking' where hobby = typo_id;

  delete from public.hobby_categories where id = typo_id;
end;
$$;

commit;
