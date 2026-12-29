-- The names BGG files as a category and as a mechanic, under the category's id. A name goes by its
-- lowest id (`mergedTags`), so with these stored from the start, a copied link's id never changes.
INSERT INTO "bgg_tags" ("id", "name") VALUES
	(1026, 'Negotiation'),
	(1037, 'Real-time'),
	(1039, 'Deduction'),
	(1045, 'Memory')
ON CONFLICT ("id") DO NOTHING;
