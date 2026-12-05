import {
  apiPaths,
  discoveryGroupListResponseSchema,
  discoveryLeadListResponseSchema,
  type DiscoveryGroup,
  type DiscoveryGroupListResponse,
  discoveryOverviewResponseSchema,
  outreachListResponseSchema,
  type OutreachListResponse,
  type InstitutionKind,
  type UpdateOutreach,
  type DiscoveryLeadListResponse,
  type DiscoveryOverviewResponse,
  type DiscoveryStatus,
  type UpdateDiscoverySettings,
} from '@simplecatch/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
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

export type OutreachFilters = {
  town: string | null;
  km: number;
  kind: InstitutionKind | '';
  q: string;
};

/** Pages of institutions; the next one is asked for as the list is scrolled. */
export function useOutreach(businessId: string, { town, km, kind, q }: OutreachFilters) {
  return useInfiniteQuery({
    queryKey: [...key(businessId), 'outreach', town, km, kind, q],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<OutreachListResponse> => {
      const params = new URLSearchParams({ km: String(km), offset: String(pageParam) });
      if (town) params.set('town', town);
      if (kind) params.set('kind', kind);
      if (q) params.set('q', q);
      return outreachListResponseSchema.parse(
        await apiFetch<unknown>(`${dp.outreach(businessId)}?${params}`),
      );
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.institutions.length, 0);
      return last.institutions.length && loaded < last.total ? loaded : undefined;
    },
    // The filters stay on screen while a new choice loads.
    placeholderData: keepPreviousData,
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

export function useDiscoveryGroups(businessId: string) {
  return useQuery({
    queryKey: [...key(businessId), 'groups'],
    queryFn: async (): Promise<DiscoveryGroupListResponse> =>
      discoveryGroupListResponseSchema.parse(await apiFetch<unknown>(dp.groups(businessId))),
  });
}

export type GroupMark = Pick<DiscoveryGroup, 'joined' | 'note' | 'lastPostedAt'>;

export function useMarkGroup(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...mark }: GroupMark & { id: string }) =>
      apiFetch<unknown>(dp.group(businessId, id), {
        method: 'PUT',
        body: JSON.stringify(mark),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...key(businessId), 'groups'] }),
  });
}
