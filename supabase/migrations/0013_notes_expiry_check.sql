-- prd-qa (7.2): a note can't expire before it was posted, even when written through the API directly.
alter table notes add constraint notes_expiry_after_created check (expires_at is null or expires_at > created_at);
