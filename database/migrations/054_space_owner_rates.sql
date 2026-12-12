-- What a studio owner expects to EARN per slot (before Elite Spaces' commission) and the most they will
-- discount it. Visible only to that owner and to admins; customers never see these numbers.
-- Money in paise. Hourly slots: morning, afternoon, evening, weekend. Packages: half_day (4 h), full_day (8 h).
CREATE TABLE space_owner_rates (
  space_id BIGINT UNSIGNED NOT NULL,
  slot ENUM('morning', 'afternoon', 'evening', 'weekend', 'half_day', 'full_day') NOT NULL,
  expected_paise INT UNSIGNED NOT NULL,
  max_discount_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (space_id, slot),
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
) ENGINE=InnoDB;
