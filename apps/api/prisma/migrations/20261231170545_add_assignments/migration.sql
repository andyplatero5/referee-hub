-- CreateEnum
CREATE TYPE "AssignmentRole" AS ENUM ('CENTER', 'ASSISTANT_1', 'ASSISTANT_2', 'FOURTH');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTION_REQUESTED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RejectionReason" AS ENUM ('ILLNESS', 'INJURY', 'PERSONAL', 'WORK', 'TRAVEL', 'OTHER');

-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "match_id" UUID NOT NULL,
    "referee_id" UUID NOT NULL,
    "role" "AssignmentRole" NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_reason_code" "RejectionReason",
    "rejection_comment" TEXT,
    "previous_status" "AssignmentStatus",
    "decision_comment" TEXT,
    "assigned_by" UUID NOT NULL,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignments_referee_id_status_idx" ON "assignments"("referee_id", "status");

-- CreateIndex
CREATE INDEX "assignments_match_id_idx" ON "assignments"("match_id");

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_referee_id_fkey" FOREIGN KEY ("referee_id") REFERENCES "referees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Un solo árbitro por rol y un árbitro no ocupa dos roles del mismo partido. Solo cuentan las
-- designaciones activas: un rol rechazado o retirado queda libre y se puede reasignar.
CREATE UNIQUE INDEX "assignments_match_id_role_active_key"
  ON "assignments"("match_id", "role")
  WHERE "status" IN ('PENDING', 'ACCEPTED', 'REJECTION_REQUESTED');

CREATE UNIQUE INDEX "assignments_match_id_referee_id_active_key"
  ON "assignments"("match_id", "referee_id")
  WHERE "status" IN ('PENDING', 'ACCEPTED', 'REJECTION_REQUESTED');

-- Un rechazo (inmediato o pendiente de aprobación) siempre lleva motivo y un comentario de
-- al menos 10 caracteres (R8).
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_rejection_check" CHECK (
  "status" NOT IN ('REJECTED', 'REJECTION_REQUESTED')
  OR (
    "rejection_reason_code" IS NOT NULL
    AND "rejection_comment" IS NOT NULL
    AND length(trim("rejection_comment")) >= 10
  )
);

-- Un rechazo pendiente recuerda a qué estado vuelve si el administrador lo deniega.
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_previous_status_check" CHECK (
  ("previous_status" IS NULL OR "previous_status" IN ('PENDING', 'ACCEPTED'))
  AND ("status" <> 'REJECTION_REQUESTED' OR "previous_status" IS NOT NULL)
);
