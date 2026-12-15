-- Lines are shown in the order they were added.
ALTER TABLE bill_line ADD COLUMN seq bigint GENERATED ALWAYS AS IDENTITY;
