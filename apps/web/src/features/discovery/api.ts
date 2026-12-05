import {
  apiPaths,
  discoveryLeadListResponseSchema,
  discoveryOverviewResponseSchema,
  outreachListResponseSchema,
  type OutreachListResponse,
  type OutreachRadius,
  type UpdateOutreach,
  type DiscoveryLeadListResponse,
  type DiscoveryOverviewResponse,
  type DiscoveryStatus,
  type UpdateDiscoverySettings,
} from '@simplecatch/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

const dp = apiPaths.discovery;
const key = (businessId: string) => ['businesses', businessId, 'discovery'] as const;

export function useDiscoveryOverview(businessId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...key(businessId), 'overview'],
    queryFn: async (): Promise<DiscoveryOverviewResponse> =>
      discoveryOverviewResponseSchema.parse(await apiFetch<unknown>(dp.overview(businessId))),
    enabled,
  });
}

export function useDiscoveryLeads(businessId: string, status: DiscoveryStatus, enabled: boolean) {
  return useQuery({
    queryKey: [...key(businessId), 'leads', status],
    queryFn: async (): Promise<DiscoveryLeadListResponse> =>
      discoveryLeadListResponseSchema.parse(
        await apiFetch<unknown>(`${dp.leads(businessId)}?status=${status}`),
      ),
    enabled,
    // New matches arrive on the server, as often as the notification bell checks.
    refetchInterval: 30_000,
  });
}

export function useSaveDiscoverySettings(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateDiscoverySettings) =>
      apiFetch<DiscoveryOverviewResponse>(dp.settings(businessId), {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key(businessId) }),
  });
}

export function useSetDiscoveryStatus(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: DiscoveryStatus }) =>
      apiFetch<unknown>(dp.lead(businessId, id), {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key(businessId) }),
  });
}

export function useOutreach(businessId: string, town: string | null, km: OutreachRadius) {
  return useQuery({
    queryKey: [...key(businessId), 'outreach', town, km],
    queryFn: async (): Promise<OutreachListResponse> =>
      outreachListResponseSchema.parse(
        await apiFetch<unknown>(
          `${dp.outreach(businessId)}?km=${km}${town ? `&town=${encodeURIComponent(town)}` : ''}`,
        ),
      ),
  });
}

export function useMarkOutreach(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateOutreach & { id: string }) =>
      apiFetch<unknown>(dp.institution(businessId, id), {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key(businessId), 'outreach'] }),
  });
}
