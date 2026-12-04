-- Per-object ticket numbers (TASK-12). Additive; existing records are numbered
-- in creation order and each object's counter starts after its highest number.
ALTER TABLE "ObjectType" ADD COLUMN "recordCounter" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ObjectRecord" ADD COLUMN "number" INTEGER;

UPDATE "ObjectRecord" r SET "number" = s.n
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "objectTypeId" ORDER BY "createdAt", "id") AS n FROM "ObjectRecord") s
WHERE r."id" = s."id";

UPDATE "ObjectType" t SET "recordCounter" = COALESCE((SELECT MAX("number") FROM "ObjectRecord" r WHERE r."objectTypeId" = t."id"), 0);

CREATE UNIQUE INDEX "ObjectRecord_objectTypeId_number_key" ON "ObjectRecord"("objectTypeId", "number");
