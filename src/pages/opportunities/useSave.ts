import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";

/** Saved-opportunity state for cards. Signed-out people are sent to sign in, then back. */
export function useSaveToggle() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const utils = trpc.useUtils();
  const { data } = trpc.opps.saved.useQuery(undefined, { enabled: isAuthenticated, staleTime: 60_000 });
  const savedIds = useMemo(() => new Set((data ?? []).map((s) => s.id)), [data]);
  const m = trpc.opps.toggleSave.useMutation({
    onSuccess: (r) => { toast.success(r.saved ? "Saved. Find it in My applications → Saved." : "Removed from saved"); void utils.opps.saved.invalidate(); void utils.opps.bySlug.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const toggle = (id: number) => {
    if (!isAuthenticated) { navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`); return; }
    m.mutate({ id });
  };
  return { savedIds, toggle, pending: m.isPending };
}
