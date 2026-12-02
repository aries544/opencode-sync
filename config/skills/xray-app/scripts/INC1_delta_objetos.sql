/* xray-app INC1 — Delta de objetos desde último censo (SOLO LECTURA)
   Sustituir @fecha_censo por el valor de bases_datos.<BD>.fecha del manifest.json
   (formato 'YYYY-MM-DDTHH:MM:SS'). Guardar como:
   census-input\<NombreBD>\incremental\INC1_delta_objetos.csv
   ========================================================================== */
DECLARE @fecha_censo datetime2 = '2026-01-01T00:00:00';  -- <-- SUSTITUIR

SELECT  o.type_desc  AS tipo_desc,
        s.name       AS esquema,
        o.name       AS objeto,
        o.create_date AS fecha_creacion,
        o.modify_date AS fecha_modificacion
FROM    sys.objects o
JOIN    sys.schemas s ON s.schema_id = o.schema_id
WHERE   o.is_ms_shipped = 0
  AND   o.type IN ('U','V','P','FN','IF','TF','TR')
  AND   (o.modify_date > @fecha_censo OR o.create_date > @fecha_censo)
ORDER BY o.modify_date DESC;

-- NOTA: los objetos BORRADOS no aparecen en sys.objects. El agente detecta
-- borrados cruzando este delta con el inventario anterior guardado en el manifest.
