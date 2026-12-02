# opencode-sync

Sincronización portable de configuración, skills, agentes, comandos y protocolos de **OpenCode** entre equipos Windows usando **Git + GitHub privado**.

## Cómo funciona

```text
  PC DEL TRABAJO                                         PC DE CASA
┌─────────────────────────┐                           ┌─────────────────────────┐
│ Carpetas reales:        │                           │ Carpetas reales:        │
│  ~/.config/opencode     │                           │  ~/.config/opencode     │
│  ~/.agents/skills       │                           │  ~/.agents/skills       │
└───────────┬─────────────┘                           └───────────▲─────────────┘
            │ 1) publish.ps1                                      │ 2) apply.ps1
            ▼                                                     │
┌─────────────────────────┐      ┌─────────────┐      ┌───────────┴─────────────┐
│ Repo puente (Git):      │ push │   GitHub    │ pull │ Repo puente (Git):      │
│   opencode-sync/        ├─────►│  (privado)  ├─────►│   opencode-sync/        │
└─────────────────────────┘      └─────────────┘      └───────────┬─────────────┘
                                                                  │ 3) doctor.ps1
                                                                  ▼
                                                       Audita binarios, secretos
                                                       y credenciales faltantes
```

## Qué se sincroniza y qué NO

La lista exacta vive en `sync-config.json` (lista blanca):
- **Sí viaja**: `AGENTS.md`, `opencode.jsonc`, `preload-skills.json`, `package.json`, `cli.json`, `tui.json`, `opencode-notify.json`, `.caveman-active`, `.ponytail-active`, `.caveman-opencode-ownership.json`, carpetas `agents/`, `commands/`, `skills/`, `plugin/`, `plugins/` y `~/.agents/skills/`.
- **Nunca viaja**: `node_modules/`, `disabled/`, backups `*.bak*`, `service.json`, `auth.json`, `account.json`, `.env`, `opencode.db` ni `~/.local/state/opencode/`.

---

## Primera vez en el PC de Casa

1. **Instalar herramientas base** (si aún no las tienes):

   | Herramienta | Mínimo seguro | Comando / Nota |
   |---|---|---|
   | **Git** | ≥ `2.30` | `winget install Git.Git` |
   | **Node.js + npm** | Node ≥ `20` LTS / npm ≥ `10` | `winget install OpenJS.NodeJS.LTS` |
   | **Python** | ≥ `3.10` | `winget install Python.Python.3` *(solo librería estándar)* |
   | **OpenCode** | **Exacta** según `env-manifest.json` (ej. `2.4.3`) | `npm install -g @opencode/cli@2.4.3` |
   | **semgrep** | Reciente con soporte `semgrep mcp` | Asegurar `%USERPROFILE%\.local\bin` en el `PATH` |
   | **codebase-memory-mcp** | ≥ `0.10.x` | Asegurar `%LOCALAPPDATA%\Programs\codebase-memory-mcp` en el `PATH` |

   > Git, Node.js/npm y Python no necesitan coincidir exactamente con la versión del trabajo; solo **OpenCode (`@opencode/cli`)** conviene mantenerlo alineado con la versión registrada en `env-manifest.json`.
2. **Clonar este repositorio privado**:
   ```powershell
   git clone <URL-DE-TU-REPO-PRIVADO> "$env:USERPROFILE\opencode-sync"
   cd "$env:USERPROFILE\opencode-sync"
   ```
3. **Aplicar la configuración**:
   ```powershell
   .\scripts\apply.ps1
   ```
4. **Completar el reporte de `doctor.ps1`**:
   - Al final de `apply.ps1`, `doctor.ps1` te mostrará exactamente qué variables de entorno (`setx`) y qué proveedores (`opencode auth login`) faltan registrar en casa.
   - Si agregaste variables con `setx`, abre una nueva terminal para que tomen efecto y vuelve a correr `.\scripts\doctor.ps1` hasta ver todo en `[OK]`.

---

## Uso diario

### En el Trabajo (subir cambios a GitHub)
```powershell
cd "$env:USERPROFILE\opencode-sync"
.\scripts\publish.ps1 "breve descripción del cambio"
```
Opciones útiles:
- `.\scripts\publish.ps1 -DryRun` → revisa que no haya secretos ni rutas de usuario sin tocar el repo.
- `.\scripts\publish.ps1 -NoPush "mensaje"` → hace commit local sin subir todavía.

### En Casa (bajar y aplicar cambios)
```powershell
cd "$env:USERPROFILE\opencode-sync"
.\scripts\apply.ps1
```
Opciones útiles:
- `.\scripts\apply.ps1 -DryRun` → muestra qué archivos cambiarían sin tocar nada.
- `.\scripts\doctor.ps1` → corre solo la auditoría de herramientas, secretos y credenciales (solo lectura).

### Uso bidireccional (si algún día editas en Casa)
Usa los mismos comandos en sentido inverso:
1. Antes de editar en Casa: `.\scripts\apply.ps1`
2. Después de editar en Casa: `.\scripts\publish.ps1 "cambio hecho en casa"`
3. Al día siguiente en el Trabajo: `.\scripts\apply.ps1`
