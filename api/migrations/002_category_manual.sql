-- Remember whether the user picked the category by hand. Auto rows get re-categorized when their
-- description changes; manual rows keep the user's choice. Existing rows default to auto (0).
ALTER TABLE transactions
  ADD category_manual BIT NOT NULL CONSTRAINT DF_transactions_category_manual DEFAULT 0;
