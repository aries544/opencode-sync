---
name: xray-app
description: Genera y mantiene un "censo" completo de una aplicación legacy (.NET WebForms + EF + SQL Server), consolidando 3 capas — código (codebase-memory-mcp), objetos de base de datos y datos — en documentación markdown navegable en español, con anonimización automática de datos sensibles, control de frescura vía manifest y actualización incremental. Se dispara al iniciar el protocolo de trabajo en un proyecto (chequeo de existencia/frescura del censo) o manualmente con "xray-app" / "generar censo" / "actualizar censo".
---

# xray-app

Genera conocimiento completo de una aplicación: código, objetos BD y datos, consolidados en `docs/xray-app/` del proyecto. Todo en español. Una app a la vez.

## Principios

1. **Desacoplado de BD:** el agente NUNCA ejecuta SQL contra el servidor. Los scripts `.sql` de `scripts/` los ejecuta el usuario en SSMS y guarda resultados (CSV o JSON) en `<proyecto>\census-input\<NombreBD>\`. El agente solo procesa archivos. (Refuerza §5.3.)
2. **Solo lectura:** todos los scripts son SELECT de metadatos/datos. No entran al journal §9 (opencode-db-journal) por ser read-only; si el usuario decide registrarlos, operación = `select`.
3. **Incremental por defecto:** full solo en primer censo, si el usuario lo pide, o si cambia la estructura de secciones.
4. **Anonimización automática:** en toda muestra de datos, enmascarar columnas sensibles por nombre/patrón: email, teléfono, DNI/NIF/PASAPORTE, nombre/apellido, tarjeta/IBAN, password/hash/token. Regla: conservar formato, destruir contenido (p.ej. `j***@mail.com`, `***-**-1234`).
5. **Idioma:** toda la salida documental en español. Nombres técnicos (tablas, columnas, SPs) sin traducir.

## Enganche con protocolo de inicio (modo trabajar)

Tras leer `open_task_status.md` (paso 1 del protocolo §1) y ANTES de retomar la tarea:

1. ¿Existe `<proyecto>\docs\xray-app\manifest.json`?
2. **No existe** → preguntar: "Este proyecto no tiene censo xray-app. ¿Genero censo inicial? (requiere que ejecutes scripts SQL en SSMS)". Si no → continuar normal.
3. **Existe** → ejecutar CHEQUEO DE FRESCURA (ligero, read-only):
   - Código: comparar `commit` del manifest con `git rev-parse HEAD`. Si difiere → `git log --oneline <commit>..HEAD` (conteo) y reportar.
   - BD: pedir al usuario ejecutar `scripts/INC1_delta_objetos.sql` por cada BD registrada (o posponer si no conviene).
   - Reportar en UNA línea: "Censo de <fecha>; N commits nuevos; K objetos BD modificados desde entonces. ¿Actualizar incremental o seguir con la tarea?"
4. **Nunca bloquear la sesión.** Respuesta "seguir" = trabajar la tarea pedida, censo queda pendiente.

## Estructura de salida

`<proyecto>\docs\xray-app\`
- `manifest.json` — control de frescura (ver abajo)
- `00-overview.md` — propósito, stack, módulos, estado general
- `01-arquitectura.md` — capas, flujos .aspx → code-behind → negocio → DataContext; diagrama archify `architecture` (HTML)
- `02-codigo.md` — módulos, hotspots de complejidad (CBM `query_graph`: complexity, transitive_loop_depth, fan-out), dead code
- `03-bd-<NombreBD>.md` — UNO por BD: objetos, esquema, cardinalidades, hallazgos de integridad
- `04-mapeo-codigo-bd.md` — matriz entidad EF ↔ tabla, uso de SPs desde código, drift (tablas sin referencia en código; referencias a objetos inexistentes)
- `05-datos.md` — cardinalidades, muestras ANONIMIZADAS, huérfanos
- `06-hallazgos.md` — riesgos, deuda técnica, candidatas a limpieza
- `diagramas/` — HTML archify (architecture, dataflow)

`manifest.json`:
```json
{
  "app": "<nombre>",
  "creado": "<fecha ISO>",
  "actualizado": "<fecha ISO>",
  "commit": "<sha HEAD al generar 02-codigo>",
  "bases_datos": {
    "<NombreBD>": {
      "fecha": "<ISO>",
      "hash_objetos": "<sha256 de lista nombre+modify_date>",
      "cardinalidades": { "<tabla>": <conteo> }
    }
  },
  "secciones": { "00": "<ISO generación>", "01": "...", "02": "..." }
}
```

## Flujos

### CENSO FULL (primera vez o regeneración total)

**Fase A — extracción BD (usuario en SSMS, una ejecución por BD):**
Entregar al usuario los scripts de `scripts/`, indicando dónde guardar resultados (`census-input\<BD>\`):
1. `A1_metadata_objetos.sql` — tablas, vistas, SPs, funciones, triggers con fechas
2. `A2_esquema.sql` — columnas, tipos, nulabilidad, PKs, FKs, índices
3. `A3_cardinalidades.sql` — conteos por tabla
4. `A4_integridad.sql` — huérfanos en FKs grandes, duplicados en claves candidatas
5. `A5_muestras.sql` — TOP 10 de tablas centrales (lista propuesta tras analizar A3; el usuario confirma cuáles)
6. `A6_sp_fuente.sql` — texto fuente de SPs (para cruzar con código)

**Fase B — extracción código (agente):**
1. CBM: `index_status` / `index_repository` si falta frescura
2. `get_architecture` (structure, dependencies, hotspots, clusters)
3. `query_graph` para hotspots de complejidad y dead code
4. Mapeo WebForms: .aspx → code-behind → capa negocio → DataContext (search_graph + trace_path)
5. Registrar `git rev-parse HEAD` en manifest

**Fase C — consolidación (agente):**
1. Leer archivos `census-input\<BD>\*`
2. Cruces código↔BD: entidades EF ↔ tablas; SqlCommand/SPs en código ↔ objetos BD; drift bidireccional
3. Escribir `00`–`06`, anonimizando muestras
4. Generar diagramas archify (`architecture`, `dataflow`) en `diagramas/`
5. Escribir/actualizar `manifest.json`
6. Línea resumen en `open_task_status.md`

### CENSO INCREMENTAL

1. Leer manifest. Código: `git diff <commit>...HEAD --stat` + CBM `detect_changes` (blast radius desde commit).
2. BD: usuario ejecuta `INC1_delta_objetos.sql` (objetos con `modify_date > fecha censo`) y `INC2_delta_cardinalidades.sql`. Guardar en `census-input\<BD>\incremental\`.
3. Actualizar SOLO lo afectado:
   - Objetos BD nuevos/modificados/borrados → editar esa subsección en `03-bd-<BD>.md`
   - Tablas con variación de cardinalidad > ±5% → actualizar `05-datos.md`
   - Módulos código en blast radius → actualizar `02-codigo.md` y `04-mapeo-codigo-bd.md`
4. Si NO hay cambios: reportar "censo actualizado" sin tocar documentos (solo `actualizado` en manifest).
5. Actualizar fechas/commit/cardinalidades en `manifest.json`.

## Plantillas

`templates/` contiene el esqueleto de cada sección (`00-overview.md` … `06-hallazgos.md`). Copiar y rellenar; placeholders `{{...}}`.

## Reglas duras

- NUNCA ejecutar SQL contra el servidor desde el agente.
- NUNCA escribir datos sin anonimizar en `05-datos.md`.
- NUNCA regenerar full sin pedir confirmación si existe censo previo.
- Errores de faltantes en census-input: listar exactamente qué falta y qué script lo genera; no adivinar.
