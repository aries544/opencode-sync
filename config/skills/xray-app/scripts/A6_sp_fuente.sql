/* xray-app A6 — Texto fuente de SPs y funciones (SOLO LECTURA)
   Sirve para cruzar SPs con código: qué SPs existen vs cuáles llama el código.
   Guardar como: census-input\<NombreBD>\A6_sp_fuente.csv
   (columna 'definicion' larga: en SSMS usar "Resultados a archivo" y
    Herramientas > Opciones > Resultados a texto/CSV: caracteres máx. 8192)
   ========================================================================== */
SELECT  s.name       AS esquema,
        o.name       AS objeto,
        o.type_desc  AS tipo,
        o.modify_date AS fecha_modificacion,
        m.definition AS definicion
FROM    sys.objects o
JOIN    sys.schemas s ON s.schema_id = o.schema_id
JOIN    sys.sql_modules m ON m.object_id = o.object_id
WHERE   o.type IN ('P','FN','IF','TF','TR')
  AND   o.is_ms_shipped = 0
ORDER BY s.name, o.type, o.name;
