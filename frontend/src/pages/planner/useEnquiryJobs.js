import { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';

// Line jobs linked to an enquiry.
export const useEnquiryJobs = (enquiryId) => {
  const [jobs, setJobs] = useState([]);
  const reload = useCallback(async () => {
    if (!enquiryId) return;
    setJobs((await api.get('/ppt/jobs', { params: { enquiry_id: enquiryId } }).catch(() => ({ data: [] }))).data);
  }, [enquiryId]);
  useEffect(() => { reload(); }, [reload]);
  return { jobs, reload };
};
