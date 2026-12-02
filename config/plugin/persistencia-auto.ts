import { mkdir, copyFile, readdir, unlink, stat, appendFile } from "node:fs/promises"
import { join } from "node:path"
import { homedir } from "node:os"

type Modo = "trabajar" | "mejorar" | "off"

const BLOCK_TRABAJAR = `
## ⚠️ REGLA OBLIGATORIA DE PERSISTENCIA (activada en modo "trabajar")
ANTES de terminar tu turno (última respuesta al usuario en este turno) DEBES:
1. Actualizar el archivo \`open_task_status.md\` en la raíz del espacio de trabajo usando la tool de escritura (write/edit).
2. Mantener la sección \`## 🔴 SESIÓN EN CURSO\` de \`AGENTS.md\` al día (solo si realizaste cambios técnicos).
3. Si en este turno hubo cambios de base de datos (scripts SQL creados, ejecutados por ti o ejecutados manualmente por el usuario), actualiza el \`JOURNAL.md\` de la carpeta \`opencode-db-journal\` correspondiente (la del proyecto si el cambio pertenece a uno; la global de la raíz del workspace si no) junto con sus scripts \`.sql\`, según la sección 9 de AGENTS.md.
Está PROHIBIDO emitir tu respuesta final de turno sin que \`open_task_status.md\` esté actualizado con el progreso de este turno.
No esperes a que el usuario te lo pida: hazlo SIEMPRE al final de cada turno en modo trabajo.
`

const BLOCK_MEJORAR = `
## ⚠️ REGLA OBLIGATORIA DE PERSISTENCIA (activada en modo "mejorar")
ANTES de terminar tu turno (última respuesta al usuario en este turno) DEBES registrar el avance de la mejora:
1. Actualizar el archivo \`open_task_status.md\` en la raíz del espacio de trabajo con qué se instaló/configuró/cambió en este turno (write/edit).
2. Si modificaste configuración de opencode (opencode.jsonc, plugin/, skills/, commands/, agents/), documentarlo. El respaldo del paquete portable NO es automático: se ejecuta a mano con \`backup-opencode.ps1\` (G:\\Mi unidad\\DocumentosPersonales\\JoseAntonio\\opencode-portable-config).
Está PROHIBIDO cerrar tu turno en modo mejorar sin haber registrado la mejora en la bitácora.
No esperes a que el usuario te lo pida: hazlo SIEMPRE al final de cada turno en modo mejorar.
`

const BACKUP_DIR = ".opencode/backups"
const MAX_BACKUPS = 20

const PREFIX_STATUS = "open_task_status."
const PREFIX_JOURNAL = "opencode-db-journal.JOURNAL."
const PREFIX_JOURNAL_GLOBAL = "opencode-db-journal-global.JOURNAL."

const STATUS_FILE = "open_task_status.md"
const JOURNAL_DIR = "opencode-db-journal"
const SKIP_DIRS = new Set(["node_modules"])

function normalize(text: string): string {
  return text.toLowerCase().trim()
}

function isTrabajar(text: string): boolean {
  const t = normalize(text)
  // "trab" cubre trabajar/trabajo/trabajando y erratas como "trabjar"
  return (
    t.startsWith("trab") ||
    /^(quiero|vengo|estoy|estaba|empecemos|sí|si)\s+(a\s+)?trab/.test(t) ||
    /(protocolo|modo)\s+(de\s+)?trabajo/.test(t)
  )
}

function isMejorar(text: string): boolean {
  const t = normalize(text)
  return t === "mejorar" || t.startsWith("mejorar")
}

function isConversar(text: string): boolean {
  const t = normalize(text)
  return t === "conversar" || t.startsWith("conversar")
}

function detectModo(text: string): Modo | null {
  if (isTrabajar(text)) return "trabajar"
  if (isMejorar(text)) return "mejorar"
  if (isConversar(text)) return "off"
  return null
}

function blockFor(modo: Modo): string | null {
  if (modo === "trabajar") return BLOCK_TRABAJAR
  if (modo === "mejorar") return BLOCK_MEJORAR
  return null
}

function shouldBackup(modo: Modo): boolean {
  return modo === "trabajar" || modo === "mejorar"
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

async function backupWithRotation(
  backupDir: string,
  srcPath: string,
  prefix: string
): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)
  await copyFile(srcPath, join(backupDir, `${prefix}${stamp}.md`))

  const files = (await readdir(backupDir))
    .filter((f) => f.startsWith(prefix) && f.endsWith(".md"))
    .sort()
  while (files.length > MAX_BACKUPS) {
    const oldest = files.shift()
    if (oldest) {
      await unlink(join(backupDir, oldest))
    }
  }
}

type FileWithPrefix = { path: string; prefix: string }

// Bitácoras y journals de subcarpetas de primer nivel (proyectos dentro del workspace).
async function findProjectFiles(directory: string): Promise<{
  statuses: FileWithPrefix[]
  journals: FileWithPrefix[]
}> {
  const statuses: FileWithPrefix[] = []
  const journals: FileWithPrefix[] = []
  let entries: { name: string; isDirectory: () => boolean }[] = []
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return { statuses, journals }
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue

    const status = join(directory, entry.name, STATUS_FILE)
    if (await pathExists(status)) {
      statuses.push({ path: status, prefix: `${entry.name}.${PREFIX_STATUS}` })
    }

    const journal = join(directory, entry.name, JOURNAL_DIR, "JOURNAL.md")
    if (await pathExists(journal)) {
      journals.push({ path: journal, prefix: `${entry.name}.${PREFIX_JOURNAL}` })
    }
  }
  return { statuses, journals }
}

// El servidor 2.1.4 no entrega "session.idle" a los plugins (probado en vivo: 0 eventos).
// El respaldo se dispara desde los hooks de contexto/system, que SI corren. Esos hooks pueden
// repetirse dentro del mismo turno (una vez por request al modelo), asi que se limita a un
// respaldo por ventana: shortcut: 45 s por directorio, subirla si la rotacion de 20 se agota.
const BACKUP_WINDOW_MS = 45_000
const lastBackup = new Map<string, number>()

async function backupThrottled(directory: string, modo: Modo | undefined): Promise<void> {
  const now = Date.now()
  if (now - (lastBackup.get(directory) ?? 0) < BACKUP_WINDOW_MS) return
  lastBackup.set(directory, now)
  let result: string
  try {
    result = await handleIdle(directory, modo)
  } catch (err) {
    result = `ERROR: ${(err as Error)?.message ?? String(err)}`
  }
  // Log propio porque console.error de plugins no aparece en el log del servidor.
  // shortcut: ~1 linea por ventana de 45 s por directorio; rotar si crece demasiado.
  try {
    const backupDir = join(directory, BACKUP_DIR)
    await mkdir(backupDir, { recursive: true })
    await appendFile(join(backupDir, "persistencia-auto.log"), `${new Date().toISOString()} ${result}\n`)
  } catch {
    // el log nunca debe romper el turno
  }
}

async function handleIdle(directory: string, modo: Modo | undefined): Promise<string> {
  const statusPath = join(directory, STATUS_FILE)
  const journalLocal = join(directory, JOURNAL_DIR, "JOURNAL.md")
  const journalGlobal = join(homedir(), JOURNAL_DIR, "JOURNAL.md")

  const statusExists = await pathExists(statusPath)
  const journalLocalExists = await pathExists(journalLocal)
  const journalGlobalExists =
    journalGlobal !== journalLocal && (await pathExists(journalGlobal))

  // Sin declaracion explicita de modo, que exista bitacora o journal en el directorio
  // implica modo "trabajar". El respaldo deja de depender de que el usuario haya escrito
  // "trabajar" en esta sesion y sobrevive a reinicios de opencode (el modo solo vive en
  // memoria). Un "conversar" explicito deja modo = "off" y no respalda nada.
  const hayEstado = statusExists || journalLocalExists || journalGlobalExists
  if (!shouldBackup(modo ?? (hayEstado ? "trabajar" : "off"))) return "omitido (modo off)"

  const projects = await findProjectFiles(directory)
  const hasProjects = projects.statuses.length > 0 || projects.journals.length > 0

  if (!statusExists && !journalLocalExists && !journalGlobalExists && !hasProjects) return "omitido (sin bitacoras)"

  const backupDir = join(directory, BACKUP_DIR)
  await mkdir(backupDir, { recursive: true })

  if (statusExists) {
    await backupWithRotation(backupDir, statusPath, PREFIX_STATUS)
  }
  if (journalLocalExists) {
    await backupWithRotation(backupDir, journalLocal, PREFIX_JOURNAL)
  }
  if (journalGlobalExists) {
    await backupWithRotation(backupDir, journalGlobal, PREFIX_JOURNAL_GLOBAL)
  }
  for (const file of projects.statuses) {
    await backupWithRotation(backupDir, file.path, file.prefix)
  }
  for (const file of projects.journals) {
    await backupWithRotation(backupDir, file.path, file.prefix)
  }
  return "respaldo OK"
}

export default {
  id: "persistencia-auto",

  async setup(ctx: any) {
    const modoMap = new Map<string, Modo>()
    const directory: string = ctx?.location?.directory ?? process.cwd()

    ctx.session.hook("prompt", (input: any) => {
      const text = String(input?.prompt?.text ?? "").trim()
      if (!text) return
      const detected = detectModo(text)
      if (detected !== null) modoMap.set(input.sessionID, detected)
    })

    // El respaldo se dispara aqui (hook de contexto), no en eventos: el servidor 2.1.4 no
    // entrega "session.idle" a los plugins. Es un respaldo AL INICIO del turno, o sea copia el
    // estado que la bitacora tenia al cerrar el turno anterior.
    const injectBlock = async (input: any) => {
      // modo SIN "" off": undefined debe llegar a handleIdle para que su fallback
      // (bitacora o journal existentes => trabajar) funcione. Un "conversar" explicito
      // si se guarda como "off" en el mapa y no respalda.
      const modo = modoMap.get(input.sessionID)
      const block = blockFor(modo ?? "off")
      if (block) input.system.push({ type: "text", text: block })
      // El servidor puede atender varios workspaces y el directorio capturado en setup()
      // puede no corresponder al de esta sesion: preferir el del input si lo trae.
      const dir = input?.location?.directory ?? input?.directory ?? directory
      await backupThrottled(dir, modo)
    }
    ctx.session.hook("context", injectBlock)
    ctx.session.hook("compaction", injectBlock)
  },

  async server({ directory }: { directory: string }) {
    const modoMap = new Map<string, Modo>()

    return {
      async "chat.message"({ sessionID }: { sessionID: string }, { parts }: { parts: any[] }) {
        if (!parts || parts.length === 0) return
        const text = parts
          .filter((p) => p.type === "text")
          .map((p) => (p as { text?: string }).text ?? "")
          .join(" ")
          .trim()
        if (!text) return

        const detected = detectModo(text)
        if (detected !== null) {
          modoMap.set(sessionID, detected)
        }
      },

      async "experimental.chat.system.transform"({ sessionID }: { sessionID?: string }, output: { system: string[] }) {
        if (!sessionID) return
        const modo = modoMap.get(sessionID)
        const block = blockFor(modo ?? "off")
        if (block) {
          output.system.push(block)
        }
      },

      async event({ event }: { event: any }) {
        if (event.type !== "session.idle") return
        const sessionID = event.properties?.sessionID
        if (!sessionID) return
        await handleIdle(directory, modoMap.get(sessionID))
      },
    }
  },
}
