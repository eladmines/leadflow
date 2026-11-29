import { apiPaths, type KnowledgeResponse, type UpdateKnowledgeRequest } from '@simplecatch/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

/** D-225: Settings → "ידע על העסק". */
const knowledgeKey = (businessId: string) => ['businesses', businessId, 'knowledge'] as const;

export function useKnowledge(businessId: string) {
  return useQuery({
    queryKey: knowledgeKey(businessId),
    queryFn: () => apiFetch<KnowledgeResponse>(apiPaths.knowledge.detail(businessId)),
  });
}

export function useSaveKnowledge(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateKnowledgeRequest) =>
      apiFetch<KnowledgeResponse>(apiPaths.knowledge.detail(businessId), {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => queryClient.setQueryData(knowledgeKey(businessId), data),
  });
}
