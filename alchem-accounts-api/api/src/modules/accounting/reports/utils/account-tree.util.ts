/**
 * Generic parent/child tree builder + bottom-up aggregator, shared by the
 * Trial Balance and Balance Sheet services (equivalent to the tree-building
 * logic duplicated in the Python `TrialBalanceService` / `BalanceSheetService`).
 */

export interface TreeNodeLike {
  id: number;
  parentId?: number | null;
  isGroup: boolean;
  level: number;
  children: any[];
  [key: string]: any;
}

/** Arranges a flat list of nodes (each already carrying an `id`/`parentId`) into a tree. */
export function buildTree<T extends TreeNodeLike>(flatNodes: T[]): T[] {
  const byId = new Map<number, T>();
  for (const node of flatNodes) {
    node.children = node.children ?? [];
    byId.set(node.id, node);
  }

  const roots: T[] = [];

  for (const node of flatNodes) {
    if (node.parentId && byId.has(node.parentId)) {
      const parent = byId.get(node.parentId)!;
      node.level = parent.level + 1;
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

/**
 * Recursively sums the given numeric fields from children into their parent
 * group node. Mutates the tree in place, same as `_aggregate_group_totals`.
 */
export function aggregateGroupTotals<T extends TreeNodeLike>(
  nodes: T[],
  numericFields: (keyof T)[],
): void {
  for (const node of nodes) {
    if (node.children?.length) {
      aggregateGroupTotals(node.children, numericFields);
      for (const child of node.children) {
        for (const field of numericFields) {
          (node[field] as unknown as number) =
            ((node[field] as unknown as number) ?? 0) +
            ((child[field] as unknown as number) ?? 0);
        }
      }
    }
  }
}

/** Drops leaf nodes whose numeric fields are all zero, keeping non-empty groups. */
export function removeZeroBalanceRows<T extends TreeNodeLike>(
  nodes: T[],
  numericFields: (keyof T)[],
): T[] {
  const filtered: T[] = [];

  for (const node of nodes) {
    if (node.children?.length) {
      node.children = removeZeroBalanceRows(node.children, numericFields);
    }

    const hasBalance = numericFields.some(
      (field) => ((node[field] as unknown as number) ?? 0) !== 0,
    );

    if (hasBalance || node.children?.length || node.isGroup) {
      filtered.push(node);
    }
  }

  return filtered;
}
