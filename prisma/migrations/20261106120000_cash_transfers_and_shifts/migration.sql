-- Migration: 20261106120000_cash_transfers_and_shifts
-- Incremental, non-destructive migration for Cash Shifts (Turnos de Cajero) and Cash Transfers (Transferencias de Caja)
-- Preserves 100% of existing CashSession, Sale, and CashMovement historical records.

-- 1. Create Enum CashShiftStatus if not exists
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CashShiftStatus') THEN
    CREATE TYPE "CashShiftStatus" AS ENUM ('ACTIVE', 'TRANSFERRED', 'CLOSED');
  END IF;
END $$;

-- 2. Create Enum CashTransferModality if not exists
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CashTransferModality') THEN
    CREATE TYPE "CashTransferModality" AS ENUM ('NORMAL', 'EXCEPTIONAL');
  END IF;
END $$;

-- 3. Create Enum CashTransferStatus if not exists
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CashTransferStatus') THEN
    CREATE TYPE "CashTransferStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');
  END IF;
END $$;

-- 4. Add currentResponsibleUserId and activeShiftId to CashSession
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'CashSession' AND column_name = 'currentResponsibleUserId'
  ) THEN
    ALTER TABLE "CashSession" ADD COLUMN "currentResponsibleUserId" TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'CashSession' AND column_name = 'activeShiftId'
  ) THEN
    ALTER TABLE "CashSession" ADD COLUMN "activeShiftId" TEXT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "CashSession_currentResponsibleUserId_idx" ON "CashSession"("currentResponsibleUserId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashSession_currentResponsibleUserId_fkey') THEN
    ALTER TABLE "CashSession"
    ADD CONSTRAINT "CashSession_currentResponsibleUserId_fkey"
    FOREIGN KEY ("currentResponsibleUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Replace legacy open_user_store unique index with currentResponsibleUserId index so transferred sessions allow original user to open another register
DROP INDEX IF EXISTS "CashSession_open_user_store_key";
CREATE UNIQUE INDEX IF NOT EXISTS "CashSession_open_responsible_user_store_key"
  ON "CashSession"("storeId", "currentResponsibleUserId")
  WHERE ("status" = 'OPEN');

-- 5. Create CashShift table
CREATE TABLE IF NOT EXISTS "CashShift" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT 'default',
    "cashSessionId" TEXT NOT NULL,
    "cashRegisterId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "shiftNumber" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "receivedBalance" DECIMAL(12,2) NOT NULL,
    "deliveredBalance" DECIMAL(12,2),
    "expectedBalance" DECIMAL(12,2),
    "countedBalance" DECIMAL(12,2),
    "differenceAmount" DECIMAL(12,2),
    "status" "CashShiftStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashShift_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "CashShift_businessId_idx" ON "CashShift"("businessId");
CREATE INDEX IF NOT EXISTS "CashShift_cashSessionId_idx" ON "CashShift"("cashSessionId");
CREATE INDEX IF NOT EXISTS "CashShift_cashRegisterId_idx" ON "CashShift"("cashRegisterId");
CREATE INDEX IF NOT EXISTS "CashShift_storeId_idx" ON "CashShift"("storeId");
CREATE INDEX IF NOT EXISTS "CashShift_userId_idx" ON "CashShift"("userId");
CREATE INDEX IF NOT EXISTS "CashShift_status_idx" ON "CashShift"("status");
CREATE INDEX IF NOT EXISTS "CashShift_startedAt_idx" ON "CashShift"("startedAt");

-- RN03: Only ONE active shift per CashSession at any time
CREATE UNIQUE INDEX IF NOT EXISTS "CashShift_active_session_key"
  ON "CashShift"("cashSessionId")
  WHERE ("status" = 'ACTIVE');

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashShift_cashSessionId_fkey') THEN
    ALTER TABLE "CashShift"
    ADD CONSTRAINT "CashShift_cashSessionId_fkey"
    FOREIGN KEY ("cashSessionId") REFERENCES "CashSession"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashShift_cashRegisterId_fkey') THEN
    ALTER TABLE "CashShift"
    ADD CONSTRAINT "CashShift_cashRegisterId_fkey"
    FOREIGN KEY ("cashRegisterId") REFERENCES "CashRegister"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashShift_storeId_fkey') THEN
    ALTER TABLE "CashShift"
    ADD CONSTRAINT "CashShift_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "Location"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashShift_userId_fkey') THEN
    ALTER TABLE "CashShift"
    ADD CONSTRAINT "CashShift_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- 6. Create CashTransfer table
CREATE TABLE IF NOT EXISTS "CashTransfer" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL DEFAULT 'default',
    "transferNumber" TEXT NOT NULL,
    "cashSessionId" TEXT NOT NULL,
    "cashRegisterId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "fromShiftId" TEXT,
    "toShiftId" TEXT,
    "fromUserId" TEXT NOT NULL,
    "requestedByUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "authorizedByUserId" TEXT,
    "deliveryConfirmedByUserId" TEXT,
    "modality" "CashTransferModality" NOT NULL,
    "reason" TEXT NOT NULL,
    "observations" TEXT,
    "status" "CashTransferStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveryConfirmedAt" TIMESTAMP(3),
    "authorizedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "expectedCashAmount" DECIMAL(12,2),
    "countedCashAmount" DECIMAL(12,2),
    "differenceAmount" DECIMAL(12,2),
    "differenceNotes" TEXT,
    "arqueoPerformed" BOOLEAN NOT NULL DEFAULT false,
    "noArqueoJustification" TEXT,
    "pendingIncident" BOOLEAN NOT NULL DEFAULT false,
    "incidentResolved" BOOLEAN NOT NULL DEFAULT false,
    "incidentResolutionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashTransfer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CashTransfer_transferNumber_key" ON "CashTransfer"("transferNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "CashTransfer_toShiftId_key" ON "CashTransfer"("toShiftId");

-- RN18: At most ONE active (PENDING or APPROVED) transfer per CashSession simultaneously
CREATE UNIQUE INDEX IF NOT EXISTS "CashTransfer_active_session_key"
  ON "CashTransfer"("cashSessionId")
  WHERE ("status" IN ('PENDING', 'APPROVED'));

CREATE INDEX IF NOT EXISTS "CashTransfer_businessId_idx" ON "CashTransfer"("businessId");
CREATE INDEX IF NOT EXISTS "CashTransfer_cashSessionId_idx" ON "CashTransfer"("cashSessionId");
CREATE INDEX IF NOT EXISTS "CashTransfer_cashRegisterId_idx" ON "CashTransfer"("cashRegisterId");
CREATE INDEX IF NOT EXISTS "CashTransfer_storeId_idx" ON "CashTransfer"("storeId");
CREATE INDEX IF NOT EXISTS "CashTransfer_fromUserId_idx" ON "CashTransfer"("fromUserId");
CREATE INDEX IF NOT EXISTS "CashTransfer_toUserId_idx" ON "CashTransfer"("toUserId");
CREATE INDEX IF NOT EXISTS "CashTransfer_requestedByUserId_idx" ON "CashTransfer"("requestedByUserId");
CREATE INDEX IF NOT EXISTS "CashTransfer_authorizedByUserId_idx" ON "CashTransfer"("authorizedByUserId");
CREATE INDEX IF NOT EXISTS "CashTransfer_status_idx" ON "CashTransfer"("status");
CREATE INDEX IF NOT EXISTS "CashTransfer_modality_idx" ON "CashTransfer"("modality");
CREATE INDEX IF NOT EXISTS "CashTransfer_requestedAt_idx" ON "CashTransfer"("requestedAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_cashSessionId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_cashSessionId_fkey"
    FOREIGN KEY ("cashSessionId") REFERENCES "CashSession"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_cashRegisterId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_cashRegisterId_fkey"
    FOREIGN KEY ("cashRegisterId") REFERENCES "CashRegister"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_storeId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "Location"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_fromShiftId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_fromShiftId_fkey"
    FOREIGN KEY ("fromShiftId") REFERENCES "CashShift"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_toShiftId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_toShiftId_fkey"
    FOREIGN KEY ("toShiftId") REFERENCES "CashShift"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_fromUserId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_fromUserId_fkey"
    FOREIGN KEY ("fromUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_requestedByUserId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_requestedByUserId_fkey"
    FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_toUserId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_toUserId_fkey"
    FOREIGN KEY ("toUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_authorizedByUserId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_authorizedByUserId_fkey"
    FOREIGN KEY ("authorizedByUserId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashTransfer_deliveryConfirmedByUserId_fkey') THEN
    ALTER TABLE "CashTransfer"
    ADD CONSTRAINT "CashTransfer_deliveryConfirmedByUserId_fkey"
    FOREIGN KEY ("deliveryConfirmedByUserId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 7. Add cashShiftId and responsibleUserId to Sale, and cashShiftId to CashMovement
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Sale' AND column_name = 'cashShiftId'
  ) THEN
    ALTER TABLE "Sale" ADD COLUMN "cashShiftId" TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Sale' AND column_name = 'responsibleUserId'
  ) THEN
    ALTER TABLE "Sale" ADD COLUMN "responsibleUserId" TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'CashMovement' AND column_name = 'cashShiftId'
  ) THEN
    ALTER TABLE "CashMovement" ADD COLUMN "cashShiftId" TEXT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Sale_cashShiftId_idx" ON "Sale"("cashShiftId");
CREATE INDEX IF NOT EXISTS "Sale_responsibleUserId_idx" ON "Sale"("responsibleUserId");
CREATE INDEX IF NOT EXISTS "CashMovement_cashShiftId_idx" ON "CashMovement"("cashShiftId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Sale_cashShiftId_fkey') THEN
    ALTER TABLE "Sale"
    ADD CONSTRAINT "Sale_cashShiftId_fkey"
    FOREIGN KEY ("cashShiftId") REFERENCES "CashShift"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CashMovement_cashShiftId_fkey') THEN
    ALTER TABLE "CashMovement"
    ADD CONSTRAINT "CashMovement_cashShiftId_fkey"
    FOREIGN KEY ("cashShiftId") REFERENCES "CashShift"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 8. Non-destructive backfill for historical CashSession, Sale, and CashMovement records
UPDATE "CashSession"
SET "currentResponsibleUserId" = COALESCE("closedByUserId", "openedByUserId")
WHERE "currentResponsibleUserId" IS NULL;

-- Create initial CashShift #1 for any existing CashSession that does not have a shift yet
INSERT INTO "CashShift" (
  "id",
  "businessId",
  "cashSessionId",
  "cashRegisterId",
  "storeId",
  "userId",
  "shiftNumber",
  "startedAt",
  "endedAt",
  "receivedBalance",
  "deliveredBalance",
  "expectedBalance",
  "countedBalance",
  "differenceAmount",
  "status",
  "notes",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  s."businessId",
  s."id",
  s."cashRegisterId",
  s."storeId",
  s."openedByUserId",
  1,
  s."openedAt",
  s."closedAt",
  s."openingCashAmount",
  s."countedCashAmount",
  s."expectedCashAmount",
  s."countedCashAmount",
  s."differenceAmount",
  CASE WHEN s."status" = 'OPEN' THEN 'ACTIVE'::"CashShiftStatus" ELSE 'CLOSED'::"CashShiftStatus" END,
  s."notes",
  s."createdAt",
  s."updatedAt"
FROM "CashSession" s
WHERE NOT EXISTS (
  SELECT 1 FROM "CashShift" sh WHERE sh."cashSessionId" = s."id"
);

-- Link activeShiftId on CashSession
UPDATE "CashSession" s
SET "activeShiftId" = sh."id"
FROM "CashShift" sh
WHERE sh."cashSessionId" = s."id"
  AND sh."shiftNumber" = 1
  AND s."activeShiftId" IS NULL;

-- Backfill cashShiftId and responsibleUserId on historical Sale rows
UPDATE "Sale" sl
SET
  "cashShiftId" = sh."id",
  "responsibleUserId" = COALESCE(sl."responsibleUserId", sh."userId")
FROM "CashShift" sh
WHERE sl."cashSessionId" = sh."cashSessionId"
  AND sh."shiftNumber" = 1
  AND sl."cashShiftId" IS NULL;

-- Backfill cashShiftId on historical CashMovement rows
UPDATE "CashMovement" cm
SET "cashShiftId" = sh."id"
FROM "CashShift" sh
WHERE cm."cashSessionId" = sh."cashSessionId"
  AND sh."shiftNumber" = 1
  AND cm."cashShiftId" IS NULL;

