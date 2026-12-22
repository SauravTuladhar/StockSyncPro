-- CreateEnum
CREATE TYPE "OrderPaymentMethod" AS ENUM ('COD', 'ESEWA', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "esewaRefId" TEXT,
ADD COLUMN     "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "transactionUuid" TEXT NOT NULL,
DROP COLUMN "paymentMethod",
ADD COLUMN     "paymentMethod" "OrderPaymentMethod" NOT NULL DEFAULT 'COD';

-- CreateIndex
CREATE UNIQUE INDEX "Order_transactionUuid_key" ON "Order"("transactionUuid");

