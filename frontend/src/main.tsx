// src/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from '@/app/App';
import { ThemeProvider } from "@/context/ThemeContext"; // adjust path if needed
import { AuthProvider } from '@/context/AuthContext';
import { FiscalPeriodProvider } from '@/context/FiscalPeriodContext';
import { CompanyProvider } from "@/context/CompanyContext";
import '../index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <FiscalPeriodProvider>
          <CompanyProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
          </CompanyProvider>
        </FiscalPeriodProvider>
      </AuthProvider>
    </ThemeProvider>
  </React.StrictMode>
);