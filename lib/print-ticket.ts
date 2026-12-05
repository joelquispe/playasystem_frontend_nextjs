import { Ticket } from '@/types/api';
import {
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_LABELS,
  RECEIPT_TYPE_LABELS,
} from '@/lib/constants';
import { formatMinutesHHMM } from '@/lib/datetime';
import { EscPosBuilder } from '@/lib/escpos';
import { printViaAgent } from '@/lib/print-agent';
import { generateQrSvg } from '@/lib/qr';
import dayjs from 'dayjs';
import { message } from 'antd';

/**
 * Impresión silenciosa de tickets 80 mm.
 *
 * Chrome NO puede saltarse el diálogo de Windows por seguridad.
 * Por eso se envía ESC/POS al agente local (playasystem_print_agent)
 * que imprime RAW a la impresora predeterminada sin modal.
 */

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

function buildPaymentEscPos(ticket: Ticket): Uint8Array {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const paymentLabel = ticket.paymentMethod
    ? (PAYMENT_METHOD_LABELS[ticket.paymentMethod] ?? ticket.paymentMethod)
    : '-';
  const receiptLabel = ticket.receiptType
    ? (RECEIPT_TYPE_LABELS[ticket.receiptType] ?? ticket.receiptType)
    : '-';
  const entryTime = dayjs(ticket.entryTime);
  const exitTime = ticket.exitTime ? dayjs(ticket.exitTime) : null;
  const discount = parseFloat(ticket.discount || '0');
  const totalAmount = parseFloat(ticket.totalAmount || '0').toFixed(2);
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
    .line('COMPROBANTE DE COBRO')
    .size(3)
    .line(ticket.plate)
    .size(0)
    .bold(false);

  if (ticket.vehicleType?.name) {
    b.line(ticket.vehicleType.name);
  }

  b.separator().align('left');
  b.line(`Ingreso : ${entryTime.format('DD/MM/YYYY HH:mm:ss')}`);
  b.line(
    `Salida  : ${exitTime ? exitTime.format('DD/MM/YYYY HH:mm:ss') : '-'}`,
  );
  b.line(`Tiempo  : ${duration}`);
  b.line(`Tarifa  : ${rateLabel}`);
  b.line(`Monto   : s/. ${totalAmount}`);
  if (discount > 0) {
    b.line(`Dto.    : - s/. ${discount.toFixed(2)}`);
  }
  b.line(`Pago    : ${paymentLabel}`);
  b.line(`Comp.   : ${receiptLabel}`);
  if (ticket.receiptNumber) {
    b.line(`Nro.    : ${ticket.receiptNumber}`);
  }
  b.line(`Cajero  : ${cashier}`);

  if (ticket.customerDni) b.line(`DNI     : ${ticket.customerDni}`);
  if (ticket.customerRuc) b.line(`RUC     : ${ticket.customerRuc}`);
  if (ticket.customerBusinessName) {
    b.line(`Cliente : ${ticket.customerBusinessName}`);
  }

  b.separator()
    .align('center')
    .line('TOTAL PAGADO')
    .bold(true)
    .size(3)
    .line(`s/. ${finalAmount}`)
    .size(0)
    .bold(false)
    .separator()
    .qr(ticket.ticketCode, 5)
    .feed(1)
    .bold(true)
    .line(ticket.ticketCode)
    .bold(false)
    .feed(1)
    .line('Gracias por su preferencia!')
    .feed(2)
    .cut();

  return b.encode();
}

async function silentPrint(bytes: Uint8Array, label: string): Promise<void> {
  try {
    await printViaAgent(bytes);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de impresion';
    message.error({
      content: `${label}: inicia el agente (carpeta playasystem_print_agent → start.bat) y deja la ventana abierta. ${msg}`,
      duration: 8,
    });
    throw err;
  }
}

/** Ticket de ingreso — silencioso vía agente local. */
export async function printTicketDirectly(ticket: Ticket): Promise<void> {
  await silentPrint(buildEntryEscPos(ticket), 'Ticket de ingreso');
}

export const printEntryTicket = printTicketDirectly;

/** Comprobante de cobro — silencioso vía agente local. */
export async function printPaymentReceipt(ticket: Ticket): Promise<void> {
  await silentPrint(buildPaymentEscPos(ticket), 'Comprobante de cobro');
}

/* ── Preview HTML (solo modal en pantalla) ─────────────────────────────── */

const PRINT_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Courier New', Courier, monospace; font-size: 12px;
    line-height: 1.35; padding: 2mm 4mm; width: 80mm; color: #000;
  }
  .center { text-align: center; }
  .divider { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
  .small { font-size: 10px; }
  .brand { font-size: 17px; font-weight: 900; letter-spacing: 1px; }
  .title { font-size: 14px; font-weight: 900; letter-spacing: 1px; }
  .plate { font-size: 18px; font-weight: 900; letter-spacing: 4px; margin-top: 2px; }
  .amount { font-size: 12px; font-weight: 700; margin-top: 1px; }
  .code { font-size: 10px; font-weight: 700; letter-spacing: 1px; margin-top: 2px; }
  .qr svg { display: block; margin: 0 auto; width: 28mm; height: 28mm; }
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildTicketReceiptBody(ticket: Ticket): string {
  const rateLabel = RATE_TYPE_LABELS[ticket.rateType] ?? ticket.rateType;
  const amount = parseFloat(ticket.rateAmount).toFixed(2);
  const entryTime = dayjs(ticket.entryTime);
  const qrSvg = generateQrSvg(ticket.ticketCode);

  return `
  <div class="center">
    <div class="brand">Playa ROSE</div>
    <div class="small">Jirón Apurimac 378, Cercado de Lima.</div>
    <div class="small">Telf.: 994221608</div>
  </div>
  <hr class="divider" />
  <div class="center">
    <div class="title">TICKET DE INGRESO</div>
    <div class="plate">${escapeHtml(ticket.plate)}</div>
    <div class="small" style="margin-top:3px">
      Ingreso: ${entryTime.format('DD/MM/YYYY')} - ${entryTime.format('HH:mm:ss')}
    </div>
    <div class="amount">s/. ${amount} - ${escapeHtml(rateLabel)}</div>
  </div>
  <hr class="divider" />
  <div class="center qr" style="margin:4px 0">
    ${qrSvg}
    <div class="code">${escapeHtml(ticket.ticketCode)}</div>
  </div>
  <style>${PRINT_STYLES}</style>`;
}

export function buildTicketPrintDocument(ticket: Ticket): string {
  return `<!DOCTYPE html><html><body>${buildTicketReceiptBody(ticket)}</body></html>`;
}
