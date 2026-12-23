export interface AuditFieldChange {
  field: string;
  oldValue: any;
  newValue: any;
}

export class AuditDiffUtil {
  static compare(
    oldValue?: Record<string, any> | null,
    newValue?: Record<string, any> | null,
  ): AuditFieldChange[] {
    if (!oldValue && !newValue) {
      return [];
    }

    const oldObj = oldValue ?? {};
    const newObj = newValue ?? {};

    const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);

    const changes: AuditFieldChange[] = [];

    for (const key of keys) {
      const oldVal = oldObj[key];
      const newVal = newObj[key];

      if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        changes.push({ field: key, oldValue: oldVal, newValue: newVal });
      }
    }

    return changes;
  }
}
