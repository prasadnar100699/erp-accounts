export interface SalesInvoicePrintDto {
  salInvNo: string; salInvDate: string; refClientPoNumber: string | null;
  DnNumber: string | null; payableAmount: number; note: string | null;
  declaration: string | null; obrSignature: string | null;
  billingAddress: string | null; shippingAddress: string | null;
  soNumber: string | null; piNumber: string | null; otherCustInfo: string | null;
  companyName: string; companyLogo: string | null; companyAddress: string | null;
  companyCity: string | null; companyState: string | null; companyCountry: string | null;
  companyPostalCode: string | null; companyEmail: string | null; companyNif: string | null;
  companyContactNo: string | null; companyAssujettiTva: any; tradeNumber: string | null;
  fiscalCenter: string | null; activitySector: string | null; legalForm: string | null;
  clientName: string; nifNo: string | null; clientAddress: string | null;
  clientCity: string | null; clientState: string | null; clientPostalCode: string | null;
  clientAssujettiTva: any; countryName: string | null; createdBy: string | null;
  products: Array<{
    product_code: string; product_name: string; product_price_category: string | null;
    batch_name: string | null; expiry_date: string | null; tax_percentage: number;
    product_qty: number; discount: number; product_rate: number;
  }>;
  termsConditions: Array<{ description: string }>;
  banks: Array<{ bankName: string; accountNumber?: string }>;
}