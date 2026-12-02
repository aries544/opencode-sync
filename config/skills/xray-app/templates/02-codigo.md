# 02 — Código — {{nombre_app}}

> Commit analizado: `{{commit_sha}}` ({{fecha}})

## Resumen del grafo (codebase-memory-mcp)
- Funciones/métodos: {{n}} · Clases: {{n}} · Rutas: {{n}} · Dead code candidato: {{n símbolos}}

## Módulos de código
| Módulo | Símbolos | Fan-out | Responsabilidad |
|---|---|---|---|
| {{namespace}} | {{n}} | {{n}} | {{qué hace}} |

## Hotspots de complejidad (top 10)
| Símbolo | Cyclomatic | Loop depth | Archivo |
|---|---|---|---|
| {{qn}} | {{n}} | {{n}} | {{ruta:línea}} |

## Código muerto / sin llamadores
| Símbolo | Archivo | Nivel de confianza |
|---|---|---|
| {{qn}} | {{ruta}} | {{alto/medio — justificar}} |

## Patrones observados
{{cómo se instancia DataContext (using / global), manejo de errores, logging, sesión/ViewState, etc.}}

## Antipatrones frecuentes
{{SQL en linea en code-behind, consultas en bucle (N+1), métodos gigantes de evento, etc. — con archivo:línea}}
