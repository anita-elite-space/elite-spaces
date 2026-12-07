USE elite_spaces;
-- Sample data for local development only (fictional phone numbers).
INSERT INTO users (phone, name, role) VALUES
  ('+919000000001', 'Test Owner', 'owner'),
  ('+919000000002', 'Test Renter', 'renter'),
  ('+919000000003', 'Test Admin', 'admin');

INSERT INTO spaces (owner_id, name, slug, description, space_type, locality, address, price_per_hour_paise, status, instant_book)
VALUES
  (1, 'Elite Motion Studio', 'elite-motion-studio', 'Dance and movement studio.', 'dance', 'Baner', 'Baner, Pune', 60000, 'verified', 1),
  (1, 'Podcast & Creator Studio', 'podcast-creator-studio', 'Podcast and content studio.', 'podcast', 'Baner', 'Baner, Pune', 80000, 'verified', 1);

INSERT INTO availability_rules (space_id, weekday, open_time, close_time)
SELECT s.id, d.weekday, '07:00:00', '22:00:00' FROM spaces s CROSS JOIN
  (SELECT 0 AS weekday UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6) d;
