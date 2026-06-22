import { useState } from 'react';
import {
  Users,
  TrendingUp,
  FileText,
  Home,
} from 'lucide-react';
import ARCustomersList from './ARCustomersList';
import ARReceivePaymentModal from '../../../../unused/ARReceivePaymentModal';
import ARCustomerDetails from './ARCustomerDetails';
import ARClientLedger from './ARClientLedger';
import ARAging from './ARAging';
import { ARCustomer, CustomerPaymentRequest } from '../../types/ar.types';

type ARViewType = 'customers' | 'details' | 'ledger' | 'aging';

interface ARModuleProps {
  initialView?: ARViewType;
}

const ARModule: React.FC<ARModuleProps> = ({ initialView = 'customers' }) => {
  const [currentView, setCurrentView] = useState<ARViewType>(initialView);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<ARCustomer | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  // Navigation handlers
  const handleReceivePayment = (customer: ARCustomer) => {
    setSelectedCustomer(customer);
    setPaymentModalOpen(true);
  };

  const handleViewCustomerDetails = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setCurrentView('details');
  };

  const handlePaymentSubmit = (payment: CustomerPaymentRequest) => {
    // Mock submission - show toast notification
    console.log('Payment recorded:', payment);
  };

  const handleBack = () => {
    setCurrentView('customers');
    setSelectedCustomerId(null);
  };

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Navigation Tabs */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex items-center gap-8 h-16 border-b border-gray-200">
            {/* Logo/Title */}
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
                <Home className="text-white" size={18} />
              </div>
              <h1 className="text-lg font-bold text-gray-900">Accounts Receivable</h1>
            </div>

            {/* Navigation */}
            <div className="flex-1 flex gap-1 border-b-2 border-transparent">
              <button
                onClick={() => setCurrentView('customers')}
                className={`flex items-center gap-2 px-4 py-4 font-medium text-sm border-b-2 transition ${
                  currentView === 'customers'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <Users size={18} />
                <span>Debtors</span>
              </button>

              <button
                onClick={() => setCurrentView('ledger')}
                className={`flex items-center gap-2 px-4 py-4 font-medium text-sm border-b-2 transition ${
                  currentView === 'ledger'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <FileText size={18} />
                <span>Ledger</span>
              </button>

              <button
                onClick={() => setCurrentView('aging')}
                className={`flex items-center gap-2 px-4 py-4 font-medium text-sm border-b-2 transition ${
                  currentView === 'aging'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <TrendingUp size={18} />
                <span>Aging Analysis</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Breadcrumb */}
      {(currentView === 'details' || selectedCustomerId) && (
        <div className="bg-white border-b border-gray-200 px-6 py-3">
          <div className="max-w-7xl mx-auto flex items-center gap-2 text-sm">
            <button
              onClick={handleBack}
              className="text-blue-600 hover:text-blue-800 font-medium"
            >
              Receivables
            </button>
            <span className="text-gray-400">/</span>
            <span className="text-gray-600">
              {selectedCustomerId
                ? `Debtor Details - ${selectedCustomerId}`
                : 'Details'}
            </span>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Customers View */}
        {currentView === 'customers' && (
          <ARCustomersList
            onReceivePayment={handleReceivePayment}
            onViewCustomerDetails={handleViewCustomerDetails}
          />
        )}

        {/* Customer Details View */}
        {currentView === 'details' && selectedCustomerId && (
          <ARCustomerDetails customerId={selectedCustomerId} onBack={handleBack} />
        )}

        {/* Ledger View */}
        {currentView === 'ledger' && (
          <ARClientLedger />
        )}

        {/* Aging View */}
        {currentView === 'aging' && (
          <ARAging onCustomerClick={handleViewCustomerDetails} />
        )}
      </div>

      {/* Receive Payment Modal */}
      <ARReceivePaymentModal
        customer={selectedCustomer}
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        onSubmit={handlePaymentSubmit}
      />
    </div>
  );
};

export default ARModule;
