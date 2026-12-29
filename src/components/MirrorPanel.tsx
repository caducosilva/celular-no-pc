"use client";

import { useState } from "react";

import { comandoInstalar } from "@/lib/instalacao";
import type { Device, MirrorOptions } from "@/lib/types";

const OPCOES: { chave: keyof MirrorOptions; rotulo: string; ajuda: string }[] = [
  {
    chave: "borderless",
    rotulo: "Janela sem borda",
    ajuda: "captura limpa no OBS, sem barra de título",
  },
  {
    chave: "turnScreenOff",
    rotulo: "Desligar a tela do celular",
    ajuda: "economiza bateria enquanto você usa pelo PC",
  },
  {
    chave: "stayAwake",
    rotulo: "Manter o celular acordado",
    ajuda: "impede que a sessão caia por inatividade",
  },
  { chave: "noAudio", rotulo: "Sem áudio", ajuda: "espelha só o vídeo" },
  {
    chave: "alwaysOnTop",
    rotulo: "Janela sempre no topo",
    ajuda: "fica sobre as outras janelas",
  },
  {
    chave: "viewOnly",
    rotulo: "Somente visualizar",
    ajuda: "desliga o controle por teclado e mouse",
  },
];

/** Resolução nativa do aparelho: sem crop, sem forçar fps/bitrate/tamanho. */
const DEFAULTS: MirrorOptions = {
  stayAwake: true,
};

export default function MirrorPanel({
  device,
  readyDevices = [],
  onSelectDevice,
  scrcpyOk,
  plataforma,
}: {
  device: Device | null;
  readyDevices?: Device[];
  onSelectDevice?: (serial: string) => void;
  scrcpyOk: boolean;
  /** vem do /api/status; define o comando de instalação sugerido */
  plataforma?: string;
}) {
  const [options, setOptions] = useState<MirrorOptions>(DEFAULTS);
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const alternar = (chave: keyof MirrorOptions) =>
    setOptions((atual) => ({ ...atual, [chave]: !atual[chave] }));

  async function espelhar() {
    setEnviando(true);
    setErro(null);
    setMensagem(null);
    try {
      const resposta = await fetch("/api/mirror", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...options, serial: device?.serial }),
      });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.error ?? "Falha ao abrir o espelhamento.");
      setMensagem(
        `Janela do scrcpy aberta para ${device?.model ?? "o celular"}. Feche a janela para encerrar.`,
      );
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao abrir o espelhamento.");
    } finally {
      setEnviando(false);
    }
  }

  const bloqueado = !device || !scrcpyOk;
  const temVarios = readyDevices.length > 1;

  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="card-titulo">Espelhar Tela</h2>
        {device && (
          <span className="pill text-xs font-semibold">
            {device.wireless ? "📶 Wi-Fi" : "🔌 USB"}: {device.model ?? "Android"}
          </span>
        )}
      </div>

      {/* Seletor quando houver mais de um celular pronto */}
      {temVarios && (
        <div className="mb-5 rounded-xl border border-[var(--borda)] bg-[var(--superficie-2)] p-3">
          <label className="mb-1.5 block text-xs font-semibold text-[var(--texto-suave)]">
            Celular para espelhar agora:
          </label>
          <div className="flex flex-wrap gap-2">
            {readyDevices.map((d) => {
              const isAtivo = d.serial === device?.serial;
              return (
                <button
                  key={d.serial}
                  type="button"
                  onClick={() => onSelectDevice?.(d.serial)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    isAtivo
                      ? "bg-[var(--acento)] text-[var(--acento-texto)] shadow-sm"
                      : "border border-[var(--borda-forte)] bg-[var(--superficie)] text-[var(--texto)] hover:bg-[var(--superficie-2)]"
                  }`}
                >
                  <span>{d.wireless ? "📶" : "🔌"}</span>
                  <span className="font-semibold">{d.model ?? "Celular"}</span>
                  <span className="opacity-75 text-[10px]">({d.wireless ? "Wi-Fi" : "USB"})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="mb-5 text-sm text-[var(--texto-fraco)]">
        A imagem sai na resolução do próprio celular.
      </p>

      <div className="mb-5 space-y-0.5">
        {OPCOES.map((opcao) => (
          <label key={opcao.chave} className="option-row">
            <input
              type="checkbox"
              checked={Boolean(options[opcao.chave])}
              onChange={() => alternar(opcao.chave)}
            />
            <span className="flex flex-col">
              <span className="text-sm leading-snug">{opcao.rotulo}</span>
              <span className="text-xs text-[var(--texto-fraco)]">{opcao.ajuda}</span>
            </span>
          </label>
        ))}
      </div>

      {mensagem && <p className="aviso aviso-ok mb-4">{mensagem}</p>}
      {erro && <p className="aviso aviso-erro mb-4">{erro}</p>}

      <button className="btn btn-primary w-full" onClick={espelhar} disabled={bloqueado || enviando}>
        {enviando
          ? "Abrindo..."
          : device
            ? `Espelhar ${device.model ?? "celular"} (${device.wireless ? "Wi-Fi" : "USB"})`
            : "Abrir espelhamento"}
      </button>

      {!scrcpyOk && (
        <p className="mt-3 text-center text-xs text-[var(--texto-fraco)]">
          scrcpy não encontrado, instale com <code>{comandoInstalar(plataforma, "scrcpy")}</code>
        </p>
      )}
      {scrcpyOk && !device && (
        <p className="mt-3 text-center text-xs text-[var(--texto-fraco)]">
          Conecte ou pareie um celular primeiro.
        </p>
      )}
    </section>
  );
}
