export interface ReportLineBase {
  id: number;
  code: string;
  name: string;
  parentId?: number | null;
  level: number;
  isGroup: boolean;
  children: ReportLineBase[];
}
