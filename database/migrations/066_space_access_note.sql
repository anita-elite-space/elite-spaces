-- "Key and entry": how customers get in (who to collect the key from). Shown to a customer only on a confirmed
-- booking, until it ends; never on the public space page. Needed before "Send for review". No contact details.
ALTER TABLE spaces
  ADD COLUMN access_note VARCHAR(500) NULL AFTER description;
