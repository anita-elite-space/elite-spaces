-- Customer prices set by Elite Spaces per time slot (in paise). Hourly slots are per hour; half_day (4 h) and
-- full_day (8 h) are package prices. A slot without a row uses spaces.price_per_hour_paise (the base price).
-- Owners never see these; customers see them on the studio page.
CREATE TABLE space_prices (
  space_id BIGINT UNSIGNED NOT NULL,
  slot ENUM('morning', 'afternoon', 'evening', 'weekend', 'half_day', 'full_day') NOT NULL,
  price_paise INT UNSIGNED NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (space_id, slot),
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
) ENGINE=InnoDB;
