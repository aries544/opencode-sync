/* xray-app A4 — Integridad referencial (SOLO LECTURA)
   PARTE 1: detecta FKs SIN índice en la columna hija (todos los casos).
   PARTE 2 (opcional, confirmar antes): huérfanos en una FK puntual; es un JOIN
   sobre tablas potencialmente grandes. Ejecutar SOLO sobre las FKs prioritarias
   (top por tamaño tras A3). Sustituir nombres entre <...>.
   Guardar como: census-input\<NombreBD>\A4_fk_sin_indice.csv
                 census-input\<NombreBD>\A4_huerfanos_<fk>.csv  (por cada FK elegida)
   ========================================================================== */

-- PARTE 1: FKs sin índice que cubra la(s) columna(s) hija
SELECT  sch.name  AS esquema,
        tp.name   AS tabla,
        fk.name   AS fk_nombre,
        STUFF((SELECT ', ' + c.name
               FROM sys.foreign_key_columns x
               JOIN sys.columns c ON c.object_id = x.parent_object_id AND c.column_id = x.parent_column_id
               WHERE x.constraint_object_id = fk.object_id
               ORDER BY x.constraint_column_id
               FOR XML PATH('')), 1, 2, '') AS columnas_hijas
FROM    sys.foreign_keys fk
JOIN    sys.tables tp   ON tp.object_id = fk.parent_object_id
JOIN    sys.schemas sch ON sch.schema_id = tp.schema_id
WHERE   NOT EXISTS (
        SELECT 1
        FROM sys.index_columns ic
        JOIN sys.index_columns match_col
          ON match_col.object_id = ic.object_id
         AND match_col.index_id  = ic.index_id
        JOIN sys.foreign_key_columns fkc
          ON  fkc.parent_object_id = match_col.object_id
          AND fkc.parent_column_id = match_col.column_id
          AND fkc.constraint_object_id = fk.object_id
        WHERE ic.object_id = fk.parent_object_id
        GROUP BY ic.object_id, ic.index_id
        HAVING COUNT(DISTINCT fkc.constraint_column_id) =
               (SELECT COUNT(*) FROM sys.foreign_key_columns WHERE constraint_object_id = fk.object_id)
)
ORDER BY sch.name, tp.name;

-- PARTE 2 (plantilla por FK puntual — duplicar y adaptar):
-- SELECT COUNT(*) AS huerfanos
-- FROM   <esquema>.<tabla_hija> h
-- WHERE  NOT EXISTS (SELECT 1 FROM <esquema_ref>.<tabla_ref> r
--                    WHERE r.<columna_ref> = h.<columna_hija>);
