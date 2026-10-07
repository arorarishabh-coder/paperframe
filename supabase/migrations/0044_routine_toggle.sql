-- QA of 0042: ticking a step is one atomic statement (two quick taps, or two phones, never lose a
-- tick). Security invoker: the routine_progress policies still apply.
create or replace function toggle_routine_step(p_routine uuid, p_day date, p_step int) returns int[]
language sql security invoker set search_path = public as $$
  insert into routine_progress (routine_id, user_id, day, done)
  values (p_routine, auth.uid(), p_day, array[p_step])
  on conflict (routine_id, day) do update
    set done = case when p_step = any(routine_progress.done) then array_remove(routine_progress.done, p_step)
                    else array_append(routine_progress.done, p_step) end,
        updated_at = now()
  returning done
$$;
grant execute on function toggle_routine_step(uuid, date, int) to authenticated;
