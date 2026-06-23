import { createContext, useContext, useEffect, useState } from "react";

interface Company {
  company_key: number;
  company_name: string;
  default_currency: number;
}

const CompanyContext = createContext<Company | null>(null);

export const CompanyProvider = ({ children }: any) => {
  const [company, setCompany] = useState<Company | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("access_token");

    fetch("/api/v1/company/profile", {
      headers: {
        Authorization: `Bearer ${token}`
      }
    })
      .then(res => res.json())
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