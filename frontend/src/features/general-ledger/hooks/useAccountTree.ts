// frontend/src/features/general-ledger/hooks/useAccountTree.ts
import { useState, useEffect } from 'react';
import api from '@/lib/api';
import type { Account } from '../types';

const filterAccounts = (nodes: Account[], q: string): Account[] => {
  if (!q) return nodes;
  const query = q.toLowerCase();

  const filterNode = (node: Account): Account | null => {
    const match =
      node.name.toLowerCase().includes(query) ||
      node.code.toLowerCase().includes(query);
    const children = node.children
      ?.map(filterNode)
      .filter(Boolean) as Account[] | undefined;
    if (match || (children && children.length > 0)) {
      return { ...node, children };
    }
    return null;
  };

  return nodes.map(filterNode).filter(Boolean) as Account[];
};

export function flattenAccounts(nodes: Account[]): Account[] {
  return nodes.flatMap((n) => [n, ...(n.children ? flattenAccounts(n.children) : [])]);
}

export function useAccountTree(searchMode: boolean, searchQuery: string) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [filteredAccounts, setFilteredAccounts] = useState<Account[]>([]);
  const [loadingTree, setLoadingTree] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchCOA = async () => {
      try {
        const response = await api.get<Account[]>('/accounting/coa/tree');
        setAccounts(response.data);
        setFilteredAccounts(response.data);
      } catch (err) {
        console.error('Failed to load COA:', err);
        setError('Failed to load Chart of Accounts');
      } finally {
        setLoadingTree(false);
      }
    };
    fetchCOA();
  }, []);

  useEffect(() => {
    if (!searchMode || !searchQuery) {
      setFilteredAccounts(accounts);
      return;
    }
    setFilteredAccounts(filterAccounts(accounts, searchQuery));
  }, [searchQuery, searchMode, accounts]);

  return { accounts, filteredAccounts, loadingTree, error };
}
