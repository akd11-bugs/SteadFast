-- CreateTable
CREATE TABLE "Dashboard" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "widgets" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dashboard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Dashboard_orgId_key" ON "Dashboard"("orgId");
