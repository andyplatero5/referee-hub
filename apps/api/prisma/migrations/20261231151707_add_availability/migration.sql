-- CreateTable
CREATE TABLE "availability" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "referee_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "is_available" BOOLEAN NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "availability_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "availability_referee_id_date_key" ON "availability"("referee_id", "date");

-- AddForeignKey
ALTER TABLE "availability" ADD CONSTRAINT "availability_referee_id_fkey" FOREIGN KEY ("referee_id") REFERENCES "referees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Una nota, si existe, no puede ser vacía ni pasar de 200 caracteres. Que la fecha esté entre
-- hoy y hoy + 90 días lo valida el servicio, no la BD (el seed y el historial guardan días pasados).
ALTER TABLE "availability" ADD CONSTRAINT "availability_note_check"
    CHECK ("note" IS NULL OR (length(trim("note")) > 0 AND length("note") <= 200));
