/**
 * Minimal ESC/POS encoder for POS-D TP 300 PRO (80 mm).
 * Bytes are sent raw over Web Serial — no Windows print dialog.
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** Replace Spanish accents so CP437/plain ASCII printers stay readable. */
function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ñ/gi, (m) => (m === 'Ñ' ? 'N' : 'n'))
    .replace(/[^\x20-\x7E\n]/g, '?');
}

function concat(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function text(value: string): Uint8Array {
  return new TextEncoder().encode(normalizeText(value));
}

function cmd(...bytes: number[]): Uint8Array {
  return new Uint8Array(bytes);
}

export class EscPosBuilder {
  private parts: Uint8Array[] = [];

  initialize(): this {
    this.parts.push(cmd(ESC, 0x40)); // ESC @
    // Code page PC437 (default) — accents already stripped
    this.parts.push(cmd(ESC, 0x74, 0x00));
    return this;
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    this.parts.push(cmd(ESC, 0x61, n));
    return this;
  }

  bold(on: boolean): this {
    this.parts.push(cmd(ESC, 0x45, on ? 1 : 0));
    return this;
  }

  /** 0 = normal, 1 = double height, 2 = double width, 3 = both */
  size(mode: 0 | 1 | 2 | 3): this {
    const map = [0x00, 0x01, 0x10, 0x11];
    this.parts.push(cmd(GS, 0x21, map[mode]));
    return this;
  }

  line(value = ''): this {
    this.parts.push(text(value));
    this.parts.push(cmd(LF));
    return this;
  }

  separator(char = '-'): this {
    return this.line(char.repeat(32));
  }

  feed(lines = 1): this {
    for (let i = 0; i < lines; i++) this.parts.push(cmd(LF));
    return this;
  }

  /**
   * QR code (Model 2) — widely supported on ESC/POS thermal printers.
   * size: 1–16 (module size), typically 4–6 for 80 mm.
   */
  qr(data: string, size = 5): this {
    const bytes = new TextEncoder().encode(data);
    const storeLen = bytes.length + 3;
    const pL = storeLen & 0xff;
    const pH = (storeLen >> 8) & 0xff;

    // Select model 2
    this.parts.push(cmd(GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00));
    // Module size
    this.parts.push(cmd(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size));
    // Error correction level M
    this.parts.push(cmd(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31));
    // Store data
    this.parts.push(cmd(GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30));
    this.parts.push(bytes);
    // Print
    this.parts.push(cmd(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30));
    return this;
  }

  /** Partial cut (most 80 mm printers). */
  cut(): this {
    this.parts.push(cmd(GS, 0x56, 0x41, 0x00)); // GS V A 0
    return this;
  }

  encode(): Uint8Array {
    return concat(...this.parts);
  }
}
