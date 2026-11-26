// src/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import App from '@/app/App';
import { enterpriseTheme } from '@/theme/enterpriseTheme';
import { ThemeProvider } from '@/context/ThemeContext';
import { AuthProvider } from '@/context/AuthContext';
import { FiscalPeriodProvider } from '@/context/FiscalPeriodContext';
import { CompanyProvider } from '@/context/CompanyContext';
import '../index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <ConfigProvider theme={enterpriseTheme}>
        <AuthProvider>
          <FiscalPeriodProvider>
            <CompanyProvider>
              <BrowserRouter>
                <App />
              </BrowserRouter>
            </CompanyProvider>
          </FiscalPeriodProvider>
        </AuthProvider>
      </ConfigProvider>
    </ThemeProvider>
  </React.StrictMode>
);