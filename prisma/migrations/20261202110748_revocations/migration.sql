-- CreateTable
CREATE TABLE "Revocation" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "shop" TEXT NOT NULL,
    "customerId" TEXT,
    "crm" TEXT,
    "emailSha256" TEXT,
    "phoneSha256" TEXT,
    "browserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastRequestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "Revocation_shop_createdAt_id_idx" ON "Revocation"("shop", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Revocation_shop_customerId_browserId_idx" ON "Revocation"("shop", "customerId", "browserId");
