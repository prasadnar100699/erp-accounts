// frontend/src/features/ar/ARDemoModule.tsx
import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Users, FileText, TrendingUp, Home } from 'lucide-react';
import { ARCustomer } from '../../types/ar.types';
import { mockCustomers } from '../../lib/ar-mock-data';
import ARClientsPage from './ARClientsPage';
import ARLedgerPage from './ARLedgerPage';
import ARAagingPage from './ARAagingPage';
import ARCustomerDetails from './ARCustomerDetails';

// ── Use the final, accounting-correct Receive Payment modal ──
import { ReceivePaymentModalFinal } from './ReceivePaymentModalFinal';
import api from '@/lib/api';

type ViewType = 'clients' | 'ledger' | 'aging' | 'details';

export const ARDemoModule: React.FC = () => {
	const location = useLocation();
	const navigate = useNavigate();

  const [currentView, setCurrentView] = useState<ViewType>('clients');
  const [selectedCustomer, setSelectedCustomer] = useState<ARCustomer | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  // Set view based on current route
  useEffect(() => {
    // Support deep links like /ar-demo/customers/:id and /ar-demo/ledger/:id
    const ledgerMatch = location.pathname.match(/\/ar-demo\/ledger\/(.+)/);
    const detailsMatch = location.pathname.match(/\/ar-demo\/customers\/(.+)/);

    if (ledgerMatch) {
      const raw = ledgerMatch[1];
      const resolved = mockCustomers.find((c) => c.id === raw || c.code === raw || c.code?.endsWith(raw) || c.name.includes(raw));
      setSelectedCustomerId(resolved ? resolved.id : raw);
      setCurrentView('ledger');
    } else if (detailsMatch) {
      const raw = detailsMatch[1];
      const resolved = mockCustomers.find((c) => c.id === raw || c.code === raw || c.code?.endsWith(raw) || c.name.includes(raw));
      setSelectedCustomerId(resolved ? resolved.id : raw);
      setCurrentView('details');
    } else if (location.pathname.includes('/ar-demo/ledger')) {
      setCurrentView('ledger');
    } else if (location.pathname.includes('/ar-demo/aging')) {
      setCurrentView('aging');
    } else if (location.pathname.includes('/ar-demo/customers')) {
      setCurrentView('clients');
    }
  }, [location.pathname]);

  // Sync view & selected customer based on URL
  useEffect(() => {
    const ledgerMatch = location.pathname.match(/\/ar-demo\/ledger\/(.+)/);
    const detailsMatch = location.pathname.match(/\/ar-demo\/customers\/(.+)/);

    if (ledgerMatch) {
      const raw = ledgerMatch[1];
      const resolved = mockCustomers.find(
        (c) => c.id === raw || c.code === raw || c.code?.endsWith(raw) || c.name.includes(raw)
      );
      setSelectedCustomerId(resolved ? resolved.id : raw);
      setCurrentView('ledger');
    } else if (detailsMatch) {
      const raw = detailsMatch[1];
      const resolved = mockCustomers.find(
        (c) => c.id === raw || c.code === raw || c.code?.endsWith(raw) || c.name.includes(raw)
      );
      setSelectedCustomerId(resolved ? resolved.id : raw);
      setCurrentView('details');
    } else if (location.pathname.includes('/ar-demo/ledger')) {
      setCurrentView('ledger');
    } else if (location.pathname.includes('/ar-demo/aging')) {
      setCurrentView('aging');
    } else if (location.pathname.includes('/ar-demo/customers')) {
      setCurrentView('clients');
    }
  }, [location.pathname]);

  // ── Open receive payment modal for selected customer ──
  const handleReceivePayment = (customer: ARCustomer) => {
    setSelectedCustomer(customer);
    setPaymentModalOpen(true);
  };

  const handleViewDetails = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setCurrentView('details');
    navigate(`/ar-demo/customers/${customerId}`);
  };

  const handleViewLedger = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setCurrentView('ledger');
    navigate(`/ar-demo/ledger/${customerId}`);
  };

  const handleCustomerClick = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setCurrentView('ledger');
    navigate(`/ar-demo/ledger/${customerId}`);
  };

  return (
    <div className="h-screen w-full flex flex-col bg-white">
      {/* Main Content Area */}
      <div className="flex-1 overflow-hidden">
        {currentView === 'clients' && (
          <ARClientsPage
            onReceivePayment={handleReceivePayment}
            onViewDetails={handleViewDetails}
            onViewLedger={handleViewLedger}
          />
        )}

        {currentView === 'ledger' && <ARLedgerPage preSelectedCustomerId={selectedCustomerId} />}

        {currentView === 'aging' && <ARAagingPage onCustomerClick={handleCustomerClick} />}

        {currentView === 'details' && (
          <ARCustomerDetails
            customerId={selectedCustomerId}
            onBack={() => {
              navigate('/ar-demo/customers');
              setSelectedCustomerId('');
              setCurrentView('clients');
            }}
          />
        )}
      </div>

      {/* ── Final Receive Payment Modal ── */}
      <ReceivePaymentModalFinal
        customer={selectedCustomer}
        isOpen={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          // Optional: clear selected customer after close
          setSelectedCustomer(null);
        }}
        onSubmit={async (paymentData) => {
          try {
            const res = await api.post('/ar/receipts', paymentData);
            console.log('Payment recorded successfully:', res.data);
          } catch (err: any) {
            // Log more details for debugging validation errors (422)
            console.error('Failed to record payment', err);
            if (err.response) {
              console.error('Response status:', err.response.status);
              console.error('Response data:', err.response.data);
              // show a brief alert for awareness during development
              alert(`Server error ${err.response.status}: ${JSON.stringify(err.response.data)}`);
            } else {
              console.error('No response received from server');
            }
          }
        }}
      />
    </div>
  );
};

export default ARDemoModule;