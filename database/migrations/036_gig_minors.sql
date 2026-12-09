-- "This event involves children" on gigs: only police-verified talent see and apply.
ALTER TABLE gigs ADD COLUMN involves_minors TINYINT(1) NOT NULL DEFAULT 0 AFTER guests;
