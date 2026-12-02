-- Solo puede existir una petición pendiente por solicitud.
CREATE UNIQUE INDEX IF NOT EXISTS "solicitudes_reapertura_pendiente_solicitud_id_key"
  ON "solicitudes_reapertura"("solicitud_id")
  WHERE "estado" = 'pendiente';
