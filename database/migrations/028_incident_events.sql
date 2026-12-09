-- Timeline of every incident: report received, notes, investigation started, resolution (rules section 21:
-- "every incident is logged with time, people involved, evidence and action taken").
CREATE TABLE incident_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  incident_id BIGINT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NULL,
  kind ENUM('reported','note','investigation_started','resolved') NOT NULL,
  note VARCHAR(2000) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
  INDEX idx_events_incident (incident_id, id)
) ENGINE=InnoDB;
