-- Owners accept the "Pricing & offers" terms (Elite Spaces sets prices, offers and discounts) when saving
-- their expected rates. Recorded per space with the terms version and time.
ALTER TABLE spaces
  ADD COLUMN pricing_terms_version VARCHAR(20) NULL AFTER owner_terms_accepted_at,
  ADD COLUMN pricing_terms_accepted_at DATETIME NULL AFTER pricing_terms_version;
