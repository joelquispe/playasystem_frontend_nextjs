/**
 * Cliente del agente local de impresión silenciosa (Windows caja).
 * - /print      → ESC/POS RAW (vale / ticket ingreso)
 * - /print-pdf  → PDF NubeFact boleta/factura (formato TICKET)
 */

export const PRINT_AGENT_URL = 'http://127.0.0.1:39128';

export interface PrintAgentHealth {
  ok: boolean;
  version?: number;
  endpoints?: string[];
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function getPrintAgentHealth(): Promise<PrintAgentHealth | null> {
  try {
    const res = await fetch(`${PRINT_AGENT_URL}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    return (await res.json()) as PrintAgentHealth;
  } catch {
    return null;
  }
}

export async function isPrintAgentOnline(): Promise<boolean> {
  const health = await getPrintAgentHealth();
  return !!health?.ok;
}

/** true solo si el agente vivo expone /print-pdf (versión >= 2). */
export async function isPrintAgentPdfReady(): Promise<boolean> {
  const health = await getPrintAgentHealth();
  if (!health?.ok) return false;
  if (Array.isArray(health.endpoints) && health.endpoints.includes('/print-pdf')) {
    return true;
  }
  // version 2+ siempre tiene PDF
  return (health.version ?? 0) >= 2;
}

async function parseAgentResponse(res: Response): Promise<{
  ok?: boolean;
  message?: string;
  printer?: string;
}> {
  try {
    return (await res.json()) as { ok?: boolean; message?: string; printer?: string };
  } catch {
    return {};
  }
}

/** Envía bytes ESC/POS al agente. */
export async function printViaAgent(bytes: Uint8Array): Promise<string> {
  const res = await fetch(`${PRINT_AGENT_URL}/print`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: bytesToBase64(bytes) }),
    signal: AbortSignal.timeout(20000),
  });

  const json = await parseAgentResponse(res);

  if (!res.ok || !json.ok) {
    throw new Error(
      json.message ||
        'No se pudo imprimir. ¿Está abierto el agente de impresión en la caja?',
    );
  }

  return json.printer || 'predeterminada';
}

/** Imprime un PDF remoto (URL NubeFact) vía el agente. */
export async function printPdfViaAgent(pdfUrl: string): Promise<string> {
  const res = await fetch(`${PRINT_AGENT_URL}/print-pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: pdfUrl }),
    signal: AbortSignal.timeout(90000),
  });

  const json = await parseAgentResponse(res);

  if (!res.ok || !json.ok) {
    throw new Error(
      json.message ||
        'No se pudo imprimir el PDF. ¿Está abierto el agente de impresión?',
    );
  }

  return json.printer || 'predeterminada';
}

/** Imprime un PDF ya descargado (base64) vía el agente — evita 404 de agentes viejos si se valida health antes. */
export async function printPdfBytesViaAgent(pdfBytes: Uint8Array): Promise<string> {
  const res = await fetch(`${PRINT_AGENT_URL}/print-pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: bytesToBase64(pdfBytes) }),
    signal: AbortSignal.timeout(90000),
  });

  const json = await parseAgentResponse(res);

  if (!res.ok || !json.ok) {
    throw new Error(
      json.message ||
        'No se pudo imprimir el PDF. Reinicia el agente (start.bat) con la versión nueva.',
    );
  }

  return json.printer || 'predeterminada';
}
