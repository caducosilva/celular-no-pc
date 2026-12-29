import { execFile, spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, platform, tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type { Device, MdnsService, MirrorOptions } from "@/lib/types";

export type { Device, DeviceState, MdnsService, MirrorOptions } from "@/lib/types";

const execFileAsync = promisify(execFile);

/* ------------------------------------------------------------------ *
 * Localização dos binarios
 *
 * O adb que vem empacotado junto do scrcpy no Windows costuma falhar com
 * "CreateProcessW() error 5 / Could not start adb server". Por isso ele
 * fica sempre por último na lista, e exportamos a variável de ambiente
 * ADB apontando pro adb escolhido quando lancamos o scrcpy.
 * ------------------------------------------------------------------ */

const HOME = homedir();
const LOCALAPPDATA = process.env.LOCALAPPDATA ?? path.join(HOME, "AppData", "Local");
const WINGET = path.join(LOCALAPPDATA, "Microsoft", "WinGet", "Packages");

const SCRCPY_WINGET_DIR = path.join(
  WINGET,
  "Genymobile.scrcpy_Microsoft.Winget.Source_8wekyb3d8bbwe",
);

const ADB_CANDIDATES = [
  path.join(HOME, "Android", "Sdk", "platform-tools", "adb.exe"),
  path.join(LOCALAPPDATA, "Android", "Sdk", "platform-tools", "adb.exe"),
  path.join(
    WINGET,
    "Google.PlatformTools_Microsoft.Winget.Source_8wekyb3d8bbwe",
    "platform-tools",
    "adb.exe",
  ),
  path.join(HOME, "platform-tools", "adb.exe"),
  // unix
  path.join(HOME, "Android", "Sdk", "platform-tools", "adb"),
  "/usr/local/bin/adb",
  "/usr/bin/adb",
  "/opt/homebrew/bin/adb",
  // último recurso: o adb empacotado com o scrcpy (pode falhar no Windows)
  path.join(SCRCPY_WINGET_DIR, "scrcpy-win64-v4.0", "adb.exe"),
];

const SCRCPY_CANDIDATES = [
  // versão fixa comum no WinGet; o resolveBinary também varre a pasta
  path.join(SCRCPY_WINGET_DIR, "scrcpy-win64-v4.0", "scrcpy.exe"),
  path.join(process.env.ProgramFiles ?? "C:\\Program Files", "scrcpy", "scrcpy.exe"),
  // Instalacoes manuais vem antes das do sistema de proposito: quem baixou
  // o scrcpy oficial fez isso justamente porque o pacote da distro e velho
  // demais (o Debian/Ubuntu/Mint ainda entrega o 1.25, de 2022).
  path.join(HOME, ".local", "opt", "scrcpy", "scrcpy"),
  path.join(HOME, ".local", "bin", "scrcpy"),
  "/opt/scrcpy/scrcpy",
  "/usr/local/bin/scrcpy",
  "/opt/homebrew/bin/scrcpy",
  "/usr/bin/scrcpy",
];

/** Procura o executavel no PATH sem preferir o adb empacotado do scrcpy. */
function whichOnPath(name: string): string | null {
  const pathEnv = process.env.Path ?? process.env.PATH ?? "";
  const ext = platform() === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  const exeName = platform() === "win32" && !name.endsWith(".exe") ? `${name}.exe` : name;
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    // Evita o adb do pacote scrcpy: ele costuma dar CreateProcessW error 5
    // e pode subir um servidor sem mDNS útil.
    if (name === "adb" && /Genymobile\.scrcpy/i.test(dir)) continue;
    for (const e of ext) {
      const full = path.join(dir, platform() === "win32" ? exeName : `${name}${e}`);
      if (existsSync(full)) return full;
    }
  }
  return null;
}

/** Resolve um binário pela lista de candidatos, com glob leve de versão. */
function resolveBinary(candidates: string[], nameOnPath: string): string | null {
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  // qualquer versão do scrcpy dentro da pasta do WinGet (scrcpy-win64-vX.Y)
  if (platform() === "win32" && nameOnPath === "scrcpy" && existsSync(SCRCPY_WINGET_DIR)) {
    try {
      for (const dir of readdirSync(SCRCPY_WINGET_DIR)) {
        const full = path.join(SCRCPY_WINGET_DIR, dir, "scrcpy.exe");
        if (existsSync(full)) return full;
      }
    } catch {
      /* pasta some entre o existsSync e o readdir: ignora */
    }
  }

  const fromPath = whichOnPath(nameOnPath);
  if (fromPath) return fromPath;

  // Último recurso no Windows: adb empacotado com o scrcpy (qualquer versão)
  if (platform() === "win32" && nameOnPath === "adb" && existsSync(SCRCPY_WINGET_DIR)) {
    try {
      for (const dir of readdirSync(SCRCPY_WINGET_DIR)) {
        const full = path.join(SCRCPY_WINGET_DIR, dir, "adb.exe");
        if (existsSync(full)) return full;
      }
    } catch {
      /* ignora */
    }
  }

  return null;
}

let cachedAdb: string | null | undefined;
let cachedScrcpy: string | null | undefined;

export function adbPath(): string | null {
  if (cachedAdb === undefined) cachedAdb = resolveBinary(ADB_CANDIDATES, "adb");
  return cachedAdb;
}

export function scrcpyPath(): string | null {
  if (cachedScrcpy === undefined) cachedScrcpy = resolveBinary(SCRCPY_CANDIDATES, "scrcpy");
  return cachedScrcpy;
}

export class AdbNotFoundError extends Error {
  constructor() {
    super("adb não encontrado. Instale com: winget install Google.PlatformTools");
    this.name = "AdbNotFoundError";
  }
}

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

export async function adb(args: string[], timeoutMs = 15_000): Promise<string> {
  const bin = adbPath();
  if (!bin) throw new AdbNotFoundError();
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
    return `${stdout}${stderr}`;
  } catch (err) {
    // o adb usa exit code != 0 pra coisas normais (ex: connect falhou).
    // Devolvemos a saída pro chamador decidir em vez de estourar.
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return `${e.stdout ?? ""}${e.stderr ?? ""}${e.stdout || e.stderr ? "" : (e.message ?? "")}`;
  }
}

/* ------------------------------------------------------------------ *
 * Dispositivos
 * ------------------------------------------------------------------ */

const ESTADOS: Device["state"][] = ["device", "unauthorized", "offline", "connecting"];

export async function listDevices(): Promise<Device[]> {
  const out = await adb(["devices", "-l"]);
  const devices: Device[] = [];

  for (const line of out.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("List of devices")) continue;
    if (trimmed.startsWith("*")) continue; // "* daemon started successfully"

    // Cuidado: o serial PODE ter espaço. Quando duas instancias mDNS tem o
    // mesmo nome, o adb desambigua com um sufixo e a linha vira
    //   adb-RQ...-372ZY9 (2)._adb-tls-connect._tcp   device  model:SM_S938B
    // Um split cego pegaria "(2)._adb-tls-connect._tcp" como estado e
    // descartaria a linha, o aparelho sumia do painel mesmo conectado.
    // Por isso ancoramos no estado e montamos o serial com o que vem antes.
    const partes = trimmed.split(/\s+/);
    const indiceEstado = partes.findIndex((p) => ESTADOS.includes(p as Device["state"]));
    if (indiceEstado < 1) continue;

    const serial = partes.slice(0, indiceEstado).join(" ");
    const state = partes[indiceEstado] as Device["state"];
    const rest = partes.slice(indiceEstado + 1);

    const model = rest.find((p) => p.startsWith("model:"))?.slice("model:".length) ?? null;

    devices.push({
      serial,
      state: state as Device["state"],
      model: model ? model.replace(/_/g, " ") : null,
      wireless: /:\d+$/.test(serial) || serial.includes("_adb-tls-"),
    });
  }

  return devices;
}

/**
 * Junta entradas que são o mesmo aparelho fisico.
 *
 * Quando USB e Wi-Fi estão ativos ao mesmo tempo (ou mDNS + adb connect),
 * o mesmo celular aparece duas vezes. Usamos `ro.serialno` como chave e
 * preferimos a entrada USB (mais estavel e com menor latencia).
 */
async function dedupeDevices(devices: Device[]): Promise<Device[]> {
  const prontos = devices.filter((d) => d.state === "device");
  if (prontos.length < 2) return devices;

  const vistos = new Map<string, Device>();
  const outros = devices.filter((d) => d.state !== "device");

  for (const device of prontos) {
    const saida = await adb(["-s", device.serial, "shell", "getprop", "ro.serialno"], 5_000);
    const chave = saida.trim() || device.serial;
    const anterior = vistos.get(chave);
    if (!anterior) {
      vistos.set(chave, device);
      continue;
    }
    // USB sempre ganha de Wi-Fi
    if (anterior.wireless && !device.wireless) {
      vistos.set(chave, device);
      continue;
    }
    // Dois Wi-Fi: preferir ip:porta ao nome mDNS longo
    if (
      anterior.wireless &&
      device.wireless &&
      anterior.serial.includes("_adb-tls-") &&
      /:\d+$/.test(device.serial)
    ) {
      vistos.set(chave, device);
    }
  }

  return [...vistos.values(), ...outros];
}

/** Ordena: USB prontos primeiro, depois Wi-Fi, depois o resto. */
function sortPreferUsb(devices: Device[]): Device[] {
  const rank = (d: Device) => {
    if (d.state === "device" && !d.wireless) return 0;
    if (d.state === "device" && d.wireless) return 1;
    return 2;
  };
  return [...devices].sort((a, b) => rank(a) - rank(b));
}

/**
 * Se o celular já está no cabo, derruba as conexoes Wi-Fi/mDNS do mesmo
 * aparelho. Assim o painel e o scrcpy não pegam o transporte sem fio por engano.
 */
async function dropWifiWhenUsbPresent(devices: Device[]): Promise<Device[]> {
  const usbProntos = devices.filter((d) => d.state === "device" && !d.wireless);
  const wifiProntos = devices.filter((d) => d.state === "device" && d.wireless);
  if (usbProntos.length === 0 || wifiProntos.length === 0) return devices;

  const serialNos = new Set<string>();
  for (const usb of usbProntos) {
    try {
      const saida = await adb(["-s", usb.serial, "shell", "getprop", "ro.serialno"], 5_000);
      serialNos.add(saida.trim() || usb.serial);
    } catch {
      serialNos.add(usb.serial);
    }
  }

  let derrubou = false;
  for (const wifi of wifiProntos) {
    let chaveWifi = "";
    try {
      const saida = await adb(["-s", wifi.serial, "shell", "getprop", "ro.serialno"], 5_000);
      chaveWifi = saida.trim();
    } catch {
      /* offline / mDNS zumbi */
    }
    const mesmoAparelho =
      (chaveWifi && serialNos.has(chaveWifi)) ||
      [...serialNos].some((s) => s.length > 4 && wifi.serial.includes(s));
    if (!mesmoAparelho) continue;
    try {
      await adb(["disconnect", wifi.serial], 8_000);
      derrubou = true;
    } catch {
      /* ignora falha de disconnect */
    }
  }

  if (!derrubou) return devices;
  return listDevices();
}

export async function listDevicesDeduped(): Promise<Device[]> {
  const brutos = await listDevices();
  const semWifiDuplicado = await dropWifiWhenUsbPresent(brutos);
  return sortPreferUsb(await dedupeDevices(semWifiDuplicado));
}

export async function firstReadyDevice(): Promise<Device | null> {
  const devices = await listDevicesDeduped();
  return (
    devices.find((d) => d.state === "device" && !d.wireless) ??
    devices.find((d) => d.state === "device") ??
    null
  );
}

/* ------------------------------------------------------------------ *
 * mDNS, descoberta na rede local
 * ------------------------------------------------------------------ */

export async function mdnsServices(): Promise<MdnsService[]> {
  const out = await adb(["mdns", "services"]);
  const services: MdnsService[] = [];

  for (const line of out.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    const endpoint = parts.find((p) => /^\d+\.\d+\.\d+\.\d+:\d+$/.test(p));
    const type = parts.find((p) => p.startsWith("_adb-tls-"));
    if (!endpoint || !type || !parts[0]) continue;
    services.push({ instance: parts[0], type, endpoint });
  }

  return services;
}

export const PAIRING_SERVICE = "_adb-tls-pairing._tcp";
export const CONNECT_SERVICE = "_adb-tls-connect._tcp";

/* ------------------------------------------------------------------ *
 * Saude do mDNS
 *
 * Aqui mora a armadilha que fazia o celular ficar eternamente em
 * "pareando dispositivo".
 *
 * Existe um servidor adb único por maquina, na porta 5037, e quem o
 * iniciou primeiro manda. Várias distros (e o próprio scrcpy) trazem um
 * `adb` cuja build vem SEM descoberta mDNS funcional, no Debian/Ubuntu/
 * Mint o pacote `android-tools-adb` e assim.
 *
 * O detalhe cruel: essa build também se identifica como "1.0.41", a mesma
 * versão de protocolo do adb das Platform Tools. Como as versoes batem, o
 * cliente novo NÃO reinicia o servidor velho (que e o que ele faria numa
 * incompatibilidade de verdade) e passa a conversar com um servidor onde
 * `adb mdns services` responde vazio pra sempre.
 *
 * Resultado: o celular le o QR, anuncia o serviço na rede e fica
 * esperando; o PC nunca enxerga o anuncio, nunca roda `adb pair`, e o
 * aparelho trava em "pareando dispositivo" até o usuário desistir.
 *
 * A checagem abaixo detecta isso e reinicia o servidor com o adb que NOS
 * escolhemos, que e o que tem mDNS.
 * ------------------------------------------------------------------ */

export interface MdnsHealth {
  ok: boolean;
  /** versão do daemon relatada pelo adb, quando disponível */
  daemon: string | null;
  /** true quando precisamos reiniciar o servidor pra consertar */
  restarted: boolean;
  detail: string;
}

/** `adb mdns check` responde com a versão do daemon quando o mDNS vive. */
async function mdnsDaemonVersion(): Promise<string | null> {
  const out = await adb(["mdns", "check"], 10_000);
  const achado = out.match(/mdns daemon version \[(.+?)\]/i);
  return achado ? achado[1] : null;
}

let saudeEmCache: MdnsHealth | null = null;

/**
 * Garante que o servidor adb em uso enxerga serviços mDNS.
 * O resultado fica em cache porque reiniciar o servidor derruba as
 * conexoes sem fio abertas, não da pra fazer isso a cada poll.
 */
export async function ensureMdnsReady(forcar = false): Promise<MdnsHealth> {
  if (saudeEmCache?.ok && !forcar) return saudeEmCache;

  if (!adbPath()) {
    saudeEmCache = { ok: false, daemon: null, restarted: false, detail: "adb não encontrado." };
    return saudeEmCache;
  }

  let daemon = await mdnsDaemonVersion();
  if (daemon) {
    saudeEmCache = { ok: true, daemon, restarted: false, detail: "mDNS funcionando." };
    return saudeEmCache;
  }

  // Servidor sem mDNS: derruba e sobe de novo com o nosso binário.
  await adb(["kill-server"], 10_000);
  await adb(["start-server"], 20_000);
  daemon = await mdnsDaemonVersion();

  saudeEmCache = daemon
    ? {
        ok: true,
        daemon,
        restarted: true,
        detail: "O servidor adb em uso não tinha mDNS; reiniciei com o adb correto.",
      }
    : {
        ok: false,
        daemon: null,
        restarted: true,
        detail:
          "Este adb não tem descoberta mDNS. Instale as Platform Tools oficiais do Android " +
          "(o pacote adb da distro costuma vir sem mDNS) e abra o painel de novo.",
      };

  return saudeEmCache;
}

/** Usado quando o usuário manda procurar de novo: refaz a checagem. */
export function limparCacheMdns(): void {
  saudeEmCache = null;
}

/**
 * Conecta nos endpoints de conexão anunciados por mDNS.
 * A porta de conexão muda a cada vez que a depuração sem fio é religada,
 * por isso nunca guardamos ip:porta fixo.
 */
export async function connectViaMdns(
  targetEndpoint?: string,
): Promise<{ ok: boolean; endpoints: string[]; endpoint: string | null }> {
  const services = await mdnsServices();
  const connect = services.filter((s) => s.type.startsWith(CONNECT_SERVICE.split(".")[0]));

  if (targetEndpoint) {
    const out = await adb(["connect", targetEndpoint]);
    const ok = /connected to/i.test(out);
    return { ok, endpoints: ok ? [targetEndpoint] : [], endpoint: targetEndpoint };
  }

  const connected: string[] = [];
  for (const service of connect) {
    const out = await adb(["connect", service.endpoint]);
    if (/connected to/i.test(out)) {
      connected.push(service.endpoint);
    }
  }

  return {
    ok: connected.length > 0,
    endpoints: connected,
    endpoint: connected[0] ?? connect[0]?.endpoint ?? null,
  };
}

export async function disconnectDevice(serial?: string): Promise<string> {
  if (serial && serial.trim()) {
    return adb(["disconnect", serial.trim()]);
  }
  return adb(["disconnect"]);
}

export async function disconnectAll(): Promise<string> {
  return disconnectDevice();
}

/* ------------------------------------------------------------------ *
 * scrcpy
 * ------------------------------------------------------------------ */

/**
 * Versão do scrcpy instalado.
 *
 * Importa mais do que parece: o scrcpy empacotado pelo Debian/Ubuntu/Mint
 * costuma ser o 1.25, de 2022, que não fala com Android recente e falha
 * com um "Could not retrieve device information" que não explica nada.
 * Da 2.0 em diante funciona.
 */
export const SCRCPY_MINIMO = 2;

export async function scrcpyVersion(): Promise<{ texto: string | null; maior: number | null }> {
  const bin = scrcpyPath();
  if (!bin) return { texto: null, maior: null };

  let saida = "";
  try {
    const { stdout, stderr } = await execFileAsync(bin, ["--version"], {
      timeout: 8_000,
      windowsHide: true,
    });
    saida = `${stdout}${stderr}`;
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    saida = `${e.stdout ?? ""}${e.stderr ?? ""}`;
  }

  const achado = saida.match(/scrcpy\s+(\d+)\.(\d+)/i);
  if (!achado) return { texto: null, maior: null };
  return { texto: `${achado[1]}.${achado[2]}`, maior: Number(achado[1]) };
}

export class ScrcpyNotFoundError extends Error {
  constructor() {
    super("scrcpy não encontrado. Instale com: winget install Genymobile.scrcpy");
    this.name = "ScrcpyNotFoundError";
  }
}

/** Le a resolução fisica (ou override) do aparelho via `wm size`. */
export async function devicePhysicalSize(
  serial: string,
): Promise<{ width: number; height: number } | null> {
  const out = await adb(["-s", serial, "shell", "wm", "size"], 5_000);
  const override = out.match(/Override size:\s*(\d+)x(\d+)/i);
  const physical = out.match(/Physical size:\s*(\d+)x(\d+)/i);
  const achado = override ?? physical;
  if (!achado) return null;
  return { width: Number(achado[1]), height: Number(achado[2]) };
}

/** Par impar pra baixo: o encoder do scrcpy prefere dimensoes pares. */
function par(n: number): number {
  return n - (n % 2);
}

/**
 * Crop central `width:height:x:y` pra uma proporcao alvo (ex: 9:16).
 * No S25 Ultra (1440x3120) isso vira `1440:2560:0:280`, que com
 * `--max-size=1920` escala pra exatamente 1080x1920.
 */
export function cropForAspect(
  width: number,
  height: number,
  aspectW: number,
  aspectH: number,
): string {
  const alvo = aspectW / aspectH;
  const atual = width / height;
  let cropW = width;
  let cropH = height;
  let x = 0;
  let y = 0;

  if (atual > alvo) {
    cropW = par(Math.round(height * alvo));
    x = par(Math.floor((width - cropW) / 2));
  } else if (atual < alvo) {
    cropH = par(Math.round(width / alvo));
    y = par(Math.floor((height - cropH) / 2));
  }

  return `${cropW}:${cropH}:${x}:${y}`;
}

/**
 * Janela 9:16 que cabe num monitor 1080p em paisagem.
 * O vídeo continua em max-size 1920 (textura 1080x1920); a janela e só
 * a previa. Abrir em 1080x1920 sem borda cobria a tela inteira e
 * impedia de mexer no PC.
 */
const JANELA_9_16_ALTURA = 900;
const JANELA_9_16_LARGURA = par(Math.round((JANELA_9_16_ALTURA * 9) / 16)); // 506

/**
 * Completa crop e tamanho da janela quando o usuário pediu 9:16.
 * Sem o crop o scrcpy abre na proporcao nativa do aparelho e o OBS
 * não fica em 9:16.
 */
export async function resolveMirrorOptions(
  serial: string,
  options: MirrorOptions = {},
): Promise<MirrorOptions> {
  const resolved: MirrorOptions = { ...options };

  if (options.cropAspect === "9:16") {
    if (!resolved.crop) {
      const size = await devicePhysicalSize(serial);
      if (size) {
        resolved.crop = cropForAspect(size.width, size.height, 9, 16);
      }
    }

    const ladoMaior = options.maxSize && options.maxSize > 0 ? options.maxSize : 1920;
    resolved.maxSize = ladoMaior;
    // Nunca usar 1080x1920 como tamanho de janela: estoura monitores
    // paisagem. Só aplica o tamanho "que cabe" se o cliente não pediu outro.
    resolved.windowWidth = resolved.windowWidth ?? JANELA_9_16_LARGURA;
    resolved.windowHeight = resolved.windowHeight ?? JANELA_9_16_ALTURA;
    if (!resolved.fps || resolved.fps <= 0) resolved.fps = 60;
  }

  return resolved;
}

export function buildScrcpyArgs(serial: string, options: MirrorOptions = {}): string[] {
  const args = ["-s", serial, "--window-title", "Celular no PC - caducosilva"];

  if (options.maxSize && options.maxSize > 0) args.push(`--max-size=${options.maxSize}`);
  if (options.bitrate) args.push(`--video-bit-rate=${options.bitrate}`);
  if (options.fps && options.fps > 0) args.push(`--max-fps=${options.fps}`);
  if (options.crop) args.push(`--crop=${options.crop}`);
  if (options.windowWidth && options.windowWidth > 0) {
    args.push(`--window-width=${options.windowWidth}`);
  }
  if (options.windowHeight && options.windowHeight > 0) {
    args.push(`--window-height=${options.windowHeight}`);
  }
  if (options.borderless) args.push("--window-borderless");
  if (options.turnScreenOff) args.push("--turn-screen-off");
  if (options.stayAwake) args.push("--stay-awake");
  if (options.noAudio) args.push("--no-audio");
  if (options.alwaysOnTop) args.push("--always-on-top");
  if (options.viewOnly) args.push("--no-control");

  return args;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True se ainda existe um processo scrcpy nesta maquina. */
function scrcpyProcessAlive(): boolean {
  try {
    if (platform() === "win32") {
      const { stdout } = spawnSync(
        "tasklist",
        ["/FI", "IMAGENAME eq scrcpy.exe", "/NH"],
        { encoding: "utf8", windowsHide: true },
      );
      return /scrcpy\.exe/i.test(String(stdout ?? ""));
    }
    const { status } = spawnSync("pgrep", ["-x", "scrcpy"], { windowsHide: true });
    return status === 0;
  } catch {
    return false;
  }
}

/**
 * Sobe o scrcpy fora da arvore do Next.
 *
 * No Windows o spawn(detached) direto do `next dev` sobe o processo e ele
 * morre na hora (janela não aparece, API mentia que abriu). A solução
 * estavel e um .bat temporário com `set ADB=...` + `start /D pasta`, pra
 * herdar o adb certo e achar as DLLs do scrcpy.
 */
export async function launchScrcpy(
  serial: string,
  options: MirrorOptions = {},
): Promise<number | undefined> {
  const bin = scrcpyPath();
  if (!bin) throw new ScrcpyNotFoundError();

  const adbBin = adbPath();
  if (!adbBin) throw new AdbNotFoundError();

  const resolved = await resolveMirrorOptions(serial, options);
  const args = buildScrcpyArgs(serial, resolved);
  const cwd = path.dirname(bin);
  const env = { ...process.env, ADB: adbBin };

  if (platform() === "win32") {
    const bat = path.join(
      tmpdir(),
      `celular-no-pc-scrcpy-${Date.now()}-${process.pid}.bat`,
    );
    // start "titulo" /D pasta exe args
    const quotedArgs = args.map((a) => `"${a.replace(/"/g, "")}"`).join(" ");
    const conteudo = [
      "@echo off",
      `set "ADB=${adbBin}"`,
      `start "Celular no PC" /D "${cwd}" "${bin}" ${quotedArgs}`,
      "",
    ].join("\r\n");
    writeFileSync(bat, conteudo, "utf8");

    try {
      const child = spawn("cmd.exe", ["/c", bat], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env,
      });
      child.unref();

      await sleep(2_500);
      if (!scrcpyProcessAlive()) {
        const detalhe = await probeScrcpyFailure(bin, args, cwd, env);
        throw new Error(
          detalhe ||
            "O scrcpy abriu e fechou na hora. Confira o cabo/USB debugging e tente de novo.",
        );
      }
      return child.pid;
    } finally {
      try {
        unlinkSync(bat);
      } catch {
        /* bat pode ainda estar em uso por uma fracao de segundo */
      }
    }
  }

  const child = spawn(bin, args, {
    detached: true,
    stdio: "ignore",
    cwd,
    env,
  });
  child.unref();

  await sleep(1_500);
  if (child.exitCode !== null && child.exitCode !== 0) {
    throw new Error(`scrcpy encerrou com codigo ${child.exitCode}.`);
  }
  return child.pid;
}

/** Roda o scrcpy uma vez preso pra coletar a mensagem de erro. */
async function probeScrcpyFailure(
  bin: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<string> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd,
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    const append = (chunk: Buffer) => {
      out += chunk.toString("utf8");
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* já morreu */
      }
      resolve(out.trim().slice(-800));
    }, 4_000);
    child.on("exit", () => {
      clearTimeout(timer);
      resolve(out.trim().slice(-800));
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve(err.message);
    });
  });
}
