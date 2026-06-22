import { Navigate } from 'react-router-dom';

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = !!localStorage.getItem('jwt');
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" />;
};