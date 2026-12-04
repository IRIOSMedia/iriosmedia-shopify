-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" TIMESTAMP(3),
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Revocation" (
    "id" SERIAL NOT NULL,
    "shop" TEXT NOT NULL,
    "customerId" TEXT,
    "crm" TEXT,
    "emailSha256" TEXT,
    "phoneSha256" TEXT,
    "browserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastRequestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Revocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerConsent" (
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "consent" BOOLEAN NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerConsent_pkey" PRIMARY KEY ("shop","customerId")
);

-- CreateTable
CREATE TABLE "ShopFeed" (
    "shop" TEXT NOT NULL,
    "keyHash" TEXT,
    "keyCreatedAt" TIMESTAMP(3),
    "webhookSecret" TEXT NOT NULL,
    "storefrontToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopFeed_pkey" PRIMARY KEY ("shop")
);

-- CreateIndex
CREATE INDEX "Revocation_shop_createdAt_id_idx" ON "Revocation"("shop", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Revocation_shop_customerId_browserId_idx" ON "Revocation"("shop", "customerId", "browserId");

-- CreateIndex
CREATE INDEX "CustomerConsent_shop_consent_changedAt_customerId_idx" ON "CustomerConsent"("shop", "consent", "changedAt", "customerId");

