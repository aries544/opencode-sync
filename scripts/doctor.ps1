[CmdletBinding()]
param(
    [string]$ConfigDir = (Join-Path $env:USERPROFILE ".config\opencode"),
    [switch]$SkipDebugCheck
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ManifestPath = Join-Path $RepoRoot "env-manifest.json"
$ConfigJsoncPath = Join-Path $ConfigDir "opencode.jsonc"

$script:CountOk = 0
$script:CountWarn = 0
$script:CountMissing = 0

function Write-CheckOk {
    param([string]$Text)
    $script:CountOk++
    Write-Host "  [OK]    $Text" -ForegroundColor Green
}
function Write-CheckWarn {
    param([string]$Text)
    $script:CountWarn++
    Write-Host "  [AVISO] $Text" -ForegroundColor Yellow
}
function Write-CheckMissing {
    param([string]$Text)
    $script:CountMissing++
    Write-Host "  [FALTA] $Text" -ForegroundColor Red
}

function Get-EnvValueExists {
    param([string]$Name)
    foreach ($scope in @("Process", "User", "Machine")) {
        $val = [Environment]::GetEnvironmentVariable($Name, $scope)
        if (-not [string]::IsNullOrWhiteSpace($val)) {
            return $true
        }
    }
    return $false
}

function Get-CurrentAuthProviders {
    $providers = @()
    if (-not (Get-Command opencode -ErrorAction SilentlyContinue)) {
        return $providers
    }
    $lines = & opencode auth list 2>$null
    $global:LASTEXITCODE = 0
    foreach ($line in $lines) {
        $clean = ($line -replace '\x1b\[[0-9;]*m', '').Trim()
        if (-not $clean) { continue }
        if ($clean -match '^(.+?)\s{2,}(.+?)\s{2,}stored$') {
            $prov = $Matches[1].Trim()
            $method = $Matches[2].Trim()
            if ($prov -eq $method) {
                $providers += $prov
            } else {
                $providers += "$prov ($method)"
            }
        }
    }
    return @($providers | Sort-Object -Unique)
}

$manifest = $null
if (Test-Path $ManifestPath) {
    $manifest = Get-Content -Path $ManifestPath -Raw | ConvertFrom-Json
}

# Refrescar PATH desde el registro (Machine + User) para detectar herramientas recien agregadas
$machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$combinedPath = @($machinePath, $userPath) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
if (@($combinedPath).Count -gt 0) {
    $env:Path = ($combinedPath -join ";")
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  OpenCode Doctor (auditoria local)" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 1. Herramientas y versiones
Write-Host "`n=== 1. HERRAMIENTAS Y VERSIONES ===" -ForegroundColor Cyan

$expectedOcSemver = ""
if ($manifest -and $manifest.PSObject.Properties['opencodeVersion'] -and $manifest.opencodeVersion -match '(\d+\.\d+\.\d+)') {
    $expectedOcSemver = $Matches[1]
}
$ocInstallHint = if ($expectedOcSemver) { "npm install -g @opencode/cli@$expectedOcSemver" } else { "npm install -g @opencode/cli" }

$toolHints = @{
    "opencode"            = $ocInstallHint
    "node"                = "winget install OpenJS.NodeJS.LTS"
    "npm"                 = "Incluido con Node.js"
    "git"                 = "winget install Git.Git"
    "python"              = "winget install Python.Python.3"
    "semgrep"             = "Instala semgrep y asegurate de tener %USERPROFILE%\.local\bin en PATH"
    "codebase-memory-mcp" = "Instala codebase-memory-mcp y agrega %LOCALAPPDATA%\Programs\codebase-memory-mcp al PATH"
}

$tools = @("opencode", "node", "npm", "git", "python", "semgrep", "codebase-memory-mcp")
if ($manifest -and $manifest.PSObject.Properties['requiredTools'] -and $manifest.requiredTools) {
    $tools = @($manifest.requiredTools)
}

foreach ($tool in $tools) {
    $cmd = Get-Command $tool -ErrorAction SilentlyContinue
    if (-not $cmd) {
        $hint = if ($toolHints.ContainsKey($tool)) { " -> " + $toolHints[$tool] } else { "" }
        Write-CheckMissing "$tool no encontrado en PATH$hint"
        continue
    }

    if ($tool -eq "opencode") {
        $localVer = ((& opencode --version 2>$null) -join " ").Trim()
        $global:LASTEXITCODE = 0
        if ($manifest -and $manifest.PSObject.Properties['opencodeVersion'] -and $manifest.opencodeVersion -and $localVer -ne $manifest.opencodeVersion) {
            Write-CheckWarn "opencode instalado ($localVer), esperado $($manifest.opencodeVersion) -> $ocInstallHint"
        } else {
            Write-CheckOk "opencode ($localVer)"
        }
    } else {
        Write-CheckOk "$tool ($($cmd.Source))"
    }
}

# 2. Secretos / Variables de entorno detectados en opencode.jsonc
Write-Host "`n=== 2. SECRETOS / VARIABLES DE ENTORNO ===" -ForegroundColor Cyan

if (-not (Test-Path $ConfigJsoncPath)) {
    Write-CheckMissing "No se encontro $ConfigJsoncPath"
} else {
    $rawJsonc = Get-Content -Path $ConfigJsoncPath -Raw
    # Detectar si algun bloque MCP tiene enabled: false para distinguir avisos de faltantes criticos
    $disabledEnvVars = @{}
    try {
        # Strip single-line // comments safely for basic JSON parsing
        $stripped = ($rawJsonc -split "`r?`n" | ForEach-Object { $_ -replace '^\s*//.*$', '' }) -join "`n"
        $parsed = $stripped | ConvertFrom-Json
        if ($parsed.PSObject.Properties['mcp'] -and $parsed.mcp) {
            foreach ($prop in $parsed.mcp.PSObject.Properties) {
                $mcpObj = $prop.Value
                $enabledProp = $mcpObj.PSObject.Properties['enabled']
                if ($enabledProp -and $enabledProp.Value -eq $false) {
                    $mcpText = $mcpObj | ConvertTo-Json -Depth 10
                    foreach ($m in [regex]::Matches($mcpText, '\{env:([A-Za-z_][A-Za-z0-9_]*)\}')) {
                        $disabledEnvVars[$m.Groups[1].Value] = $prop.Name
                    }
                }
            }
        }
    } catch {
        # Fallback: si el JSONC tiene comentarios complejos, igual seguimos con regex global
    }

    $envNames = @([regex]::Matches($rawJsonc, '\{env:([A-Za-z_][A-Za-z0-9_]*)\}') |
        ForEach-Object { $_.Groups[1].Value } |
        Sort-Object -Unique)

    if ($envNames.Count -eq 0) {
        Write-CheckOk "No se requieren variables de entorno en opencode.jsonc"
    } else {
        foreach ($varName in $envNames) {
            if (Get-EnvValueExists $varName) {
                Write-CheckOk "$varName (registrada)"
            } elseif ($disabledEnvVars.ContainsKey($varName)) {
                $mcpName = $disabledEnvVars[$varName]
                Write-CheckWarn "$varName no definida (MCP '$mcpName' esta deshabilitado; si lo activas usa: setx $varName `"tu_valor`")"
            } else {
                Write-CheckMissing "$varName -> ejecuta: setx $varName `"tu_valor`""
            }
        }
    }
}

# 3. Credenciales de proveedores (opencode auth list)
Write-Host "`n=== 3. CREDENCIALES DE OPENCODE (auth.json local) ===" -ForegroundColor Cyan

if (-not (Get-Command opencode -ErrorAction SilentlyContinue)) {
    Write-CheckMissing "No se puede verificar auth porque 'opencode' no esta en PATH"
} else {
    $localAuth = @(Get-CurrentAuthProviders)
    $expectedAuth = @()
    if ($manifest -and $manifest.PSObject.Properties['authProviders'] -and $manifest.authProviders) {
        $expectedAuth = @($manifest.authProviders)
    }

    if (@($expectedAuth).Count -eq 0) {
        if (@($localAuth).Count -gt 0) {
            Write-CheckOk ("Proveedores locales detectados: " + ($localAuth -join ", "))
        } else {
            Write-CheckWarn "Sin proveedores autenticados -> ejecuta: opencode auth login"
        }
    } else {
        foreach ($prov in $expectedAuth) {
            if ($localAuth -contains $prov) {
                Write-CheckOk "$prov"
            } else {
                Write-CheckMissing "$prov -> ejecuta: opencode auth login"
            }
        }
    }
}

# 4. Prueba de salud de OpenCode
Write-Host "`n=== 4. PRUEBA DE SALUD DE OPENCODE ===" -ForegroundColor Cyan

if ($SkipDebugCheck) {
    Write-CheckWarn "Omitido por -SkipDebugCheck"
} elseif (-not (Get-Command opencode -ErrorAction SilentlyContinue)) {
    Write-CheckMissing "Omitido: 'opencode' no esta instalado"
} else {
    & opencode debug config 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-CheckOk "opencode debug config"
    } else {
        Write-CheckMissing "opencode debug config fallo (codigo $LASTEXITCODE). Ejecuta 'opencode debug config' para ver el detalle."
    }

    & opencode debug agents 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-CheckOk "opencode debug agents"
    } else {
        Write-CheckMissing "opencode debug agents fallo (codigo $LASTEXITCODE). Ejecuta 'opencode debug agents' para ver el detalle."
    }
    $global:LASTEXITCODE = 0
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host ("Resumen: {0} OK | {1} avisos | {2} faltantes" -f $script:CountOk, $script:CountWarn, $script:CountMissing) -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

if ($script:CountMissing -gt 0) {
    exit 2
}
exit 0
