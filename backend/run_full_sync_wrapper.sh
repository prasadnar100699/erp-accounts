#!/bin/bash
# =============================================
# Full Sync Wrapper - Fixed Version
# =============================================

BASE_DIR="/var/www/html/alchem-accounts/development/backend"
LOG_DIR="/var/www/html/alchem-accounts/development/logs"
LOG_FILE="${LOG_DIR}/full_sync.log"
SCRIPT_PATH="${BASE_DIR}/app/tasks/run_full_sync.py"
PYTHON_BIN="${BASE_DIR}/venv/bin/python3"

# Ensure directories and permissions
mkdir -p "${LOG_DIR}"
chown -R www-data:www-data "${LOG_DIR}" 2>/dev/null || true
chmod -R 775 "${LOG_DIR}" 2>/dev/null || true

touch "${LOG_FILE}" 2>/dev/null || true
chown www-data:www-data "${LOG_FILE}" 2>/dev/null || true
chmod 664 "${LOG_FILE}" 2>/dev/null || true

cd "${BASE_DIR}"

# Load environment variables (compatible version)
echo "=== Loading Environment ===" >> "${LOG_FILE}" 2>&1
if [ -f .env ]; then
    while IFS= read -r line || [ -n "$line" ]; do
        # Skip comments and empty lines
        case "$line" in
            "" | \#*) continue ;;
        esac
        # Remove leading/trailing spaces
        cleaned=$(echo "$line" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
        if echo "$cleaned" | grep -q '='; then
            export "$cleaned" 2>/dev/null || true
        fi
    done < .env
fi

echo "=== Full Sync Started at $(date) ===" | tee -a "${LOG_FILE}"

# Run the sync
if [ -f "${PYTHON_BIN}" ] && [ -f "${SCRIPT_PATH}" ]; then
    echo "Running Python script: ${SCRIPT_PATH}" | tee -a "${LOG_FILE}"
    "${PYTHON_BIN}" "${SCRIPT_PATH}" >> "${LOG_FILE}" 2>&1
    EXIT_CODE=$?
    
    if [ ${EXIT_CODE} -eq 0 ]; then
        echo "✅ Full Sync Completed Successfully at $(date) [Exit: ${EXIT_CODE}]" | tee -a "${LOG_FILE}"
    else
        echo "❌ Full Sync Failed at $(date) [Exit: ${EXIT_CODE}]" | tee -a "${LOG_FILE}"
    fi
else
    echo "❌ ERROR: Python or script not found!" | tee -a "${LOG_FILE}"
    EXIT_CODE=1
fi

echo "=== Full Sync Wrapper Ended at $(date) ===" | tee -a "${LOG_FILE}"
exit ${EXIT_CODE}