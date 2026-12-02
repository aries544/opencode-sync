/* xray-app A2 — Esquema: columnas, PKs, FKs, índices (SOLO LECTURA)
   Guardar CADA resultset como:
     census-input\<NombreBD>\A2_columnas.csv
     census-input\<NombreBD>\A2_pks.csv
     census-input\<NombreBD>\A2_fks.csv
     census-input\<NombreBD>\A2_indices.csv
   ========================================================================== */

-- 1. Columnas
SELECT  s.name            AS esquema,
        t.name            AS tabla,
        c.column_id       AS orden,
        c.name            AS columna,
        ty.name           AS tipo,
        c.max_length      AS longitud,
        c.precision       AS precision_,
        c.scale           AS escala,
        c.is_nullable     AS nulable,
        c.is_identity     AS identidad,
        OBJECT_DEFINITION(c.default_object_id) AS defecto
FROM    sys.tables t
JOIN    sys.schemas s ON s.schema_id = t.schema_id
JOIN    sys.columns c ON c.object_id = t.object_id
JOIN    sys.types   ty ON ty.user_type_id = c.user_type_id
WHERE   t.is_ms_shipped = 0
ORDER BY s.name, t.name, c.column_id;

-- 2. Primary keys y unique constraints
SELECT  s.name    AS esquema,
        t.name    AS tabla,
        kc.name   AS constraint_nombre,
        kc.type_desc AS tipo,
        c.name    AS columna,
        ic.key_ordinal AS orden
FROM    sys.key_constraints kc
JOIN    sys.tables t   ON t.object_id = kc.parent_object_id
JOIN    sys.schemas s  ON s.schema_id = t.schema_id
JOIN    sys.index_columns ic ON ic.object_id = t.object_id AND ic.index_id = kc.unique_index_id
JOIN    sys.columns c  ON c.object_id = t.object_id AND c.column_id = ic.column_id
WHERE   kc.type IN ('PK','UQ')
ORDER BY s.name, t.name, kc.name, ic.key_ordinal;

-- 3. Foreign keys
SELECT  sch1.name  AS esquema_tabla,
        t1.name    AS tabla,
        c1.name    AS columna,
        sch2.name  AS esquema_ref,
        t2.name    AS tabla_ref,
        c2.name    AS columna_ref,
        fk.name    AS fk_nombre,
        fk.delete_referential_action_desc AS on_delete,
        fk.update_referential_action_desc AS on_update
FROM    sys.foreign_key_columns fkc
JOIN    sys.foreign_keys fk ON fk.object_id = fkc.constraint_object_id
JOIN    sys.tables t1  ON t1.object_id = fkc.parent_object_id
JOIN    sys.schemas sch1 ON sch1.schema_id = t1.schema_id
JOIN    sys.columns c1 ON c1.object_id = t1.object_id AND c1.column_id = fkc.parent_column_id
JOIN    sys.tables t2  ON t2.object_id = fkc.referenced_object_id
JOIN    sys.schemas sch2 ON sch2.schema_id = t2.schema_id
JOIN    sys.columns c2 ON c2.object_id = t2.object_id AND c2.column_id = fkc.referenced_column_id
ORDER BY sch1.name, t1.name, fk.name;

-- 4. Índices
SELECT  s.name   AS esquema,
        t.name   AS tabla,
        i.name   AS indice,
        i.type_desc AS tipo,
        i.is_unique   AS unico,
        i.is_primary_key AS es_pk,
        STUFF((SELECT ', ' + c.name
               FROM sys.index_columns ic
               JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
               WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id
               ORDER BY ic.key_ordinal
               FOR XML PATH('')), 1, 2, '') AS columnas
FROM    sys.indexes i
JOIN    sys.tables t  ON t.object_id = i.object_id
JOIN    sys.schemas s ON s.schema_id = t.schema_id
WHERE   t.is_ms_shipped = 0 AND i.type > 0
ORDER BY s.name, t.name, i.index_id;
