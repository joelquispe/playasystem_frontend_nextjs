'use client';

import { useState } from 'react';
import { Button, Modal } from 'antd';
import { PrinterOutlined, CloseOutlined } from '@ant-design/icons';
import { Ticket } from '@/types/api';
import {
  buildTicketReceiptBody,
  printTicketDirectly,
} from '@/lib/print-ticket';

interface TicketPrintModalProps {
  ticket: Ticket | null;
  open: boolean;
  onClose: () => void;
}

/** Preview + silent ESC/POS print to the thermal printer. */
export function TicketPrintModal({ ticket, open, onClose }: TicketPrintModalProps) {
  const [printing, setPrinting] = useState(false);

  if (!ticket) return null;

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await printTicketDirectly(ticket);
    } catch {
      // Error already shown via message in print-ticket
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={360}
      title={null}
      centered
      closeIcon={<CloseOutlined />}
      styles={{ body: { padding: 0 } }}
    >
      <div
        style={{
          fontFamily: "'Courier New', Courier, monospace",
          fontSize: 12,
          color: '#000',
          padding: '16px 20px',
          background: '#fff',
          lineHeight: 1.35,
          maxWidth: '80mm',
          margin: '0 auto',
        }}
        dangerouslySetInnerHTML={{ __html: buildTicketReceiptBody(ticket) }}
      />

      <div
        style={{
          padding: '12px 20px 16px',
          display: 'flex',
          gap: 10,
          justifyContent: 'flex-end',
          borderTop: '1px solid #f0f0f0',
        }}
      >
        <Button onClick={onClose}>Cerrar</Button>
        <Button
          type="primary"
          icon={<PrinterOutlined />}
          loading={printing}
          onClick={handlePrint}
          style={{ background: '#2f6d73', borderColor: '#2f6d73' }}
        >
          Imprimir
        </Button>
      </div>
    </Modal>
  );
}
