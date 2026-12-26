/**
 * Tipos compartilhados entre servidor e cliente.
 * Fica separado de `lib/adb.ts` porque aquele modulo importa `node:child_process`
 * e não pode ser puxado por um Client Component.
 */

export type DeviceState = "device" | "unauthorized" | "offline" | "connecting";

export interface Device {
  serial: string;
  state: DeviceState;
  model: string | null;
  /** true quando o serial e um endpoint ip:porta ou um serviço mDNS */
  wireless: boolean;
}

export interface MdnsService {
  instance: string;
  type: string;
  endpoint: string;
}

export interface MirrorOptions {
  /** limite de resolução do lado maior, em px. 0 = original */
  maxSize?: number;
  /** bitrate de vídeo, ex "8M" */
  bitrate?: string;
  fps?: number;
  /** desliga a tela do celular enquanto espelha */
  turnScreenOff?: boolean;
  /** mantem o celular acordado */
  stayAwake?: boolean;
  /** espelha sem áudio */
  noAudio?: boolean;
  /** janela sempre no topo */
  alwaysOnTop?: boolean;
  /** somente visualizar, sem controlar */
  viewOnly?: boolean;
  /**
   * Corta o vídeo no centro pra proporcao exata (ex: "9:16").
   * Celulares modernos (19.5:9 etc.) não são 9:16; sem o crop o OBS
   * captura a proporcao nativa e o enquadramento fica errado.
   */
  cropAspect?: "9:16";
  /** crop já resolvido pro scrcpy: width:height:x:y */
  crop?: string;
  /** largura da janela na tela (px). Padrão 9:16 cabe no monitor (~506). */
  windowWidth?: number;
  /** altura da janela na tela (px). Padrão 9:16 cabe no monitor (~900). */
  windowHeight?: number;
  /** janela sem barra de título (cuidado: sem ela fica difícil arrastar/fechar) */
  borderless?: boolean;
}

export type PairingPhase =
  | "waiting"
  | "pairing"
  | "connected"
  | "error"
  | "timeout"
  | "cancelled";

export interface PairingSession {
  id: string;
  qrDataUrl: string;
  phase: PairingPhase;
  message: string;
  startedAt: number;
  expiresAt: number;
  serial: string | null;
}

export interface ToolStatus {
  adb: { found: boolean; path: string | null; version: string | null };
  scrcpy: {
    found: boolean;
    path: string | null;
    version: string | null;
    /** true quando a versão e antiga demais pra falar com Android recente */
    tooOld: boolean;
  };
  /** saude da descoberta mDNS, sem ela o pareamento por QR não funciona */
  mdns: { ok: boolean; daemon: string | null; restarted: boolean; detail: string };
  platform: string;
}
