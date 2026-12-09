-- The talents our team proposes for a Get Matched request (up to 3), with a note for the customer.
-- availability_confirmed: the team checked the date with the talent (no talent calendars yet).
CREATE TABLE match_shortlist (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL,
  talent_id BIGINT UNSIGNED NOT NULL,
  note VARCHAR(300) NULL,
  availability_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  position TINYINT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (request_id) REFERENCES match_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (talent_id) REFERENCES talent_profiles(id),
  UNIQUE KEY uq_match_talent (request_id, talent_id)
) ENGINE=InnoDB;
