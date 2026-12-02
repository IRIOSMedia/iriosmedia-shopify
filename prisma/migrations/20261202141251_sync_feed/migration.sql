-- CreateTable
CREATE TABLE "CustomerConsent" (
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "consent" BOOLEAN NOT NULL,
    "answeredAt" DATETIME NOT NULL,
    "changedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("shop", "customerId")
);

-- CreateTable
CREATE TABLE "ShopFeed" (
    "shop" TEXT NOT NULL PRIMARY KEY,
    "keyHash" TEXT,
    "keyCreatedAt" DATETIME,
    "webhookSecret" TEXT NOT NULL,
    "storefrontToken" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "CustomerConsent_shop_consent_changedAt_customerId_idx" ON "CustomerConsent"("shop", "consent", "changedAt", "customerId");
