-- Showcase feed (rules section 20): approved portfolio videos of up to 60 seconds appear automatically;
-- admins can keep a video out of the feed with this switch.
ALTER TABLE talent_media ADD COLUMN showcase_hidden TINYINT(1) NOT NULL DEFAULT 0 AFTER sort_order;
