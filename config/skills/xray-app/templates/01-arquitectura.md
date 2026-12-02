# 01 — Arquitectura — {{nombre_app}}

## Vista de capas
{{diagrama archify: docs/xray-app/diagramas/architecture.html}}

{{descripción de capas: presentación (.aspx), code-behind, capa negocio, acceso datos (DataContext EF), BD}}

## Flujo típico de una página WebForms
```
{{Pagina}}.aspx → Page_Load / eventos (code-behind) → {{CapaNegocio}} → {{DataContext}} → {{BD}}
```

## Entry points
| Tipo | Ubicación | Descripción |
|---|---|---|
| Página | {{ruta .aspx}} | {{función}} |
| Handler | {{.ashx / api}} | {{función}} |
| Job / servicio | {{ruta}} | {{función}} |

## Dependencias externas
{{BDDs, web services col llamados, archivos compartidos, etc.}}

## Clusters / módulos detectados (CBM)
{{resultado get_architecture clusters: módulos de-facto por cohesión de llamadas}}

## Observaciones de estructura
{{ciclos de dependencias, acoplamientos excesivos, capas saltadas (UI→BD directo)}}
