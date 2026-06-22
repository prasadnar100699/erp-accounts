// frontend/components/Layout.tsx
import React from 'react';
import { Outlet } from 'react-router-dom'; // ← ADD THIS IMPORT
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
// import { Chatbot } from '@/components/ui/Chatbot';

export const Layout: React.FC = () => {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 dark:bg-slate-900 transition-colors duration-200">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Header />
        <main className="flex-1 overflow-auto bg-[#f8fafc] dark:bg-slate-900">
          <Outlet /> {/* ← REPLACE {children} WITH THIS */}
        </main>
        {/* <Chatbot /> */}
      </div>
    </div>
  );
};