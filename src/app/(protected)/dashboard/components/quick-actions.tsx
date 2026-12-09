'use client';

import { Suspense, useCallback, useState } from 'react';
import { usePlanCapacity } from '@/hooks/use-plan-capacity';
import { useAuth } from '@/contexts/auth-provider';
import { useData } from '@/hooks/use-data';
import { FormModal } from '@/components/common/form-modal';
import { FloatingActionButton } from '@/components/layout/floating-action-button';
import type { QuickActionModal } from '../hooks/use-dashboard-page';
import dynamic from 'next/dynamic';

interface QuickActionsProps {
  quickActionModal: QuickActionModal;
  isSubmittingForm: boolean;
  companies: any[];
  expenseCategories: any[];
  incomeAndPaymentCategories: any[];
  vehicles: any[];
  clients: any[];
  onOpenModal: (action: string) => void;
  onCloseModal: () => void;
  onIncomeSubmit: (data: any, category?: any) => Promise<void>;
  onExpenseSubmit: (data: any) => Promise<void>;
  onCreditSubmit: (data: any) => Promise<void>;
  onClientSubmit: (data: any) => Promise<void>;
  onVehicleSubmit: (data: any) => Promise<void>;
  onMileageSubmit: (data: any) => Promise<void>;
  modalTitles: Record<Exclude<QuickActionModal, null>, string>;
}

// The floating action must use the exact same canonical forms as the module pages.
const ExpensesForm = dynamic(() => import('@/app/(protected)/dashboard/finanzas/expenses/components/ExpensesFormMultiLine').then(mod => mod.ExpensesForm), { ssr: false });
const IncomeForm = dynamic(() => import('@/app/(protected)/dashboard/finanzas/income/components/IncomeForm'), { ssr: false });
const CreditForm = dynamic(() => import('@/app/(protected)/dashboard/credits/components/credit-form').then(mod => mod.CreditForm), { ssr: false });
const ClientForm = dynamic(() => import('@/app/(protected)/dashboard/clients/components/client-form').then(mod => mod.ClientForm), { ssr: false });
const VehicleForm = dynamic(() => import('@/app/(protected)/dashboard/vehicles/components/vehicle-form').then(mod => mod.VehicleForm), { ssr: false });
const MileageLogForm = dynamic(() => import('@/app/(protected)/dashboard/mileage/components/mileage-log-form'), { ssr: false });
const PaymentForm = dynamic(() => import('@/app/(protected)/dashboard/finanzas/payments/components/payment-form').then(m => m.PaymentForm), { ssr: false });

export function QuickActions({
  quickActionModal,
  isSubmittingForm,
  companies,
  expenseCategories,
  incomeAndPaymentCategories,
  vehicles,
  clients,
  onOpenModal,
  onCloseModal,
  onIncomeSubmit,
  onExpenseSubmit,
  onCreditSubmit,
  onClientSubmit,
  onVehicleSubmit,
  onMileageSubmit,
  modalTitles,
}: QuickActionsProps) {
  const { currentUser } = useAuth();
  const { selectedCompanyId } = useData();
  const companyId = currentUser?.role === 'superAdmin'
    ? selectedCompanyId || currentUser.companyId
    : currentUser?.companyId;
  const { checkCapacity } = usePlanCapacity();
  const [vehicleCompanyId, setVehicleCompanyId] = useState<string | null>(null);
  const handleSuccess = useCallback(() => onCloseModal(), [onCloseModal]);
  const handleOpenAction = useCallback(async (action: string) => {
    if (action === 'vehicle') {
      if (!(await checkCapacity('vehicles', companyId))) return;
      setVehicleCompanyId(companyId ?? null);
    }
    onOpenModal(action);
  }, [checkCapacity, companyId, onOpenModal]);

  const incomeCategories = useCallback(
    () => incomeAndPaymentCategories.filter((category: any) => category.type === 'income'),
    [incomeAndPaymentCategories]
  );

  return (
    <>
      <FloatingActionButton openModal={handleOpenAction} />

      {quickActionModal && quickActionModal !== 'vehicle-inspection' && (
        <FormModal
          isOpen={!!quickActionModal}
          onClose={onCloseModal}
          title={modalTitles[quickActionModal as Exclude<QuickActionModal, null>]}
        >
          <Suspense fallback={<div>Cargando formulario...</div>}>
            {quickActionModal === 'expense' && (
              <ExpensesForm
                onSubmit={onExpenseSubmit}
                initialData={null}
                companies={companies}
                expenseCategories={expenseCategories}
                isSubmitting={isSubmittingForm}
                onClose={onCloseModal}
              />
            )}
            {quickActionModal === 'income' && (
              <IncomeForm
                onSubmit={onIncomeSubmit}
                initialData={null}
                companies={companies}
                incomeAndPaymentCategories={incomeCategories()}
                isSubmitting={isSubmittingForm}
                onClose={onCloseModal}
              />
            )}
            {quickActionModal === 'credit' && (
              <CreditForm onSubmit={onCreditSubmit} initialData={undefined} isSubmitting={isSubmittingForm} onClose={onCloseModal} />
            )}
            {quickActionModal === 'client' && (
              <ClientForm onSubmit={onClientSubmit} initialData={null} vehicles={vehicles} companies={companies} isSubmitting={isSubmittingForm} onClose={onCloseModal} />
            )}
            {quickActionModal === 'vehicle' && (
              <VehicleForm companyIdForCreation={vehicleCompanyId} onSuccess={handleSuccess} onSubmit={onVehicleSubmit} onOpenPartnerModal={() => {}} isSubmitting={isSubmittingForm} onClose={onCloseModal} />
            )}
            {quickActionModal === 'mileage' && (
              <MileageLogForm onSubmit={onMileageSubmit} companies={companies} isSubmitting={isSubmittingForm} onClose={onCloseModal} />
            )}
            {(quickActionModal === 'payment' || quickActionModal === 'payments') && (
              <PaymentForm embedded onClose={onCloseModal} onSuccess={onCloseModal} />
            )}
          </Suspense>
        </FormModal>
      )}
    </>
  );
}
