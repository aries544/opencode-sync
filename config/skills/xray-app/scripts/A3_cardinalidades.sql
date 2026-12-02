/* xray-app A3 — Cardinalidades: filas por tabla (SOLO LECTURA)
   Usa sys.partitions (rápido, aproximado para heaps/clustered; suficiente para censo).
   Guardar como: census-input\<NombreBD>\A3_cardinalidades.csv
   ADVERTENCIA: en BDs muy grandes alternativa lenta = COUNT(*) tabla a tabla; NO necesaria. */
SELECT  s.name   AS esquema,
        t.name   AS tabla,
        SUM(p.rows) AS filas
FROM    sys.tables t
JOIN    sys.schemas s ON s.schema_id = t.schema_id
JOIN    sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0,1)
WHERE   t.is_ms_shipped = 0
GROUP BY s.name, t.name
ORDER BY filas DESC;
