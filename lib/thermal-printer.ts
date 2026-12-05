/**
 * Silent thermal printing via Web Serial (Chrome / Edge).
 * Bypasses the Windows print dialog by sending raw ESC/POS bytes
 * to the POS-D TP 300 PRO (or any ESC/POS serial/USB-serial printer).
 *
 * First print in a browser profile may show Chrome's port picker once;
 * afterwards `navigator.serial.getPorts()` reuses the granted port silently.
 */

const BAUD_KEY = 'playarose.thermal.baudRate';
const DEFAULT_BAUD = 9600;

type SerialPortLike = SerialPort;

let openPort: SerialPortLike | null = null;
let openBaud = DEFAULT_BAUD;

function getSerial(): Serial | null {
  if (typeof navigator === 'undefined') return null;
  return navigator.serial ?? null;
}

export function isThermalPrinterSupported(): boolean {
  return !!getSerial();
}

export function getThermalBaudRate(): number {
  if (typeof window === 'undefined') return DEFAULT_BAUD;
  const raw = window.localStorage.getItem(BAUD_KEY);
  const n = raw ? Number(raw) : DEFAULT_BAUD;
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_BAUD;
}

export function setThermalBaudRate(baud: number): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(BAUD_KEY, String(baud));
}

async function ensurePort(requestIfNeeded: boolean): Promise<SerialPortLike> {
  const serial = getSerial();
  if (!serial) {
    throw new Error(
      'Este navegador no soporta impresión directa. Usa Chrome o Edge.',
    );
  }

  if (openPort) {
    try {
      // Probe: if already open, reuse
      if (openPort.readable || openPort.writable) {
        return openPort;
      }
    } catch {
      openPort = null;
    }
  }

  const existing = await serial.getPorts();
  let port = existing[0] ?? null;

  if (!port) {
    if (!requestIfNeeded) {
      throw new Error(
        'Impresora no conectada. Usa "Conectar impresora" una vez.',
      );
    }
    port = await serial.requestPort();
  }

  const baudRate = getThermalBaudRate();
  try {
    await port.open({ baudRate });
  } catch (err) {
    // Already open from a previous session in this page
    const msg = err instanceof Error ? err.message : String(err);
    if (!/already open/i.test(msg)) {
      throw err;
    }
  }

  openPort = port;
  openBaud = baudRate;
  return port;
}

/** User-gesture: pick / authorize the serial printer once. */
export async function connectThermalPrinter(): Promise<void> {
  const serial = getSerial();
  if (!serial) {
    throw new Error(
      'Este navegador no soporta impresión directa. Usa Chrome o Edge.',
    );
  }

  // Always show picker so the cashier can choose / re-pick the device
  const port = await serial.requestPort();
  if (openPort && openPort !== port) {
    try {
      await openPort.close();
    } catch {
      /* ignore */
    }
    openPort = null;
  }

  const baudRate = getThermalBaudRate();
  try {
    await port.open({ baudRate });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/already open/i.test(msg)) throw err;
  }
  openPort = port;
  openBaud = baudRate;
}

export async function disconnectThermalPrinter(): Promise<void> {
  if (!openPort) return;
  try {
    await openPort.close();
  } catch {
    /* ignore */
  }
  openPort = null;
}

export async function hasAuthorizedThermalPrinter(): Promise<boolean> {
  const serial = getSerial();
  if (!serial) return false;
  if (openPort) return true;
  const ports = await serial.getPorts();
  return ports.length > 0;
}

/** Send raw ESC/POS bytes. Silently reuses an authorized port when possible. */
export async function printEscPos(
  data: Uint8Array,
  options?: { requestPortIfNeeded?: boolean },
): Promise<void> {
  const requestIfNeeded = options?.requestPortIfNeeded !== false;
  const port = await ensurePort(requestIfNeeded);

  // Re-open if baud changed or port lost writable
  if (!port.writable) {
    try {
      await port.close();
    } catch {
      /* ignore */
    }
    openPort = null;
    const baudRate = getThermalBaudRate();
    await port.open({ baudRate });
    openPort = port;
    openBaud = baudRate;
  }

  if (openBaud !== getThermalBaudRate()) {
    try {
      await port.close();
    } catch {
      /* ignore */
    }
    const baudRate = getThermalBaudRate();
    await port.open({ baudRate });
    openPort = port;
    openBaud = baudRate;
  }

  const writable = port.writable;
  if (!writable) {
    throw new Error('No se pudo abrir el puerto de la impresora.');
  }

  const writer = writable.getWriter();
  try {
    await writer.write(data);
  } finally {
    writer.releaseLock();
  }
}
