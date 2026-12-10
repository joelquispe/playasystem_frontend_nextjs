/**
 * Minimal ESC/POS encoder for 80 mm ticket printers (TP 300 PRO / similares).
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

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

/**
 * Ancho útil Font A en 80 mm (~48 cols). Usamos 44 centrados para
 * ocupar casi todo el ancho con el mismo margen a izquierda y derecha.
 */
const SEPARATOR_COLS = 44;

export class EscPosBuilder {
  private parts: Uint8Array[] = [];
  private alignMode: 0 | 1 | 2 = 1;

  initialize(): this {
    this.parts.push(cmd(ESC, 0x40));
    this.parts.push(cmd(ESC, 0x74, 0x00));
    this.alignMode = 1;
    return this;
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    this.alignMode = n as 0 | 1 | 2;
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

  /**
   * Separador uniforme: siempre Font A normal + centrado.
   * Todas las líneas miden igual y el margen queda igual a ambos lados.
   */
  separator(char = '-'): this {
    this.parts.push(cmd(GS, 0x21, 0x00)); // tamaño normal (ignora doble ancho previo)
    this.parts.push(cmd(ESC, 0x45, 0x00)); // sin negrita
    this.parts.push(cmd(ESC, 0x61, 0x01)); // centrado → margen simétrico
    this.parts.push(text(char.repeat(SEPARATOR_COLS)));
    this.parts.push(cmd(LF));
    // Restaurar alineación del contenido del ticket
    this.parts.push(cmd(ESC, 0x61, this.alignMode));
    return this;
  }

  feed(lines = 1): this {
    for (let i = 0; i < lines; i++) this.parts.push(cmd(LF));
    return this;
  }

  qr(data: string, size = 5): this {
    const bytes = new TextEncoder().encode(data);
    const storeLen = bytes.length + 3;
    const pL = storeLen & 0xff;
    const pH = (storeLen >> 8) & 0xff;

    this.parts.push(cmd(GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00));
    this.parts.push(cmd(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size));
    this.parts.push(cmd(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31));
    this.parts.push(cmd(GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30));
    this.parts.push(bytes);
    this.parts.push(cmd(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30));
    return this;
  }

  cut(): this {
    this.parts.push(cmd(GS, 0x56, 0x41, 0x00));
    return this;
  }

  encode(): Uint8Array {
    return concat(...this.parts);
  }
}
