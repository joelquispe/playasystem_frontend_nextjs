/**
 * Cliente del agente local de impresión silenciosa (Windows caja).
 * El agente escucha en 127.0.0.1:39128 y manda ESC/POS RAW a la
 * impresora predeterminada sin diálogo de Chrome/Windows.
 */

export const PRINT_AGENT_URL = 'http://127.0.0.1:39128';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function isPrintAgentOnline(): Promise<boolean> {
  try {
    const res = await fetch(`${PRINT_AGENT_URL}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { ok?: boolean };
    return !!json.ok;
  } catch {
    return false;
  }
}

/** Envía bytes ESC/POS al agente. Lanza si el agente no está o falla la impresión. */
export async function printViaAgent(bytes: Uint8Array): Promise<string> {
  const res = await fetch(`${PRINT_AGENT_URL}/print`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: bytesToBase64(bytes) }),
    signal: AbortSignal.timeout(20000),
  });

  let json: { ok?: boolean; message?: string; printer?: string } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch {
    /* ignore */
  }

  if (!res.ok || !json.ok) {
    throw new Error(
      json.message ||
        'No se pudo imprimir. ¿Está abierto el agente de impresión en la caja?',
    );
  }

  return json.printer || 'predeterminada';
}
