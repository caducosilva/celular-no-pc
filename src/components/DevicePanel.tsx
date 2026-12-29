"use client";

import { useState } from "react";

import StatusPill from "@/components/StatusPill";
import type { Device } from "@/lib/types";

const ROTULO_ESTADO: Record<Device["state"], string> = {
  device: "pronto",
  unauthorized: "não autorizado",
  offline: "offline",
  connecting: "conectando",
};

export default function DevicePanel({
  devices,
  selectedSerial,
  onSelectDevice,
  onRefresh,
}: {
  devices: Device[];
  selectedSerial: string | null;
  onSelectDevice: (serial: string) => void;
  onRefresh: () => void;
}) {
  const [ocupado, setOcupado] = useState<"connect" | "disconnect" | string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function conectar() {
    setOcupado("connect");
    setErro(null);
    try {
      const resposta = await fetch("/api/connect", { method: "POST" });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.error ?? "Não consegui conectar.");
      onRefresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não consegui conectar.");
    } finally {
      setOcupado(null);
    }
  }

  async function desconectar(serial?: string) {
    setOcupado(serial ?? "disconnect");
    setErro(null);
    try {
      await fetch("/api/connect", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serial }),
      });
      onRefresh();
    } finally {
      setOcupado(null);
    }
  }

  const prontos = devices.filter((d) => d.state === "device");
  const temMaisDeUm = prontos.length > 1;

  return (
    <section className="card p-5">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="card-titulo">Dispositivos Conectados</h2>
          {temMaisDeUm && (
            <p className="mt-0.5 text-xs text-[var(--texto-suave)]">
              Clique no celular que você deseja espelhar.
            </p>
          )}
        </div>
        <StatusPill tone={prontos.length > 0 ? "ok" : "idle"}>
          {devices.length === 0
            ? "nenhum"
            : `${devices.length} ${devices.length === 1 ? "aparelho" : "aparelhos"}`}
        </StatusPill>
      </header>

      {devices.length === 0 ? (
        <p className="mb-4 rounded-lg border border-dashed border-[var(--borda-forte)] px-4 py-6 text-center text-sm text-[var(--texto-fraco)]">
          Nenhum celular conectado. Conecte o cabo com depuração USB ou use Wi-Fi (Procurar na rede / Parear por QR).
        </p>
      ) : (
        <ul className="mb-4 space-y-2">
          {devices.map((device) => {
            const isPronto = device.state === "device";
            const isSelecionado = isPronto && selectedSerial === device.serial;

            return (
              <li
                key={device.serial}
                onClick={() => {
                  if (isPronto) onSelectDevice(device.serial);
                }}
                className={`group flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 transition-all ${
                  isSelecionado
                    ? "border-[var(--acento)] bg-[var(--acento-suave)] ring-2 ring-[var(--anel)]"
                    : isPronto
                      ? "cursor-pointer border-[var(--borda)] bg-[var(--superficie-2)] hover:border-[var(--borda-forte)] hover:bg-[var(--superficie)]"
                      : "border-[var(--borda)] bg-[var(--superficie-2)] opacity-70"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-8 w-8 flex-none items-center justify-center rounded-lg text-sm font-semibold transition-colors ${
                      isSelecionado
                        ? "bg-[var(--acento)] text-[var(--acento-texto)]"
                        : "bg-[var(--borda)] text-[var(--texto-suave)]"
                    }`}
                  >
                    {isSelecionado ? "✓" : device.wireless ? "📶" : "🔌"}
                  </div>

                  <div className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--texto)]">
                        {device.model ?? "Android"}
                      </span>
                      {isSelecionado && (
                        <span className="rounded bg-[var(--acento)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--acento-texto)]">
                          Espelhar Este
                        </span>
                      )}
                    </div>
                    <span className="truncate text-xs text-[var(--texto-fraco)]">{device.serial}</span>
                  </div>
                </div>

                <div className="flex flex-none items-center gap-2">
                  <span className="pill text-xs">
                    {device.wireless ? "Wi-Fi" : "USB"}
                  </span>
                  <StatusPill tone={isPronto ? "ok" : "bad"}>
                    {ROTULO_ESTADO[device.state]}
                  </StatusPill>

                  {device.wireless && (
                    <button
                      type="button"
                      title="Desconectar este Wi-Fi"
                      disabled={ocupado !== null}
                      onClick={(e) => {
                        e.stopPropagation();
                        desconectar(device.serial);
                      }}
                      className="ml-1 rounded-md p-1.5 text-xs text-[var(--texto-fraco)] hover:bg-[var(--perigo-suave)] hover:text-[var(--perigo)] transition-colors"
                    >
                      {ocupado === device.serial ? "..." : "Desconectar"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {erro && <p className="aviso aviso-erro mb-4">{erro}</p>}

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={conectar} disabled={ocupado !== null}>
          {ocupado === "connect" ? "Procurando na rede..." : "Procurar na rede (Wi-Fi)"}
        </button>
        <button
          className="btn btn-danger"
          onClick={() => desconectar()}
          disabled={ocupado !== null || devices.length === 0}
        >
          {ocupado === "disconnect" ? "Desconectando..." : "Desconectar todos"}
        </button>
      </div>
    </section>
  );
}
