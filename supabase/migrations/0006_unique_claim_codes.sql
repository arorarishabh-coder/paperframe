-- QA-45: two frames waiting with the same code would let one claim bind both.
-- Live codes must be unique; the server retries with a fresh code on the rare clash.
drop index if exists devices_claim_code;
create unique index devices_claim_code_live on devices (claim_code) where claim_code is not null;
