export class AuditJsonUtil {
  static pretty(value: any): string {
    if (!value) return '{}';
    return JSON.stringify(value, null, 2);
  }

  static clone(value: any) {
    return JSON.parse(JSON.stringify(value));
  }

  static isEmpty(value: any): boolean {
    if (!value) return true;
    return Object.keys(value).length === 0;
  }
}
