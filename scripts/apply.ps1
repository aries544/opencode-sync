[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$SkipPull,
    [switch]$SkipNpmInstall,
    [switch]$SkipDoctor,
    [string]$ConfigDir = (Join-Path $env:USERPROFILE ".config\opencode"),
    [string]$SkillsDir = (Join-Path $env:USERPROFILE ".agents\skills")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$SyncConfigPath = Join-Path $RepoRoot "sync-config.json"
$ConfigSrc = Join-Path $RepoRoot "config"
$SkillsSrc = Join-Path $RepoRoot "agents-skills"
$DoctorScript = Join-Path $PSScriptRoot "doctor.ps1"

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

    $args = @($Source, $Destination, "/MIR", "/R:1", "/W:1", "/NJH", "/NJS", "/NP")
    if ($ListOnly) {
        $args += "/L"
    } else {
        $args += "/NFL"
        $args += "/NDL"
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

function Get-FileHashSafe {
    param([string]$Path)
    if (Test-Path $Path) {
        return (Get-FileHash -Path $Path -Algorithm SHA256).Hash
    }
    return ""
}

if (-not (Test-Path $SyncConfigPath)) {
    throw "No se encontro $SyncConfigPath"
}
if (-not (Test-Path $ConfigSrc)) {
    throw "El repositorio no contiene la carpeta config/. Ejecuta publish.ps1 primero en el equipo origen."
}

$cfg = Get-Content -Path $SyncConfigPath -Raw | ConvertFrom-Json

Write-Host "=== OpenCode Apply ===" -ForegroundColor Cyan
Write-Host "Repositorio   : $RepoRoot"
Write-Host "Destino config: $ConfigDir"
Write-Host "Destino skills: $SkillsDir"
if ($DryRun) {
    Write-Host "Modo          : DRY-RUN (simulacion, no se modifica ningun archivo)" -ForegroundColor Yellow
}

# 1. Git pull (si hay remoto y no se paso -SkipPull)
if (-not $SkipPull) {
    Push-Location $RepoRoot
    try {
        $remotes = @(& git remote)
        if ($remotes -contains "origin") {
            $dirty = & git status --porcelain
            if ($dirty) {
                throw "El repositorio local $RepoRoot tiene cambios sin guardar. Revisa con 'git status' antes de aplicar."
            }
            $before = (& git rev-parse HEAD 2>$null)
            $global:LASTEXITCODE = 0
            Write-Host "`nDescargando cambios desde GitHub..." -ForegroundColor Cyan
            & git pull --ff-only
            if ($LASTEXITCODE -ne 0) {
                throw "git pull --ff-only fallo (posible divergencia). Resuelve con 'git pull --rebase' y reintenta."
            }
            $after = (& git rev-parse HEAD 2>$null)
            if ($before -and $after -and $before -ne $after) {
                Write-Host "Cambios descargados:" -ForegroundColor Cyan
                & git diff --stat $before $after
            } else {
                Write-Host "[OK] Repositorio ya estaba actualizado." -ForegroundColor Green
            }
        } else {
            Write-Host "[AVISO] No hay remoto 'origin' configurado; se aplicara el contenido local del repo." -ForegroundColor Yellow
        }
    } finally {
        Pop-Location
    }
}

# 2. Modo DryRun
if ($DryRun) {
    Write-Host "`nResumen de cambios que se aplicarian:" -ForegroundColor Yellow
    foreach ($file in $cfg.opencodeFiles) {
        $srcFile = Join-Path $ConfigSrc $file
        $dstFile = Join-Path $ConfigDir $file
        if (Test-Path $srcFile) {
            $h1 = Get-FileHashSafe $srcFile
            $h2 = Get-FileHashSafe $dstFile
            if ($h1 -ne $h2) {
                Write-Host "  [ACTUALIZAR] $file"
            }
        }
    }
    foreach ($dir in $cfg.opencodeDirs) {
        $srcDir = Join-Path $ConfigSrc $dir
        $dstDir = Join-Path $ConfigDir $dir
        if (Test-Path $srcDir) {
            Write-Host "  [ESPEJO] config/$dir -> $dstDir"
            Invoke-MirrorDir -Source $srcDir -Destination $dstDir -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles -ListOnly
        }
    }
    if ($cfg.includeAgentsSkills -and (Test-Path $SkillsSrc)) {
        Write-Host "  [ESPEJO] agents-skills -> $SkillsDir"
        Invoke-MirrorDir -Source $SkillsSrc -Destination $SkillsDir -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles -ListOnly
    }
    Write-Host "`n[OK] Simulacion completada. No se modifico ningun archivo." -ForegroundColor Green
    exit 0
}

# 3. Copia de seguridad rapida en %TEMP% antes de escribir
$backupDir = Join-Path $env:TEMP ("opencode-pre-apply-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
$hadExisting = (Test-Path $ConfigDir) -or (Test-Path $SkillsDir)
if ($hadExisting) {
    New-Item -ItemType Directory -Force -Path (Join-Path $backupDir "config"), (Join-Path $backupDir "agents-skills") | Out-Null
    foreach ($file in $cfg.opencodeFiles) {
        $existingFile = Join-Path $ConfigDir $file
        if (Test-Path $existingFile) {
            Copy-Item -Path $existingFile -Destination (Join-Path $backupDir "config\$file") -Force
        }
    }
    foreach ($dir in $cfg.opencodeDirs) {
        $existingDir = Join-Path $ConfigDir $dir
        if (Test-Path $existingDir) {
            Invoke-MirrorDir -Source $existingDir -Destination (Join-Path $backupDir "config\$dir") -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
        }
    }
    if ($cfg.includeAgentsSkills -and (Test-Path $SkillsDir)) {
        Invoke-MirrorDir -Source $SkillsDir -Destination (Join-Path $backupDir "agents-skills") -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
    }
    Write-Host "[OK] Respaldo previo guardado en: $backupDir" -ForegroundColor DarkGray
}

# 4. Aplicar lista blanca al equipo destino
$pkgHashBefore = Get-FileHashSafe (Join-Path $ConfigDir "package.json")

New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null
foreach ($file in $cfg.opencodeFiles) {
    $srcFile = Join-Path $ConfigSrc $file
    if (Test-Path $srcFile) {
        Copy-Item -Path $srcFile -Destination (Join-Path $ConfigDir $file) -Force
    }
}
foreach ($dir in $cfg.opencodeDirs) {
    $srcDir = Join-Path $ConfigSrc $dir
    if (Test-Path $srcDir) {
        Invoke-MirrorDir -Source $srcDir -Destination (Join-Path $ConfigDir $dir) -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
    }
}

if ($cfg.includeAgentsSkills -and (Test-Path $SkillsSrc)) {
    New-Item -ItemType Directory -Force -Path $SkillsDir | Out-Null
    Invoke-MirrorDir -Source $SkillsSrc -Destination $SkillsDir -ExcludeDirs $cfg.excludeDirs -ExcludeFiles $cfg.excludeFiles
}

Write-Host "[OK] Configuracion y skills aplicados correctamente." -ForegroundColor Green

# 5. npm install si cambio package.json o falta node_modules
$pkgDst = Join-Path $ConfigDir "package.json"
$nodeModulesDst = Join-Path $ConfigDir "node_modules"
$pkgHashAfter = Get-FileHashSafe $pkgDst

if (-not $SkipNpmInstall -and (Test-Path $pkgDst)) {
    $needsNpm = (-not (Test-Path $nodeModulesDst)) -or ($pkgHashBefore -ne $pkgHashAfter)
    if ($needsNpm) {
        if (Get-Command npm -ErrorAction SilentlyContinue) {
            Write-Host "`nEjecutando npm install en $ConfigDir..." -ForegroundColor Cyan
            Push-Location $ConfigDir
            try {
                & npm install
                if ($LASTEXITCODE -ne 0) {
                    Write-Host "[AVISO] npm install devolvio error ($LASTEXITCODE). Revisa manualmente." -ForegroundColor Yellow
                } else {
                    Write-Host "[OK] Dependencias npm instaladas." -ForegroundColor Green
                }
            } finally {
                Pop-Location
            }
        } else {
            Write-Host "[AVISO] npm no esta instalado; omitiendo npm install." -ForegroundColor Yellow
        }
    } else {
        Write-Host "[OK] package.json sin cambios y node_modules presente (no hace falta npm install)." -ForegroundColor DarkGray
    }
}

# 6. Ejecutar doctor.ps1
if (-not $SkipDoctor -and (Test-Path $DoctorScript)) {
    Write-Host ""
    & $DoctorScript -ConfigDir $ConfigDir
}
