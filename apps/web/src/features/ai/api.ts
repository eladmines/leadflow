import {
  aiAskResponseSchema,
  aiOverviewResponseSchema,
  aiSettingsResponseSchema,
  apiPaths,
  suggestReplyResponseSchema,
  type AiAskRequest,
  type AiAskResponse,
  type AiOverviewResponse,
  type AiSettingsResponse,
  type SuggestReplyResponse,
  type UpdateAiSettingsRequest,
} from '@simplecatch/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

/** F16: the AI assistant's settings, this month's usage and whether the server has AI at all. */
export const aiOverviewKey = (businessId: string) => ['businesses', businessId, 'ai'] as const;

export function useAiOverview(businessId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: aiOverviewKey(businessId),
    queryFn: async (): Promise<AiOverviewResponse> =>
      aiOverviewResponseSchema.parse(await apiFetch<unknown>(apiPaths.ai.overview(businessId))),
    enabled,
  });
}

/** PUT the whole settings object (both keys required); the overview is refetched after. */
export function useUpdateAiSettings(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateAiSettingsRequest): Promise<AiSettingsResponse> =>
      aiSettingsResponseSchema.parse(
        await apiFetch<unknown>(apiPaths.ai.settings(businessId), {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      ),
    onSuccess: ({ settings }) =>
      queryClient.setQueryData<AiOverviewResponse>(aiOverviewKey(businessId), (old) =>
        old ? { ...old, settings } : old,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiOverviewKey(businessId) }),
  });
}

/**
 * Drafts a reply for the lead's WhatsApp thread (D-228: it only drafts, a person sends). Every
 * attempt may change the month's usage, so the overview is refetched afterwards; an `AI_DISABLED`
 * answer refetches it too, which hides the button.
 */
export function useSuggestReply(businessId: string, leadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<SuggestReplyResponse> =>
      suggestReplyResponseSchema.parse(
        await apiFetch<unknown>(apiPaths.ai.suggestReply(businessId, leadId), { method: 'POST' }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiOverviewKey(businessId) }),
  });
}

/**
 * "שאל את העסק" (F16 slice 2): one question with the earlier turns as history. Nothing is kept on
 * the server; the overview is refetched afterwards for the questions usage.
 */
export function useAskBusiness(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: AiAskRequest): Promise<AiAskResponse> =>
      aiAskResponseSchema.parse(
        await apiFetch<unknown>(apiPaths.ai.ask(businessId), {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiOverviewKey(businessId) }),
  });
}
