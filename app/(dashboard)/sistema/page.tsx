'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Space, Tag, Tooltip } from 'antd';
import { FileAddOutlined, PrinterOutlined } from '@ant-design/icons';
import { Ticket } from '@/types/api';
import { useTickets } from '@/hooks/useTickets';
import { SistemaEntryPanel } from '@/components/sistema/SistemaEntryPanel';
import {
  SistemaTicketsTable,
  CreateClientFromTicketPayload,
} from '@/components/sistema/SistemaTicketsTable';
import { ChargeTicketModal } from '@/components/tickets/ChargeTicketModal';
import { AdditionalChargeModal } from '@/components/tickets/AdditionalChargeModal';
import { ManualTicketModal } from '@/components/tickets/ManualTicketModal';
import { PostPaymentReceiptModal } from '@/components/tickets/PostPaymentReceiptModal';
import { TicketPrintModal } from '@/components/tickets/TicketPrintModal';
import { TicketDetailModal } from '@/components/tickets/TicketDetailModal';
import { ClientFormModal } from '@/components/clients/ClientFormModal';
import { PageHeader } from '@/components/ui/PageHeader';
import { CashierWorkflowBanner } from '@/components/cashier/CashierWorkflowBanner';
import { useCashierWorkflow } from '@/hooks/useCashierWorkflow';
import { isPrintAgentOnline } from '@/lib/print-agent';

/**
 * Viewport minus AppHeader (56px) and the dashboard Content padding (2 × 24px).
 * A fixed height lets the tickets table absorb new rows with its own scroll
 * instead of growing the whole section.
 */
const PAGE_VIEWPORT_HEIGHT = 'calc(100vh - 104px)';

export default function SistemaPage() {
  const workflow = useCashierWorkflow();
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const { data: tickets = [], isLoading, isFetching, refetch } = useTickets(statusFilter);

  const [chargeTicket, setChargeTicket] = useState<Ticket | null>(null);
  const [addChargeTicket, setAddChargeTicket] = useState<Ticket | null>(null);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [receiptTicket, setReceiptTicket] = useState<Ticket | null>(null);
  const [printTicket, setPrintTicket] = useState<Ticket | null>(null);
  const [detailTicket, setDetailTicket] = useState<Ticket | null>(null);
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [clientDefaults, setClientDefaults] = useState<CreateClientFromTicketPayload | null>(null);
  const [printerOnline, setPrinterOnline] = useState<boolean | null>(null);

  const handleCreateClient = useCallback((payload: CreateClientFromTicketPayload) => {
    setClientDefaults(payload);
    setClientFormOpen(true);
  }, []);

  const handleCloseClientForm = useCallback(() => {
    setClientFormOpen(false);
    setClientDefaults(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const online = await isPrintAgentOnline();
      if (!cancelled) setPrinterOnline(online);
    };
    check();
    const id = window.setInterval(check, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: PAGE_VIEWPORT_HEIGHT }}>
      <PageHeader
        title="Sistema"
        subtitle="Ingreso, control y cobro de vehículos"
        extra={
          <Space>
            <Tooltip
              title={
                printerOnline
                  ? 'Agente de impresión activo — los tickets salen sin diálogo'
                  : 'En la PC de caja: abre playasystem_print_agent → start.bat y déjalo abierto'
              }
            >
              <Tag
                icon={<PrinterOutlined />}
                color={printerOnline ? 'success' : 'warning'}
                style={{ marginInlineEnd: 0, cursor: 'default' }}
              >
                {printerOnline ? 'Impresora lista' : 'Agente apagado'}
              </Tag>
            </Tooltip>
            <Button
              icon={<FileAddOutlined />}
              onClick={() => setManualModalOpen(true)}
              disabled={workflow.isCashier && !workflow.canWork}
            >
              Ticket manual
            </Button>
          </Space>
        }
      />

      <CashierWorkflowBanner />

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          pointerEvents: workflow.isCashier && !workflow.canWork ? 'none' : 'auto',
          opacity: workflow.isCashier && !workflow.canWork ? 0.55 : 1,
        }}
      >
        <SistemaEntryPanel onTicketCreated={() => refetch()} />

        <SistemaTicketsTable
          tickets={tickets}
          loading={isLoading}
          isFetching={isFetching}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          onRefresh={() => refetch()}
          onCharge={setChargeTicket}
          onReceipt={setReceiptTicket}
          onAddCharge={setAddChargeTicket}
          onPrint={setPrintTicket}
          onDetail={setDetailTicket}
          onCreateClient={handleCreateClient}
        />
      </div>

      <ChargeTicketModal
        ticket={chargeTicket}
        open={!!chargeTicket}
        onClose={() => setChargeTicket(null)}
      />

      <AdditionalChargeModal
        ticket={addChargeTicket}
        open={!!addChargeTicket}
        onClose={() => setAddChargeTicket(null)}
      />

      <ManualTicketModal open={manualModalOpen} onClose={() => setManualModalOpen(false)} />

      <PostPaymentReceiptModal
        ticket={receiptTicket}
        open={!!receiptTicket}
        onClose={() => setReceiptTicket(null)}
      />

      <TicketPrintModal
        ticket={printTicket}
        open={!!printTicket}
        onClose={() => setPrintTicket(null)}
      />

      <TicketDetailModal
        ticket={detailTicket}
        open={!!detailTicket}
        onClose={() => setDetailTicket(null)}
      />

      <ClientFormModal
        open={clientFormOpen}
        editing={null}
        defaults={clientDefaults}
        onClose={handleCloseClientForm}
      />
    </div>
  );
}
