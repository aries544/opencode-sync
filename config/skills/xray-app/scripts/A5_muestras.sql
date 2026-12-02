/* xray-app A5 — Muestras de datos (SOLO LECTURA)
   PREVIO: el agente propone la lista de tablas centrales tras analizar A3;
   el usuario confirma la lista y descomenta/adapta los bloques.
   Guardar cada muestra como: census-input\<NombreBD>\A5_muestra_<tabla>.csv

   Seguridad: la anonimización la aplica el agente al documentar, pero si la
   BD contiene columnas claramente sensibles (password, hash, token), NO
   incluirlas en el SELECT — listar columnas explícitas en vez de SELECT *.
   ========================================================================== */

-- Plantilla por tabla (repetir por cada tabla confirmada):
-- SELECT TOP 10 <col1>, <col2>, ...   -- SIN columnas password/hash/token
-- FROM   <esquema>.<tabla> WITH (NOLOCK)
-- ORDER BY 1;

/* Ejemplo:
SELECT TOP 10 Id, FechaCreacion, Estado, Email, Telefono
FROM   dbo.Clientes WITH (NOLOCK);
-- (Email y Telefono se anonimizan en la documentación; Id/Fecha/Estado quedan legibles)
*/
