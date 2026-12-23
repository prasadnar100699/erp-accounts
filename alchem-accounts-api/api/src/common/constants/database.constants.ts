// src/common/constants/database.constants.ts

export const DATABASE_CONNECTIONS = {
  ACCOUNTS: process.env.ACCOUNTS_DB_CONNECTION || 'accounts',
  USERS: process.env.USERS_DB_CONNECTION || 'users',
  INVENTORY: process.env.INVENTORY_DB_CONNECTION || 'inventory',
  SALES: process.env.SALES_DB_CONNECTION || 'sales',
} as const;