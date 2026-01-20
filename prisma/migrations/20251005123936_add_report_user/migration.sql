-- CreateTable
CREATE TABLE "ReportUser" (
    "id" SERIAL NOT NULL,
    "reporterId" INTEGER NOT NULL,
    "reportedId" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportUser_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReportUser_reporterId_idx" ON "ReportUser"("reporterId");

-- CreateIndex
CREATE INDEX "ReportUser_reportedId_idx" ON "ReportUser"("reportedId");

-- CreateIndex
CREATE INDEX "ReportUser_status_idx" ON "ReportUser"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ReportUser_reporterId_reportedId_key" ON "ReportUser"("reporterId", "reportedId");

-- AddForeignKey
ALTER TABLE "ReportUser" ADD CONSTRAINT "ReportUser_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportUser" ADD CONSTRAINT "ReportUser_reportedId_fkey" FOREIGN KEY ("reportedId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
