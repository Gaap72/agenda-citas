-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('ADMIN', 'EMPLEADO');

-- CreateEnum
CREATE TYPE "EstadoCita" AS ENUM ('CONFIRMADA', 'ATENDIDA', 'NO_ASISTIO', 'CANCELADA');

-- CreateEnum
CREATE TYPE "OrigenCita" AS ENUM ('WEB', 'PANEL');

-- CreateTable
CREATE TABLE "Negocio" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "nombre" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "zonaHoraria" TEXT NOT NULL DEFAULT 'America/Merida',
    "intervaloMin" INTEGER NOT NULL DEFAULT 15,
    "antelacionMinimaMin" INTEGER NOT NULL DEFAULT 60,
    "diasMaximos" INTEGER NOT NULL DEFAULT 30,
    "horasCancelacion" INTEGER NOT NULL DEFAULT 3,

    CONSTRAINT "Negocio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Usuario" (
    "id" UUID NOT NULL,
    "correo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "claveHash" TEXT NOT NULL,
    "rol" "Rol" NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "profesionalId" UUID,
    "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sesion" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "usuarioId" UUID NOT NULL,
    "creadaEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiraEn" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Sesion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Profesional" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#8a3b6b',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Profesional_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Servicio" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "duracionMin" INTEGER NOT NULL,
    "precioCentavos" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Servicio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfesionalServicio" (
    "profesionalId" UUID NOT NULL,
    "servicioId" UUID NOT NULL,

    CONSTRAINT "ProfesionalServicio_pkey" PRIMARY KEY ("profesionalId","servicioId")
);

-- CreateTable
CREATE TABLE "Horario" (
    "id" UUID NOT NULL,
    "profesionalId" UUID NOT NULL,
    "diaSemana" INTEGER NOT NULL,
    "inicioMin" INTEGER NOT NULL,
    "finMin" INTEGER NOT NULL,

    CONSTRAINT "Horario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bloqueo" (
    "id" UUID NOT NULL,
    "profesionalId" UUID,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fin" TIMESTAMPTZ(3) NOT NULL,
    "motivo" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Bloqueo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cliente" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "correo" TEXT,
    "notas" TEXT NOT NULL DEFAULT '',
    "busqueda" TEXT NOT NULL DEFAULT '',
    "creadoEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cita" (
    "id" UUID NOT NULL,
    "folio" SERIAL NOT NULL,
    "clienteId" UUID NOT NULL,
    "nombreReserva" TEXT NOT NULL,
    "profesionalId" UUID NOT NULL,
    "servicioId" UUID NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fin" TIMESTAMPTZ(3) NOT NULL,
    "precioCentavos" INTEGER NOT NULL,
    "estado" "EstadoCita" NOT NULL DEFAULT 'CONFIRMADA',
    "origen" "OrigenCita" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "notas" TEXT NOT NULL DEFAULT '',
    "notasInternas" TEXT NOT NULL DEFAULT '',
    "creadaEn" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceladaEn" TIMESTAMPTZ(3),

    CONSTRAINT "Cita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Auditoria" (
    "id" UUID NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuarioId" UUID,
    "accion" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,
    "asunto" TEXT NOT NULL,

    CONSTRAINT "Auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_correo_key" ON "Usuario"("correo");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_profesionalId_key" ON "Usuario"("profesionalId");

-- CreateIndex
CREATE UNIQUE INDEX "Sesion_tokenHash_key" ON "Sesion"("tokenHash");

-- CreateIndex
CREATE INDEX "Sesion_usuarioId_idx" ON "Sesion"("usuarioId");

-- CreateIndex
CREATE INDEX "ProfesionalServicio_servicioId_idx" ON "ProfesionalServicio"("servicioId");

-- CreateIndex
CREATE INDEX "Horario_profesionalId_diaSemana_idx" ON "Horario"("profesionalId", "diaSemana");

-- CreateIndex
CREATE INDEX "Bloqueo_inicio_fin_idx" ON "Bloqueo"("inicio", "fin");

-- CreateIndex
CREATE UNIQUE INDEX "Cliente_telefono_key" ON "Cliente"("telefono");

-- CreateIndex
CREATE UNIQUE INDEX "Cita_folio_key" ON "Cita"("folio");

-- CreateIndex
CREATE UNIQUE INDEX "Cita_tokenHash_key" ON "Cita"("tokenHash");

-- CreateIndex
CREATE INDEX "Cita_inicio_idx" ON "Cita"("inicio");

-- CreateIndex
CREATE INDEX "Cita_profesionalId_inicio_idx" ON "Cita"("profesionalId", "inicio");

-- CreateIndex
CREATE INDEX "Cita_clienteId_idx" ON "Cita"("clienteId");

-- CreateIndex
CREATE INDEX "Auditoria_fecha_idx" ON "Auditoria"("fecha");

-- AddForeignKey
ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_profesionalId_fkey" FOREIGN KEY ("profesionalId") REFERENCES "Profesional"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sesion" ADD CONSTRAINT "Sesion_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfesionalServicio" ADD CONSTRAINT "ProfesionalServicio_profesionalId_fkey" FOREIGN KEY ("profesionalId") REFERENCES "Profesional"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfesionalServicio" ADD CONSTRAINT "ProfesionalServicio_servicioId_fkey" FOREIGN KEY ("servicioId") REFERENCES "Servicio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Horario" ADD CONSTRAINT "Horario_profesionalId_fkey" FOREIGN KEY ("profesionalId") REFERENCES "Profesional"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bloqueo" ADD CONSTRAINT "Bloqueo_profesionalId_fkey" FOREIGN KEY ("profesionalId") REFERENCES "Profesional"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_profesionalId_fkey" FOREIGN KEY ("profesionalId") REFERENCES "Profesional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_servicioId_fkey" FOREIGN KEY ("servicioId") REFERENCES "Servicio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Auditoria" ADD CONSTRAINT "Auditoria_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Reglas que Prisma no puede expresar y que la base garantiza aunque falle el código.
-- ---------------------------------------------------------------------------

-- Permite combinar igualdad (uuid) y solapamiento de rangos en un mismo índice GiST.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Dos citas activas del mismo profesional nunca se pisan, ni con reservas simultáneas.
-- El rango es [inicio, fin): una cita puede empezar justo cuando termina la anterior.
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_sin_solapes"
  EXCLUDE USING gist ("profesionalId" WITH =, tstzrange("inicio", "fin", '[)') WITH &&)
  WHERE ("estado" <> 'CANCELADA');

ALTER TABLE "Cita" ADD CONSTRAINT "Cita_fin_despues" CHECK ("fin" > "inicio");
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_precio_valido" CHECK ("precioCentavos" >= 0);
ALTER TABLE "Bloqueo" ADD CONSTRAINT "Bloqueo_fin_despues" CHECK ("fin" > "inicio");
ALTER TABLE "Servicio" ADD CONSTRAINT "Servicio_duracion_valida" CHECK ("duracionMin" BETWEEN 5 AND 600);
ALTER TABLE "Servicio" ADD CONSTRAINT "Servicio_precio_valido" CHECK ("precioCentavos" >= 0);
ALTER TABLE "Horario" ADD CONSTRAINT "Horario_valido"
  CHECK ("diaSemana" BETWEEN 1 AND 7 AND "inicioMin" >= 0 AND "finMin" <= 1440 AND "finMin" > "inicioMin");
ALTER TABLE "Negocio" ADD CONSTRAINT "Negocio_fila_unica" CHECK ("id" = 1);
