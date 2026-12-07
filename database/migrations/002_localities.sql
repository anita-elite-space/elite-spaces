-- Areas (localities) managed by admins. Studios must use one of these names.
CREATE TABLE localities (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  city VARCHAR(80) NOT NULL DEFAULT 'Pune',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_localities_city_name (city, name)
) ENGINE=InnoDB;

INSERT INTO localities (name, sort_order) VALUES
  ('Baner', 1), ('Kothrud', 2), ('Koregaon Park', 3), ('Viman Nagar', 4), ('Aundh', 5);

-- Early local sample data used the city name as the area.
UPDATE spaces SET locality = 'Baner' WHERE locality = 'Pune';
