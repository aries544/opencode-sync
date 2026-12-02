# 04 — Mapeo código ↔ BD — {{nombre_app}}

## Matriz entidad EF ↔ tabla
| Entidad (código) | Contexto (DbContext) | Tabla (BD) | ¿Coincide esquema? |
|---|---|---|---|
| {{Clase}} | {{DataContext}} | {{esquema.tabla}} | {{OK / drift: detalle}} |

## Acceso directo a BD desde código (sin EF)
| Archivo | Patrón | Objeto BD tocado |
|---|---|---|
| {{ruta:línea}} | {{SqlCommand / SP inline / SQL string}} | {{tabla/SP}} |

## Uso de SPs
| SP en BD | Llamado desde | ¿Existe en código? |
|---|---|---|
| {{sp}} | {{archivo:línea / —}} | {{sí — referencia / NO — candidato muerto}} |

## Drift código ↔ BD
### Tablas sin referencia en código (candidatas a muertas)
| Tabla | Filas | Última mod. objeto | Recomendación |
|---|---|---|---|
| {{tabla}} | {{n}} | {{fecha}} | {{verificar antes de tocar}} |

### Referencias de código a objetos inexistentes en BD
| Referencia | Desde archivo | Riesgo |
|---|---|---|
| {{nombre}} | {{ruta:línea}} | {{error en runtime}} |

## Conexiones (connection strings / configuración)
| Nombre conexión | BD destino | Archivo config |
|---|---|---|
| {{nombre}} | {{bd}} | {{web.config: línea}} |
