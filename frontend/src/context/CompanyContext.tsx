import { createContext, useContext, useEffect, useState } from "react";

interface Company {
  company_key: number;
  company_name: string;
  default_currency: number | null;
}

const CompanyContext = createContext<Company | null>(null);

export const CompanyProvider = ({ children }: any) => {
  const [company, setCompany] = useState<Company | null>(null);

  useEffect(() => {
    fetch("/api/v1/company/profile")
      .then((res) => {
        if (!res.ok) {
          throw new Error("Failed to load company profile");
        }
        return res.json();
      })
      .then(setCompany)
      .catch(console.error);
  }, []);

  return (
    <CompanyContext.Provider value={company}>
      {children}
    </CompanyContext.Provider>
  );
};

export const useCompany = () => useContext(CompanyContext);