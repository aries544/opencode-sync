/* xray-app INC2 — Delta de cardinalidades (SOLO LECTURA)
   Mismo origen que A3. El agente compara contra manifest.cardinalidades y
   solo actualiza tablas con variación > ±5%.
   Guardar como: census-input\<NombreBD>\incremental\INC2_delta_cardinalidades.csv
   ========================================================================== */
SELECT  s.name   AS esquema,
        t.name   AS tabla,
        SUM(p.rows) AS filas
FROM    sys.tables t
JOIN    sys.schemas s ON s.schema_id = t.schema_id
JOIN    sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0,1)
WHERE   t.is_ms_shipped = 0
GROUP BY s.name, t.name
ORDER BY filas DESC;
