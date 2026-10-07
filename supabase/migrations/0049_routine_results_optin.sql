-- QA of 0046: results pages and AI messages are opt-in (a new frame behaviour needs the owner's OK;
-- AI sends data to Anthropic). Messages are kept per set of ticked steps, so a later tick gets a
-- fresh message that matches the stars.
alter table routines alter column ai_messages set default false;
update routines set ai_messages = false, results_time = null;
alter table routine_messages add column done_key text not null default '';
