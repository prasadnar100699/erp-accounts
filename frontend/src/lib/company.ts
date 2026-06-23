export interface UserCompany {
  company_key: number;
  company_name: string;
  default_currency?: string | null;
}

export interface CurrentUser {
  id: number;
  username: string;
  email: string;
  roles: string[];
  company?: UserCompany;
}

export const getStoredUser = (): CurrentUser | null => {
  try {
    const raw = localStorage.getItem("user");

    if (!raw) return null;

    return JSON.parse(raw);
  } catch (err) {
    console.error("Invalid user in localStorage", err);
    return null;
  }
};

export const getCompanyKey = (): number | null => {
  return getStoredUser()?.company?.company_key ?? null;
};

export const getCompanyName = (): string => {
  return getStoredUser()?.company?.company_name || "";
};