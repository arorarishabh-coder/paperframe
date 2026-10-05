-- Owners can read their frame's connection report (no passwords in it) and clock state.
grant select (net, time_ok) on devices to authenticated;
