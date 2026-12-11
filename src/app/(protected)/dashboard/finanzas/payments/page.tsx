"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PlusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormModal } from "@/components/common/form-modal";
import { PaymentForm, type SupplierPaymentShortcut } from "./components/payment-form";
import { PaymentHistoryView } from "./history/components/payment-history-view";

const PAYMENTS_PATH = "/dashboard/finanzas/payments";

export default function PaymentsPage() {
  return (
    <Suspense fallback={<p role="status" className="p-5 text-white/50">Cargando pagos…</p>}>
      <PaymentsWithSearch />
    </Suspense>
  );
}

function PaymentsWithSearch() {
  const params = useSearchParams();
  const supplierId = params.get("supplierId");
  const payableId = params.get("payableId");
  const shortcut = supplierId && payableId ? { supplierId, payableId } : undefined;
  return <PaymentsContent key={shortcut ? JSON.stringify(shortcut) : "payments"} shortcut={shortcut} />;
}

function PaymentsContent({ shortcut }: { shortcut?: SupplierPaymentShortcut }) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(Boolean(shortcut));
  const [initialShortcut, setInitialShortcut] = useState(shortcut);

  const closeForm = () => {
    setFormOpen(false);
    setInitialShortcut(undefined);
    if (shortcut) router.replace(PAYMENTS_PATH, { scroll: false });
  };

  return (
    <div className="relative min-h-full space-y-5 overflow-hidden rounded-[18px] bg-[#080a0f] p-4 pb-24 text-white sm:space-y-6 sm:p-6 sm:pb-8 lg:p-7">
      <div className="pointer-events-none absolute inset-0 opacity-[0.03] [background-image:linear-gradient(rgba(255,255,255,.35)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.35)_1px,transparent_1px)] [background-size:72px_72px]" />

      <div className="relative z-10 space-y-5 sm:space-y-6">
        <header className="fe-module-header">
          <div>
            <div className="fe-module-eyebrow">
              <span className="h-1.5 w-1.5 rounded-full bg-[#d7ff3f] shadow-[0_0_12px_#d7ff3f]" />
              Finanzas
            </div>
            <h1 className="fe-module-title">Pagos</h1>
            <p className="fe-module-subtitle">
              Historial de pagos registrados. Usa el botón para crear uno nuevo.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setFormOpen(true)}
            className="h-10 rounded-xl bg-[#d7ff3f] px-4 text-xs font-semibold text-[#080a0f] hover:bg-[#d7ff3f]/90"
          >
            <PlusCircle className="mr-2 h-4 w-4" strokeWidth={1.75} />
            Registrar pago
          </Button>
        </header>

        <PaymentHistoryView embedded />
      </div>

      <FormModal
        isOpen={formOpen}
        onClose={closeForm}
        title="Registrar pago"
        description="Selecciona el tipo de pago y completa los datos requeridos."
      >
        {formOpen && (
          <PaymentForm
            embedded
            supplierPaymentShortcut={initialShortcut}
            onClose={closeForm}
          />
        )}
      </FormModal>
    </div>
  );
}
