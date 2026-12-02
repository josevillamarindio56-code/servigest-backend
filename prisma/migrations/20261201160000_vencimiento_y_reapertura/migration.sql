-- Migración: Gestión de solicitudes vencidas (continuidad autorizada) y peticiones formales de reapertura
ALTER TABLE "solicitudes"
  ADD COLUMN IF NOT EXISTS "continuidad_autorizada_en" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "continuidad_autorizada_por_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "continuidad_justificacion" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'solicitudes_continuidad_autorizada_por_id_fkey'
  ) THEN
    ALTER TABLE "solicitudes"
      ADD CONSTRAINT "solicitudes_continuidad_autorizada_por_id_fkey"
      FOREIGN KEY ("continuidad_autorizada_por_id") REFERENCES "usuarios"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "solicitudes_reapertura" (
  "id" SERIAL NOT NULL,
  "solicitud_id" INTEGER NOT NULL,
  "solicitada_por_id" INTEGER NOT NULL,
  "motivo" TEXT NOT NULL,
  "descripcion" TEXT NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'pendiente',
  "evaluada_por_id" INTEGER,
  "justificacion_evaluacion" TEXT,
  "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "evaluada_en" TIMESTAMP(3),

  CONSTRAINT "solicitudes_reapertura_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "solicitudes_reapertura_solicitud_id_estado_idx"
  ON "solicitudes_reapertura"("solicitud_id", "estado");

CREATE INDEX IF NOT EXISTS "solicitudes_reapertura_estado_creada_en_idx"
  ON "solicitudes_reapertura"("estado", "creada_en");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'solicitudes_reapertura_solicitud_id_fkey'
  ) THEN
    ALTER TABLE "solicitudes_reapertura"
      ADD CONSTRAINT "solicitudes_reapertura_solicitud_id_fkey"
      FOREIGN KEY ("solicitud_id") REFERENCES "solicitudes"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'solicitudes_reapertura_solicitada_por_id_fkey'
  ) THEN
    ALTER TABLE "solicitudes_reapertura"
      ADD CONSTRAINT "solicitudes_reapertura_solicitada_por_id_fkey"
      FOREIGN KEY ("solicitada_por_id") REFERENCES "usuarios"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'solicitudes_reapertura_evaluada_por_id_fkey'
  ) THEN
    ALTER TABLE "solicitudes_reapertura"
      ADD CONSTRAINT "solicitudes_reapertura_evaluada_por_id_fkey"
      FOREIGN KEY ("evaluada_por_id") REFERENCES "usuarios"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
