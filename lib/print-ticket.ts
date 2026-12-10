import { Ticket } from '@/types/api';
import {
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_LABELS,
} from '@/lib/constants';
import { formatMinutesHHMM } from '@/lib/datetime';
import { EscPosBuilder } from '@/lib/escpos';
import {
  isPrintAgentOnline,
  isPrintAgentPdfReady,
  printPdfBytesViaAgent,
  printViaAgent,
} from '@/lib/print-agent';
import { generateQrSvg } from '@/lib/qr';
import { ticketsService } from '@/services/tickets.service';
import dayjs from 'dayjs';
import { message } from 'antd';

/**
 * Impresión de tickets / comprobantes.
 * - Ingreso / vale: ESC/POS (agente) o HTML 80 mm (Windows)
 * - Boleta / factura: PDF oficial NubeFact (nunca el layout custom)
 */

const PRINT_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: 80mm;
    max-width: 80mm;
    margin: 0 auto;
    background: #fff;
    color: #000;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  body {
    font-family: 'Courier New', Courier, monospace;
    font-size: 12px;
    line-height: 1.35;
    padding: 2mm 4mm 8mm;
    width: 80mm;
  }
  .center { text-align: center; }
  .left { text-align: left; }
  .bold { font-weight: 700; }
  .divider {
    border: 0;
    border-top: 1px dashed #000;
    margin: 6px 0;
    width: 100%;
    display: block;
  }
  /* Misma idea que ESC/POS: línea de guiones centrada, margen igual a ambos lados */
  .sep {
    display: block;
    text-align: center;
    font-size: 11px;
    letter-spacing: 0;
    line-height: 1;
    margin: 6px 0;
    white-space: nowrap;
    overflow: hidden;
  }
  .small { font-size: 10px; }
  .brand { font-size: 17px; font-weight: 900; letter-spacing: 1px; }
  .title { font-size: 14px; font-weight: 900; letter-spacing: 1px; }
  .plate { font-size: 18px; font-weight: 900; letter-spacing: 4px; margin-top: 2px; }
  .amount { font-size: 12px; font-weight: 700; margin-top: 1px; }
  .total { font-size: 16px; font-weight: 900; margin-top: 4px; }
  .code { font-size: 10px; font-weight: 700; letter-spacing: 1px; margin-top: 2px; }
  .row { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
  .row .label { color: #333; }
  .row .value { font-weight: 700; text-align: right; word-break: break-word; }
  ul { list-style: none; padding-left: 0; margin-top: 2px; }
  li { margin-bottom: 2px; }
  li::before { content: "- "; }
  .qr svg {
    display: block;
    margin: 0 auto;
    width: 28mm;
    height: 28mm;
  }
  @page {
    size: 80mm auto;
    margin: 0;
  }
  @media print {
    html, body {
      width: 80mm;
      margin: 0;
      padding: 0;
    }
    body {
      padding: 2mm 4mm 8mm;
    }
  }
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function brandHeaderHtml(): string {
  return `
  <div class="center">
    <div class="brand">Playa ROSE</div>
    <div class="small">Jirón Apurimac 378, Cercado de Lima.</div>
    <div class="small">Telf.: 994221608</div>
  </div>`;
}

/** Separador HTML uniforme (mismo ancho / margen en ambos lados). */
function sepHtml(): string {
  return `<div class="sep">${'-'.repeat(44)}</div>`;
}

function openPrintWindow(title: string, bodyHtml: string): void {
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  ${bodyHtml}
  <script>
    window.onload = function () {
      window.focus();
      setTimeout(function () { window.print(); }, 80);
    };
    window.onafterprint = function () { window.close(); };
  <\/script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=360,height=720');
  if (!win) {
    message.error('Permite ventanas emergentes para imprimir el ticket');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

/** Preview / fallback HTML — ticket de ingreso. */
export function buildTicketReceiptBody(ticket: Ticket): string {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const amount = parseFloat(ticket.rateAmount).toFixed(2);
  const entryTime = dayjs(ticket.entryTime);
  const qrSvg = generateQrSvg(ticket.ticketCode);

  return `
  ${brandHeaderHtml()}
  ${sepHtml()}
  <div class="center">
    <div class="title">TICKET DE INGRESO</div>
    <div class="plate">${escapeHtml(ticket.plate)}</div>
    <div class="small" style="margin-top:3px">
      Ingreso: ${entryTime.format('DD/MM/YYYY')} - ${entryTime.format('HH:mm:ss')}
    </div>
    <div class="amount">s/. ${amount} - ${escapeHtml(rateLabel)}</div>
    ${
      ticket.vehicleType?.name
        ? `<div class="small" style="color:#444">${escapeHtml(ticket.vehicleType.name)}</div>`
        : ''
    }
  </div>
  ${sepHtml()}
  <div class="center qr" style="margin:4px 0">
    ${qrSvg}
    <div class="code">${escapeHtml(ticket.ticketCode)}</div>
  </div>
  ${sepHtml()}
  <div class="left small">
    <strong>Horario:</strong> Lun-Vie 07:30am-10:00pm · Sáb 08:30-10:00pm · Dom 09:00am-09:00pm.<br/>
    Tolerancia: 5 min. pasada la hora.
  </div>
  ${sepHtml()}
  <div class="left small">
    <strong>Condiciones</strong>
    <ul>
      <li>Cuide y conserve su ticket, ya que acredita el ingreso de su vehículo y la salida del mismo.</li>
      <li>Indicar si desea boleta o Factura.</li>
      <li>El cliente responderá por los daños ocasionados a la playa de estacionamiento, a terceros y/o a sus bienes.</li>
    </ul>
  </div>`;
}

function buildValeHtmlBody(ticket: Ticket): string {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const paymentLabel = ticket.paymentMethod
    ? (PAYMENT_METHOD_LABELS[ticket.paymentMethod] ?? ticket.paymentMethod)
    : '—';
  const entryTime = dayjs(ticket.entryTime);
  const exitTime = ticket.exitTime ? dayjs(ticket.exitTime) : null;
  const discount = parseFloat(ticket.discount || '0');
  const finalAmount = parseFloat(ticket.finalAmount || '0').toFixed(2);
  const duration =
    ticket.totalMinutes != null ? formatMinutesHHMM(ticket.totalMinutes) : '—';
  const cashier =
    ticket.cashier?.fullName ?? ticket.cashier?.username ?? '—';
  const qrSvg = generateQrSvg(ticket.ticketCode);

  return `
  ${brandHeaderHtml()}
  ${sepHtml()}
  <div class="center">
    <div class="title">VALE</div>
    <div class="plate">${escapeHtml(ticket.plate)}</div>
    ${
      ticket.vehicleType?.name
        ? `<div class="small">${escapeHtml(ticket.vehicleType.name)}</div>`
        : ''
    }
  </div>
  ${sepHtml()}
  <div class="row"><span class="label">Código</span><span class="value">${escapeHtml(ticket.ticketCode)}</span></div>
  <div class="row"><span class="label">Ingreso</span><span class="value">${entryTime.format('DD/MM/YYYY HH:mm:ss')}</span></div>
  <div class="row"><span class="label">Salida</span><span class="value">${exitTime ? exitTime.format('DD/MM/YYYY HH:mm:ss') : '—'}</span></div>
  <div class="row"><span class="label">Tiempo</span><span class="value">${duration}</span></div>
  <div class="row"><span class="label">Tarifa</span><span class="value">${escapeHtml(rateLabel)}</span></div>
  ${
    discount > 0
      ? `<div class="row"><span class="label">Descuento</span><span class="value">- s/. ${discount.toFixed(2)}</span></div>`
      : ''
  }
  <div class="row"><span class="label">Pago</span><span class="value">${escapeHtml(paymentLabel)}</span></div>
  <div class="row"><span class="label">Cajero</span><span class="value">${escapeHtml(cashier)}</span></div>
  ${sepHtml()}
  <div class="center">
    <div class="small">TOTAL</div>
    <div class="total">s/. ${finalAmount}</div>
    <div class="bold" style="margin-top:6px">*** PAGADO ***</div>
  </div>
  ${sepHtml()}
  <div class="center qr">
    ${qrSvg}
    <div class="code">${escapeHtml(ticket.ticketCode)}</div>
  </div>`;
}

export function buildTicketPrintDocument(ticket: Ticket): string {
  return `<!DOCTYPE html><html><head><style>${PRINT_STYLES}</style></head><body>${buildTicketReceiptBody(ticket)}</body></html>`;
}

/* ── ESC/POS (agente silencioso) ───────────────────────────────────────── */

function buildEntryEscPos(ticket: Ticket): Uint8Array {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const amount = parseFloat(ticket.rateAmount).toFixed(2);
  const entryTime = dayjs(ticket.entryTime);

  const b = new EscPosBuilder();
  b.initialize()
    .align('center')
    .bold(true)
    .size(3)
    .line('Playa ROSE')
    .size(0)
    .bold(false)
    .line('Jiron Apurimac 378, Cercado de Lima.')
    .line('Telf.: 994221608')
    .separator()
    .align('center')
    .bold(true)
    .size(1)
    .line('TICKET DE INGRESO')
    .size(3)
    .line(ticket.plate)
    .size(0)
    .bold(false)
    .line(
      `Ingreso: ${entryTime.format('DD/MM/YYYY')} - ${entryTime.format('HH:mm:ss')}`,
    )
    .bold(true)
    .line(`s/. ${amount} - ${rateLabel}`)
    .bold(false);

  if (ticket.vehicleType?.name) {
    b.line(ticket.vehicleType.name);
  }

  b.separator()
    .align('center')
    .qr(ticket.ticketCode, 5)
    .feed(1)
    .bold(true)
    .line(ticket.ticketCode)
    .bold(false)
    .separator()
    .align('left')
    .line('Horario: Lun-Vie 07:30am-10:00pm')
    .line('Sab 08:30-10:00pm · Dom 09:00am-09:00pm.')
    .line('Tolerancia: 5 min. pasada la hora.')
    .separator()
    .align('left')
    .bold(true)
    .line('Condiciones')
    .bold(false)
    .line('- Conserve su ticket: acredita ingreso y salida.')
    .line('- Indicar si desea boleta o Factura.')
    .line('- El cliente responde por danos a la playa,')
    .line('  terceros y/o sus bienes.')
    .feed(2)
    .cut();

  return b.encode();
}

function buildValeEscPos(ticket: Ticket): Uint8Array {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const paymentLabel = ticket.paymentMethod
    ? (PAYMENT_METHOD_LABELS[ticket.paymentMethod] ?? ticket.paymentMethod)
    : '-';
  const entryTime = dayjs(ticket.entryTime);
  const exitTime = ticket.exitTime ? dayjs(ticket.exitTime) : null;
  const discount = parseFloat(ticket.discount || '0');
  const finalAmount = parseFloat(ticket.finalAmount || '0').toFixed(2);
  const duration =
    ticket.totalMinutes != null ? formatMinutesHHMM(ticket.totalMinutes) : '-';
  const cashier =
    ticket.cashier?.fullName ?? ticket.cashier?.username ?? '-';

  const b = new EscPosBuilder();
  b.initialize()
    .align('center')
    .bold(true)
    .size(3)
    .line('Playa ROSE')
    .size(0)
    .bold(false)
    .line('Jiron Apurimac 378, Cercado de Lima.')
    .line('Telf.: 994221608')
    .separator()
    .bold(true)
    .size(1)
    .line('VALE')
    .size(3)
    .line(ticket.plate)
    .size(0)
    .bold(false);

  if (ticket.vehicleType?.name) {
    b.line(ticket.vehicleType.name);
  }

  b.separator().align('left');
  b.line(`Codigo  : ${ticket.ticketCode}`);
  b.line(`Ingreso : ${entryTime.format('DD/MM/YYYY HH:mm:ss')}`);
  b.line(
    `Salida  : ${exitTime ? exitTime.format('DD/MM/YYYY HH:mm:ss') : '-'}`,
  );
  b.line(`Tiempo  : ${duration}`);
  b.line(`Tarifa  : ${rateLabel}`);
  if (discount > 0) {
    b.line(`Dto.    : - s/. ${discount.toFixed(2)}`);
  }
  b.line(`Pago    : ${paymentLabel}`);
  b.line(`Cajero  : ${cashier}`);

  b.separator()
    .align('center')
    .line('TOTAL')
    .bold(true)
    .size(3)
    .line(`s/. ${finalAmount}`)
    .size(0)
    .bold(false)
    .separator()
    .line('*** PAGADO ***')
    .feed(1)
    .qr(ticket.ticketCode, 4)
    .feed(1)
    .line(ticket.ticketCode)
    .feed(2)
    .cut();

  return b.encode();
}

/**
 * Intenta agente silencioso; si no está activo (o falla),
 * abre el diálogo de Windows con layout 80 mm.
 */
async function printWithFallback(
  bytes: Uint8Array,
  htmlBody: string,
  title: string,
): Promise<void> {
  const online = await isPrintAgentOnline();
  if (online) {
    try {
      await printViaAgent(bytes);
      return;
    } catch {
      message.warning(
        'El agente no pudo imprimir. Se abre el diálogo de Windows.',
      );
    }
  }

  openPrintWindow(title, htmlBody);
}

/**
 * Imprime un PDF en el diálogo de Windows sin popup:
 * iframe oculto en la misma página (evita bloqueo tras await del cobro).
 */
function printPdfBlobViaIframe(blob: Blob): void {
  const pdfBlob =
    blob.type === 'application/pdf'
      ? blob
      : new Blob([blob], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(pdfBlob);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', 'Impresión NubeFact');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.src = blobUrl;
  document.body.appendChild(iframe);

  const cleanup = () => {
    try {
      iframe.remove();
    } catch {
      /* ignore */
    }
    URL.revokeObjectURL(blobUrl);
  };

  iframe.onload = () => {
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        message.error('No se pudo abrir el diálogo de impresión del PDF');
      }
      // Dejar tiempo al diálogo / spooler
      setTimeout(cleanup, 60_000);
    }, 700);
  };
}

async function loadNubefactPdfBytes(ticketId: string): Promise<Uint8Array> {
  const blob = await ticketsService.getNubefactPdfBlob(ticketId);
  if (!blob || blob.size < 100) {
    throw new Error('PDF vacío');
  }
  if (blob.type.includes('json')) {
    const text = await blob.text();
    throw new Error(text || 'Error al obtener PDF');
  }
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 5) {
    throw new Error('PDF inválido');
  }
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== '%PDF') {
    throw new Error('La API no devolvió un PDF de NubeFact');
  }
  return bytes;
}

/**
 * Boleta / factura = PDF oficial NubeFact (venta electrónica).
 * 1) Si el agente v2+ está activo → PDF silencioso (bytes vía API)
 * 2) Si no → diálogo de Windows con iframe (sin popup)
 */
async function printNubefactReceipt(
  ticket: Ticket,
  kind: 'boleta' | 'factura',
): Promise<void> {
  const pdfUrl = ticket.nubefactPdfUrl?.trim();
  if (!pdfUrl) {
    message.error(
      `No hay PDF de ${kind} (NubeFact). El cobro sí se guardó; revisa la emisión SUNAT.`,
    );
    throw new Error(`Sin PDF NubeFact para ${kind}`);
  }

  let pdfBytes: Uint8Array;
  try {
    pdfBytes = await loadNubefactPdfBytes(ticket.id);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error desconocido';
    message.warning({
      content: `No se pudo cargar el PDF (${msg}). Se abre el enlace de NubeFact.`,
      duration: 6,
    });
    window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    return;
  }

  const pdfReady = await isPrintAgentPdfReady();
  if (pdfReady) {
    try {
      await printPdfBytesViaAgent(pdfBytes);
      return;
    } catch {
      message.warning(
        'El agente no pudo imprimir el PDF. Se abre el diálogo de Windows.',
      );
    }
  }

  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  printPdfBlobViaIframe(new Blob([copy], { type: 'application/pdf' }));
}

/** Ticket de ingreso. */
export async function printTicketDirectly(ticket: Ticket): Promise<void> {
  await printWithFallback(
    buildEntryEscPos(ticket),
    buildTicketReceiptBody(ticket),
    `Ticket ${ticket.ticketCode}`,
  );
}

export const printEntryTicket = printTicketDirectly;

/** Tras cobrar + Imprimir (vale / boleta / factura). */
export async function printPaymentReceipt(ticket: Ticket): Promise<void> {
  const type = ticket.receiptType || 'vale';

  if (type === 'boleta' || type === 'factura') {
    await printNubefactReceipt(ticket, type);
    return;
  }

  await printWithFallback(
    buildValeEscPos(ticket),
    buildValeHtmlBody(ticket),
    `Vale ${ticket.ticketCode}`,
  );
}
