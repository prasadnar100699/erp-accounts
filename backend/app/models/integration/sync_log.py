# app/models/integration/sync_log.py
# NOTE: SyncLog model has been removed since we no longer sync supplier data
# to the local `alchem_accounts_client_prod` database. Suppliers are now fetched directly
# from the INVENTORY_DB_NAME database on-demand.