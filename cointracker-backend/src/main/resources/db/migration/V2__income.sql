-- Existing rows keep their expense category. Exactly one field identifies the entry type.
ALTER TABLE expenses ALTER COLUMN category DROP NOT NULL;
ALTER TABLE expenses ADD COLUMN income_source VARCHAR(30)
    CHECK (income_source IN ('Sales','Services','Salary','Interest','Refund','Other'));
ALTER TABLE expenses ADD CONSTRAINT entry_category_or_source
    CHECK ((category IS NULL) <> (income_source IS NULL));
