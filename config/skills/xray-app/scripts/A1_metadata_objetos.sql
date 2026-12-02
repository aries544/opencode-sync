/* xray-app A1 — Metadatos de objetos (SOLO LECTURA)
   Ejecutar en SSMS contra la BD objetivo.
   Guardar resultado como: census-input\<NombreBD>\A1_objetos.csv
   ========================================================================== */
SELECT  o.type              AS tipo,              -- U=tabla, V=vista, P=SP, FN/IF/TF=función, TR=trigger
        o.type_desc         AS tipo_desc,
        s.name              AS esquema,
        o.name              AS objeto,
        o.create_date       AS fecha_creacion,
        o.modify_date       AS fecha_modificacion
FROM    sys.objects o
JOIN    sys.schemas s ON s.schema_id = o.schema_id
WHERE   o.is_ms_shipped = 0
  AND   o.type IN ('U','V','P','FN','IF','TF','TR')
ORDER BY s.name, o.type, o.name;
