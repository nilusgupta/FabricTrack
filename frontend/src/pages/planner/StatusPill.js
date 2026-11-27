import React from 'react';
import { OP_STATUS, JOB_STATUS } from './plannerUtils';

export const StatusPill = ({ status, job = false, testId }) => {
  const meta = (job ? JOB_STATUS : OP_STATUS)[status] || OP_STATUS.planned;
  return (
    <span data-testid={testId} className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide border rounded-sm ${meta.cls}`}>
      {meta.label}
    </span>
  );
};
