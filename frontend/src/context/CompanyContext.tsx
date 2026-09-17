import { createContext, useContext, useEffect, useState } from 'react';
import api from '@/lib/api';
import { useAuth } from './AuthContext';

interface Company {
  company_key: number;
  company_name: string;
  default_currency: number | null;
}

const CompanyContext = createContext<Company | null>(null);

export const CompanyProvider = ({ children }: any) => {
  const { user } = useAuth();
  const [company, setCompany] = useState<Company | null>(null);

  useEffect(() => {
    const loginCompany = user?.company;
    if (loginCompany?.company_key != null) {
      setCompany({
        ...loginCompany,
        company_key: Number(loginCompany.company_key),
        default_currency:
          loginCompany.default_currency == null
            ? null
            : Number(loginCompany.default_currency),
      });
      return;
    }

    if (!user) {
      setCompany(null);
      return;
    }

    api
      .get('/company/profile')
      .then(({ data }) =>
        setCompany({
          ...data,
          company_key: Number(data.company_key),
          default_currency:
            data.default_currency == null ? null : Number(data.default_currency),
        }),
      )
        .catch((error) => console.error('Failed to load company profile', error));
  }, [user]);

  return (
    <CompanyContext.Provider value={company}>
      {children}
    </CompanyContext.Provider>
  );
};

export const useCompany = () => useContext(CompanyContext);