-- Alchem ERP: supplier company-scoped mapping + multiple AP payment workflows.
-- Review the preflight queries before applying this migration.

-- 1) Supplier mapping must be unique per supplier AND company, not supplier globally.
-- Existing unique index name is confirmed by the reported MySQL error.
ALTER TABLE supplier_coa_mapping
  DROP INDEX IDX_fef3ad3a90b4eb1757a48c33d7,
  ADD UNIQUE KEY uq_supplier_coa_mapping_supplier_company
    (supplier_key, company_key);

-- 2) A commercial invoice (waiting-list row) may have multiple AP payment rows.
-- Keep payment_id unique, but make source_payment_waiting_id a normal lookup index.
ALTER TABLE ap_payment_workflow
  DROP INDEX uq_apw_waiting,
  ADD KEY idx_apw_waiting (source_payment_waiting_id);

-- uq_apw_payment must remain UNIQUE.
