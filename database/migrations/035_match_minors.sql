-- "This event involves children" on Get Matched requests: only police-verified talent can be shortlisted.
ALTER TABLE match_requests ADD COLUMN involves_minors TINYINT(1) NOT NULL DEFAULT 0 AFTER guests;
