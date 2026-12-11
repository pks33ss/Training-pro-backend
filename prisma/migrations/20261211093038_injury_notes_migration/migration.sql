-- Migración segura: convertir notes de string a array sin perder datos

-- 1. Añadir columna temporal notesArray
ALTER TABLE "Injury" ADD COLUMN "notesArray" TEXT[];

-- 2. Copiar datos existentes: si notes no es NULL ni vacío, convertirlo a array de un elemento
UPDATE "Injury" 
SET "notesArray" = ARRAY["notes"] 
WHERE "notes" IS NOT NULL AND "notes" != '';

-- 3. Eliminar columna notes antigua
ALTER TABLE "Injury" DROP COLUMN "notes";

-- 4. Renombrar notesArray a notes
ALTER TABLE "Injury" RENAME COLUMN "notesArray" TO "notes";