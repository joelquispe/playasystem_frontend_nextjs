import { Ticket } from '@/types/api';
import {
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_LABELS,
  RECEIPT_TYPE_LABELS,
} from '@/lib/constants';
import { formatMinutesHHMM } from '@/lib/datetime';
import { generateQrSvg } from '@/lib/qr';
import dayjs from 'dayjs';

/**
 * Impresión de tickets 80 mm vía driver de Windows (impresora ticketera USB).
 *
 * La ticketera típica (TP 300 PRO / similares) se instala como impresora del
 * sistema, NO como puerto COM. Web Serial solo ve COM1/etc. y por eso
 * “conectaba” pero no imprimía nada en el papel.
 *
 * Flujo: HTML 80 mm → window.print() → driver de la ticketera.
 * Para saltar el diálogo de Windows en la caja: accesorio de Chrome con
 *   --kiosk-printing
 * y dejar la ticketera como impresora predeterminada.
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
    padding: 2mm 4mm 6mm;
    width: 80mm;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .divider {
    border: 0;
    border-top: 1px dashed #000;
    margin: 4px 0;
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
  .row .value { font-weight: 700; text-align: right; }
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

function brandHeader(): string {
  return `
  <div class="center">
    <div class="brand">Playa ROSE</div>
    <div class="small">Jirón Apurimac 378, Cercado de Lima.</div>
    <div class="small">Telf.: 994221608</div>
  </div>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Ticket de ingreso — preview + impresión. */
export function buildTicketReceiptBody(ticket: Ticket): string {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const amount = parseFloat(ticket.rateAmount).toFixed(2);
  const entryTime = dayjs(ticket.entryTime);
  const qrSvg = generateQrSvg(ticket.ticketCode);

  return `
  ${brandHeader()}

  <hr class="divider" />

  <div class="center">
    <div class="title">TICKET DE INGRESO</div>
    <div class="plate">${escapeHtml(ticket.plate)}</div>
    <div class="small" style="margin-top:3px">
      Ingreso: ${entryTime.format('DD/MM/YYYY')} - ${entryTime.format('HH:mm:ss')}
    </div>
    <div class="amount">s/. ${amount} - ${escapeHtml(rateLabel)}</div>
    ${
      ticket.vehicleType
        ? `<div class="small" style="color:#444">${escapeHtml(ticket.vehicleType.name)}</div>`
        : ''
    }
  </div>

  <hr class="divider" />

  <div class="center qr" style="margin:4px 0">
    ${qrSvg}
    <div class="code">${escapeHtml(ticket.ticketCode)}</div>
  </div>

  <hr class="divider" />

  <div class="small">
    <strong>Horario:</strong> Lun-Vie 07:30am-10:00pm · Sáb 08:30-10:00pm · Dom 09:00am-09:00pm.<br/>
    Tolerancia: 5 min. pasada la hora.
  </div>

  <hr class="divider" />

  <div class="small">
    <strong>Condiciones</strong>
    <ul>
      <li>Cuide y conserve su ticket, ya que acredita el ingreso de su vehículo y la salida del mismo.</li>
      <li>Indicar si desea boleta o Factura.</li>
      <li>El cliente responderá por los daños ocasionados a la playa de estacionamiento, a terceros y/o a sus bienes.</li>
    </ul>
  </div>`;
}

/** Comprobante de cobro. */
export function buildPaymentReceiptBody(ticket: Ticket): string {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const paymentLabel = ticket.paymentMethod
    ? (PAYMENT_METHOD_LABELS[ticket.paymentMethod] ?? ticket.paymentMethod)
    : '—';
  const receiptLabel = ticket.receiptType
    ? (RECEIPT_TYPE_LABELS[ticket.receiptType] ?? ticket.receiptType)
    : '—';
  const entryTime = dayjs(ticket.entryTime);
  const exitTime = ticket.exitTime ? dayjs(ticket.exitTime) : null;
  const discount = parseFloat(ticket.discount || '0');
  const totalAmount = parseFloat(ticket.totalAmount || '0').toFixed(2);
  const finalAmount = parseFloat(ticket.finalAmount || '0').toFixed(2);
  const duration =
    ticket.totalMinutes != null ? formatMinutesHHMM(ticket.totalMinutes) : '—';
  const qrSvg = generateQrSvg(ticket.ticketCode);
  const cashier =
    ticket.cashier?.fullName ?? ticket.cashier?.username ?? '—';

  const customerLines: string[] = [];
  if (ticket.customerDni) {
    customerLines.push(
      `<div class="row"><span class="label">DNI</span><span class="value">${escapeHtml(ticket.customerDni)}</span></div>`,
    );
  }
  if (ticket.customerRuc) {
    customerLines.push(
      `<div class="row"><span class="label">RUC</span><span class="value">${escapeHtml(ticket.customerRuc)}</span></div>`,
    );
  }
  if (ticket.customerBusinessName) {
    customerLines.push(
      `<div class="row"><span class="label">Cliente</span><span class="value">${escapeHtml(ticket.customerBusinessName)}</span></div>`,
    );
  }

  return `
  ${brandHeader()}

  <hr class="divider" />

  <div class="center">
    <div class="title">COMPROBANTE DE COBRO</div>
    <div class="plate">${escapeHtml(ticket.plate)}</div>
    ${
      ticket.vehicleType
        ? `<div class="small" style="color:#444">${escapeHtml(ticket.vehicleType.name)}</div>`
        : ''
    }
  </div>

  <hr class="divider" />

  <div class="row"><span class="label">Ingreso</span><span class="value">${entryTime.format('DD/MM/YYYY HH:mm:ss')}</span></div>
  <div class="row"><span class="label">Salida</span><span class="value">${exitTime ? exitTime.format('DD/MM/YYYY HH:mm:ss') : '—'}</span></div>
  <div class="row"><span class="label">Tiempo</span><span class="value">${duration}</span></div>
  <div class="row"><span class="label">Tarifa</span><span class="value">${escapeHtml(rateLabel)}</span></div>
  <div class="row"><span class="label">Monto</span><span class="value">s/. ${totalAmount}</span></div>
  ${
    discount > 0
      ? `<div class="row"><span class="label">Descuento</span><span class="value">- s/. ${discount.toFixed(2)}</span></div>`
      : ''
  }
  <div class="row"><span class="label">Medio de pago</span><span class="value">${escapeHtml(paymentLabel)}</span></div>
  <div class="row"><span class="label">Comprobante</span><span class="value">${escapeHtml(receiptLabel)}</span></div>
  ${
    ticket.receiptNumber
      ? `<div class="row"><span class="label">N° doc.</span><span class="value">${escapeHtml(ticket.receiptNumber)}</span></div>`
      : ''
  }
  <div class="row"><span class="label">Cajero</span><span class="value">${escapeHtml(cashier)}</span></div>

  ${customerLines.length ? `<hr class="divider" />${customerLines.join('')}` : ''}

  <hr class="divider" />

  <div class="center">
    <div class="small">TOTAL PAGADO</div>
    <div class="total">s/. ${finalAmount}</div>
  </div>

  <hr class="divider" />

  <div class="center qr" style="margin:4px 0">
    ${qrSvg}
    <div class="code">${escapeHtml(ticket.ticketCode)}</div>
  </div>

  <div class="center small" style="margin-top:4px">¡Gracias por su preferencia!</div>`;
}

function buildPrintDocument(title: string, bodyHtml: string, ticketCode: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} ${escapeHtml(ticketCode)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  ${bodyHtml}
  <script>
    window.onload = function () {
      window.focus();
      setTimeout(function () {
        window.print();
      }, 50);
    };
    window.onafterprint = function () {
      window.close();
    };
  <\/script>
</body>
</html>`;
}

function openPrintWindow(html: string): void {
  const win = window.open('', '_blank', 'width=320,height=640');
  if (!win) {
    console.warn('No se pudo abrir la ventana de impresión (¿popup bloqueado?)');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

/** Imprime ticket de ingreso por el driver de Windows. */
export function printTicketDirectly(ticket: Ticket): void {
  openPrintWindow(
    buildPrintDocument(
      'Ticket de ingreso',
      buildTicketReceiptBody(ticket),
      ticket.ticketCode,
    ),
  );
}

export const printEntryTicket = printTicketDirectly;

/** Imprime comprobante de cobro por el driver de Windows. */
export function printPaymentReceipt(ticket: Ticket): void {
  openPrintWindow(
    buildPrintDocument(
      'Comprobante de cobro',
      buildPaymentReceiptBody(ticket),
      ticket.ticketCode,
    ),
  );
}

export function buildTicketPrintDocument(ticket: Ticket): string {
  return buildPrintDocument(
    'Ticket de ingreso',
    buildTicketReceiptBody(ticket),
    ticket.ticketCode,
  );
}
