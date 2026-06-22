import React from 'react';

export const LoadingSpinner: React.FC<{ size?: 'small' | 'large' }> = ({ size = 'small' }) => {
  const spinnerSize = size === 'large' ? 'w-12 h-12' : 'w-8 h-8';
  return (
    <div className={`animate-spin rounded-full border-4 border-slate-300 border-t-blue-600 ${spinnerSize}`} />
  );
};