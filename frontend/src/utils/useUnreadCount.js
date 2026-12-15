import { useGetUnreadCountQuery } from "@redux/api/notificationApi";

export function useUnreadCount() {
  return useGetUnreadCountQuery(undefined, { pollingInterval: 60_000, refetchOnMountOrArgChange: true,
    refetchOnFocus: true, skipPollingIfUnfocused: true });
}
