-- CreateTable: mensajes_ayuda
CREATE TABLE IF NOT EXISTS "mensajes_ayuda" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "emisor_id" INTEGER NOT NULL,
    "contenido" TEXT NOT NULL,
    "es_respuesta_rapida" BOOLEAN NOT NULL DEFAULT false,
    "leido" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mensajes_ayuda_pkey" PRIMARY KEY ("id")
);

-- CreateTable: reservas_servicio
CREATE TABLE IF NOT EXISTS "reservas_servicio" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "cliente_id" INTEGER NOT NULL,
    "sede_id" INTEGER NOT NULL,
    "categoria_id" INTEGER NOT NULL,
    "tecnico_id" INTEGER,
    "creado_por_id" INTEGER NOT NULL,
    "fecha_programada" TIMESTAMP(3) NOT NULL,
    "franja_horaria" TEXT NOT NULL,
    "equipo_afectado" TEXT,
    "observaciones" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "motivo_estado" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reservas_servicio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "mensajes_ayuda_usuario_id_creado_en_idx" ON "mensajes_ayuda"("usuario_id", "creado_en");
CREATE INDEX IF NOT EXISTS "mensajes_ayuda_usuario_id_leido_idx" ON "mensajes_ayuda"("usuario_id", "leido");

CREATE UNIQUE INDEX IF NOT EXISTS "reservas_servicio_codigo_key" ON "reservas_servicio"("codigo");
CREATE INDEX IF NOT EXISTS "reservas_servicio_cliente_id_fecha_programada_idx" ON "reservas_servicio"("cliente_id", "fecha_programada");
CREATE INDEX IF NOT EXISTS "reservas_servicio_tecnico_id_estado_idx" ON "reservas_servicio"("tecnico_id", "estado");
CREATE INDEX IF NOT EXISTS "reservas_servicio_estado_fecha_programada_idx" ON "reservas_servicio"("estado", "fecha_programada");

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mensajes_ayuda_usuario_id_fkey') THEN
    ALTER TABLE "mensajes_ayuda" ADD CONSTRAINT "mensajes_ayuda_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mensajes_ayuda_emisor_id_fkey') THEN
    ALTER TABLE "mensajes_ayuda" ADD CONSTRAINT "mensajes_ayuda_emisor_id_fkey"
      FOREIGN KEY ("emisor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservas_servicio_cliente_id_fkey') THEN
    ALTER TABLE "reservas_servicio" ADD CONSTRAINT "reservas_servicio_cliente_id_fkey"
      FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservas_servicio_sede_id_fkey') THEN
    ALTER TABLE "reservas_servicio" ADD CONSTRAINT "reservas_servicio_sede_id_fkey"
      FOREIGN KEY ("sede_id") REFERENCES "sedes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservas_servicio_categoria_id_fkey') THEN
    ALTER TABLE "reservas_servicio" ADD CONSTRAINT "reservas_servicio_categoria_id_fkey"
      FOREIGN KEY ("categoria_id") REFERENCES "categorias_servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservas_servicio_tecnico_id_fkey') THEN
    ALTER TABLE "reservas_servicio" ADD CONSTRAINT "reservas_servicio_tecnico_id_fkey"
      FOREIGN KEY ("tecnico_id") REFERENCES "tecnicos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservas_servicio_creado_por_id_fkey') THEN
    ALTER TABLE "reservas_servicio" ADD CONSTRAINT "reservas_servicio_creado_por_id_fkey"
      FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
