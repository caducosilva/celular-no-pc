import { NextResponse } from "next/server";

import {
  AdbNotFoundError,
  connectViaMdns,
  disconnectDevice,
  listDevicesDeduped,
} from "@/lib/adb";

export const dynamic = "force-dynamic";

/** Reconecta em aparelhos já pareados, descobrindo as portas atuais por mDNS. */
export async function POST(request: Request) {
  try {
    let targetEndpoint: string | undefined;
    try {
      const body = (await request.json()) as { endpoint?: string };
      targetEndpoint = body?.endpoint;
    } catch {
      /* body vazio ok */
    }

    const { ok, endpoint, endpoints } = await connectViaMdns(targetEndpoint);
    const devices = await listDevicesDeduped();

    if (devices.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          endpoint,
          endpoints,
          error: endpoint
            ? `Achei o celular em ${endpoint}, mas a conexão foi recusada. Pareie de novo.`
            : "Nenhum celular encontrado na rede. Ligue a depuração sem fio e confira se os dois estão no mesmo Wi-Fi.",
        },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok, endpoint, endpoints, devices });
  } catch (err) {
    if (err instanceof AdbNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Falha ao conectar." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    let serial: string | undefined;
    try {
      const body = (await request.json()) as { serial?: string };
      serial = body?.serial;
    } catch {
      const { searchParams } = new URL(request.url);
      serial = searchParams.get("serial") || undefined;
    }

    const out = await disconnectDevice(serial);
    return NextResponse.json({ ok: true, serial: serial ?? null, output: out.trim() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Falha ao desconectar." },
      { status: 500 },
    );
  }
}
