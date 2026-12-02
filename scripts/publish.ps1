[CmdletBinding()]
param(
    [string]$Message = "",
    [switch]$DryRun,
    [switch]$NoPush
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$SyncConfigPath = Join-Path $RepoRoot "sync-config.json"
$ConfigSrc = Join-Path $env:USERPROFILE ".config\opencode"
$SkillsSrc = Join-Path $env:USERPROFILE ".agents\skills"
$ConfigDst = Join-Path $RepoRoot "config"
$SkillsDst = Join-Path $RepoRoot "agents-skills"
$ManifestPath = Join-Path $RepoRoot "env-manifest.json"

function Invoke-MirrorDir {
    param(
        [string]$Source,
        [string]$Destination,
        [string[]]$ExcludeDirs,
        [string[]]$ExcludeFiles,
        [switch]$ListOnly
    )

    if (-not (Test-Path $Source)) {
        return
    }
    if (-not $ListOnly -and -not (Test-Path $Destination)) {
        New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    }

    $args = @($Source, $Destination, "/MIR", "/R:1", "/W:1", "/NFL", "/NDL", "/NJH", "/NJS", "/NP")
    if ($ListOnly) {
        $args += "/L"
    }
    if ($ExcludeDirs -and $ExcludeDirs.Count -gt 0) {
        $args += "/XD"
        $args += $ExcludeDirs
    }
    if ($ExcludeFiles -and $ExcludeFiles.Count -gt 0) {
        $args += "/XF"
        $args += $ExcludeFiles
    }

    $out = & robocopy @args
    $code = $LASTEXITCODE
    $global:LASTEXITCODE = 0
    if ($code -ge 8) {
        throw "Error en robocopy ($code) copiando $Source -> $Destination"
    }
    if ($ListOnly -and $out) {
        $out | ForEach-Object { if ($_.Trim()) { Write-Host "  $_" } }
    }
}

function Get-AuthProviderNames {
    $providers = @()
    if (-not (Get-Command opencode -ErrorAction SilentlyContinue)) {
        return $providers
    }
    $lines = & opencode auth list 2>$null
    $global:LASTEXITCODE = 0
    foreach ($line in $lines) {
        $clean = ($line -replace '\x1b\[[0-9;]*m', '').Trim()
        if (-not $clean) { continue }
        # Format: "<Provider>  <Method>  stored"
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

function Test-SecurityGuard {
    param([string[]]$Roots)

    $findings = @()
    $forbiddenNames = @('auth.json', 'account.json', '.env')
    $userBack = "C:\Users\$env:USERNAME"
    $userSlash = "C:/Users/$env:USERNAME"
    $secretRegex = '(?i)(sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})'

    foreach ($root in $Roots) {
        if (-not (Test-Path $root)) { continue }
        $files = Get-ChildItem -Path $root -Recurse -File -Force -ErrorAction SilentlyContinue
        foreach ($f in $files) {
            if ($forbiddenNames -contains $f.Name.ToLower() -or $f.Name -like 'auth_*.json' -or $f.Name -like '.env.*' -or $f.Extension -in @('.db', '.db-wal', '.db-shm')) {
                $findings += "[ARCHIVO PROHIBIDO] $($f.FullName)"
                continue
            }
            if ($f.Length -gt 1048576) { continue }
            $lines = Get-Content -Path $f.FullName -ErrorAction SilentlyContinue
            if (-not $lines) { continue }
            $lineNum = 0
            foreach ($line in $lines) {
                $lineNum++
                if ($line.IndexOf($userBack, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
                    $line.IndexOf($userSlash, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
                    $findings += "[RUTA DE USUARIO] $($f.FullName):$lineNum"
                }
                if ($line -match $secretRegex) {
                    $findings += "[POSIBLE SECRETO] $($f.FullName):$lineNum"
                }
            }
        }
    }
    return $findings
}

if (-not (Test-Path $SyncConfigPath)) {
    throw "No se encontro $SyncConfigPath"
}
if (-not (Test-Path $ConfigSrc)) {
    throw "No existe la carpeta de OpenCode: $ConfigSrc"
}

$cfg = Get-Content -Path $SyncConfigPath -Raw | ConvertFrom-Json

Write-Host "=== OpenCode Publish ===" -ForegroundColor Cyan
Write-Host "Origen config : $ConfigSrc"
Write-Host "Origen skills : $SkillsSrc"
Write-Host "Repositorio   : $RepoRoot"
if ($DryRun) {
    Write-Host "Modo          : DRY-RUN (sin modificar archivos ni hacer commit)" -ForegroundColor Yellow
}

if ($DryRun) {
    $tempStage = Join-Path $env:TEMP ("opencode-publish-dryrun-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
    $stageConfig = Join-Path $tempStage "config"
    $stageSkills = Join-Path $tempStage "agents-skills"
    New-Item -ItemType Directory -Force -Path $stageConfig, $stageSkills | Out-Null
    try {
        foreach ($file in $cfg.opencodeFiles) {
            $srcFile = Join-Path $ConfigSrc $file
            if (Test-Path $srcFile) {
                Copy-Item -Path $srcFile -Destination (Join-Path $stageConfig $file) -Force
            }
        }
        foreach ($dir in $cfg.opencodeDirs) {
            Invoke-MirrorDir -Source (Join-Path $ConfigSrc $dir) -Destination (Join-Path $stageConfig $dir) -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
        }
        if ($cfg.includeAgentsSkills -and (Test-Path $SkillsSrc)) {
            Invoke-MirrorDir -Source $SkillsSrc -Destination $stageSkills -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
        }

        $findings = @(Test-SecurityGuard -Roots @($stageConfig, $stageSkills))
        if ($findings.Count -gt 0) {
            Write-Host "`n[BLOQUEADO] Guardia de seguridad detecto problemas:" -ForegroundColor Red
            $findings | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
            exit 1
        }
        Write-Host "`n[OK] Guardia de seguridad limpio (0 secretos, 0 rutas de usuario)." -ForegroundColor Green
        Write-Host "Archivos incluidos en staging de prueba:"
        $countCfg = @(Get-ChildItem $stageConfig -Recurse -File -Force).Count
        $countSkl = @(Get-ChildItem $stageSkills -Recurse -File -Force).Count
        Write-Host "  config/        : $countCfg archivos"
        Write-Host "  agents-skills/ : $countSkl archivos"
        exit 0
    } finally {
        Remove-Item -Path $tempStage -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# 1. Sincronizar lista blanca al repositorio
New-Item -ItemType Directory -Force -Path $ConfigDst, $SkillsDst | Out-Null

# Copiar archivos raiz de lista blanca y eliminar los que ya no existan en origen
foreach ($file in $cfg.opencodeFiles) {
    $srcFile = Join-Path $ConfigSrc $file
    $dstFile = Join-Path $ConfigDst $file
    if (Test-Path $srcFile) {
        Copy-Item -Path $srcFile -Destination $dstFile -Force
    } elseif (Test-Path $dstFile) {
        Remove-Item -Path $dstFile -Force
    }
}
# Limpiar archivos sueltos en config/ que no esten en la lista blanca
Get-ChildItem -Path $ConfigDst -File -Force | ForEach-Object {
    if ($cfg.opencodeFiles -notcontains $_.Name) {
        Remove-Item -Path $_.FullName -Force
    }
}

foreach ($dir in $cfg.opencodeDirs) {
    $srcDir = Join-Path $ConfigSrc $dir
    $dstDir = Join-Path $ConfigDst $dir
    if (Test-Path $srcDir) {
        Invoke-MirrorDir -Source $srcDir -Destination $dstDir -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
    } elseif (Test-Path $dstDir) {
        Remove-Item -Path $dstDir -Recurse -Force
    }
}
# Limpiar subcarpetas en config/ que no esten en la lista blanca
Get-ChildItem -Path $ConfigDst -Directory -Force | ForEach-Object {
    if ($cfg.opencodeDirs -notcontains $_.Name) {
        Remove-Item -Path $_.FullName -Recurse -Force
    }
}

if ($cfg.includeAgentsSkills -and (Test-Path $SkillsSrc)) {
    Invoke-MirrorDir -Source $SkillsSrc -Destination $SkillsDst -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
}

# 2. Preparar datos de env-manifest.json (sin datos sensibles)
$ocVersion = ""
if (Get-Command opencode -ErrorAction SilentlyContinue) {
    $ocVersion = ((& opencode --version 2>$null) -join " ").Trim()
    $global:LASTEXITCODE = 0
}
$nodeVersion = ""
if (Get-Command node -ErrorAction SilentlyContinue) {
    $nodeVersion = ((& node --version 2>$null) -join " ").Trim()
    $global:LASTEXITCODE = 0
}
$requiredTools = @("opencode", "node", "npm", "git", "python", "semgrep", "codebase-memory-mcp")
$authProviders = @(Get-AuthProviderNames)

$manifestChanged = $true
if (Test-Path $ManifestPath) {
    try {
        $prev = Get-Content -Path $ManifestPath -Raw | ConvertFrom-Json
        $sameOc = ($prev.opencodeVersion -eq $ocVersion)
        $sameNode = ($prev.nodeVersion -eq $nodeVersion)
        $sameTools = ((@($prev.requiredTools) -join "|") -eq ($requiredTools -join "|"))
        $sameAuth = ((@($prev.authProviders) -join "|") -eq ($authProviders -join "|"))
        if ($sameOc -and $sameNode -and $sameTools -and $sameAuth) {
            $manifestChanged = $false
        }
    } catch {
        $manifestChanged = $true
    }
}

# 3. Guardia de seguridad (bloqueante antes de git commit)
$findings = @(Test-SecurityGuard -Roots @($ConfigDst, $SkillsDst))
if ($findings.Count -gt 0) {
    Write-Host "`n[BLOQUEADO] Guardia de seguridad detecto problemas. Corrige antes de publicar:" -ForegroundColor Red
    $findings | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    exit 1
}
Write-Host "[OK] Guardia de seguridad limpio." -ForegroundColor Green

# 4. Git status, actualizar manifiesto solo si hubo cambios reales, commit y push
Push-Location $RepoRoot
try {
    $statusBeforeManifest = & git status --porcelain
    if (-not $statusBeforeManifest -and -not $manifestChanged) {
        Write-Host "`nSin cambios para publicar." -ForegroundColor Yellow
        exit 0
    }

    $manifest = [ordered]@{
        schema          = 1
        updatedAt       = (Get-Date).ToString("o")
        opencodeVersion = $ocVersion
        nodeVersion     = $nodeVersion
        requiredTools   = $requiredTools
        authProviders   = $authProviders
    }
    $jsonLf = (($manifest | ConvertTo-Json -Depth 4) -replace "`r`n", "`n") + "`n"
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($ManifestPath, $jsonLf, $utf8NoBom)

    $status = & git status --porcelain
    if (-not $status) {
        Write-Host "`nSin cambios para publicar." -ForegroundColor Yellow
        exit 0
    }

    Write-Host "`nCambios detectados:" -ForegroundColor Cyan
    & git status --short

    & git add -A
    if (-not $Message) {
        $Message = "sync: configuracion opencode " + (Get-Date -Format "yyyy-MM-dd HH:mm")
    }
    & git commit -m $Message
    if ($LASTEXITCODE -ne 0) {
        throw "Fallo git commit."
    }

    if ($NoPush) {
        Write-Host "`n[OK] Commit local creado (-NoPush activo). Cuando quieras subir: git push" -ForegroundColor Green
        exit 0
    }

    $remotes = @(& git remote)
    if ($remotes -notcontains "origin") {
        Write-Host "`n[AVISO] Commit local creado, pero aun no existe remoto 'origin'." -ForegroundColor Yellow
        Write-Host "Para conectar con tu repo privado en GitHub ejecuta:"
        Write-Host "  git remote add origin <URL-DE-TU-REPO-PRIVADO>"
        Write-Host "  git push -u origin main"
        exit 0
    }

    $upstream = & git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>$null
    $hasUpstream = ($LASTEXITCODE -eq 0 -and $upstream)
    $global:LASTEXITCODE = 0

    if ($hasUpstream) {
        & git push
    } else {
        $branch = (& git rev-parse --abbrev-ref HEAD).Trim()
        & git push -u origin $branch
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Fallo git push. Revisa tu conexion o autenticacion con GitHub."
    }

    Write-Host "`n[OK] Configuracion publicada en GitHub correctamente." -ForegroundColor Green
} finally {
    Pop-Location
}
