import { Tag } from 'antd';
import type { PostingStatus } from '../types/posting.types';

export const postingStatusTag = (status: PostingStatus) => {
  const map: Record<PostingStatus, { color: string; label: string }> = {
    PENDING: { color: 'orange', label: 'Pending' },
    POSTING: { color: 'processing', label: 'Posting…' },
    POSTED: { color: 'success', label: 'Posted' },
    FAILED: { color: 'error', label: 'Failed' },
    SKIPPED: { color: 'default', label: 'Skipped' },
    ALREADY_POSTED: { color: 'cyan', label: 'Already Posted' },
  };

  const cfg = map[status] ?? { color: 'default', label: status };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
};