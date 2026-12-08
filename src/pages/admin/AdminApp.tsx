import { lazy, Suspense, useState, type ComponentType } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { LayoutDashboard, ShoppingBag, Store, Bike, Package, Users, MessageSquareWarning, History, Upload, Newspaper, Briefcase, ClipboardCheck, Building2, Flag, Bot, TrendingUp, Factory, Menu, X, ExternalLink, LogOut, ShieldAlert, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { trpc } from "@/providers/trpc";
import { Avatar } from "./ui";
import { cx } from "./format";

const Overview = lazy(() => import("./Overview"));
const Orders = lazy(() => import("./Orders"));
const Sellers = lazy(() => import("./Sellers"));
const Riders = lazy(() => import("./Riders"));
const Products = lazy(() => import("./Products"));
const People = lazy(() => import("./People"));
const Messages = lazy(() => import("./Messages"));
const Activity = lazy(() => import("./Activity"));
const Stories = lazy(() => import("./Stories"));
const Importer = lazy(() => import("../AdminProductImporter"));
const Seo = lazy(() => import("./Seo"));
const Trade = lazy(() => import("./Trade"));
const OppOverview = lazy(() => import("./Opportunities").then((m) => ({ default: m.OppOverview })));
const OppListings = lazy(() => import("./Opportunities").then((m) => ({ default: m.OppListings })));
const OppEmployers = lazy(() => import("./Opportunities").then((m) => ({ default: m.OppEmployers })));
const OppReports = lazy(() => import("./Opportunities").then((m) => ({ default: m.OppReports })));
const OppAutomation = lazy(() => import("./Opportunities").then((m) => ({ default: m.OppAutomation })));

type NavItem = { to: string; label: string; icon: ComponentType<{ className?: string }>; badge?: "sellers" | "riders" | "orders" | "messages" | "stories" | "oppListings" | "oppEmployers" | "oppReports" | "trade" };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "", items: [{ to: "/admin", label: "Overview", icon: LayoutDashboard }] },
  { group: "Commerce", items: [
    { to: "/admin/orders", label: "Orders", icon: ShoppingBag, badge: "orders" },
    { to: "/admin/products", label: "Products", icon: Package },
    { to: "/admin/import", label: "Import products", icon: Upload },
  ] },
  { group: "Partners", items: [
    { to: "/admin/sellers", label: "Sellers", icon: Store, badge: "sellers" },
    { to: "/admin/riders", label: "Riders", icon: Bike, badge: "riders" },
    { to: "/admin/suppliers-hub", label: "Suppliers Hub", icon: Factory, badge: "trade" },
  ] },
  { group: "Content", items: [{ to: "/admin/stories", label: "Stories", icon: Newspaper, badge: "stories" }] },
  { group: "Growth", items: [{ to: "/admin/seo", label: "SEO & growth", icon: TrendingUp }] },
  { group: "Opportunities", items: [
    { to: "/admin/opportunities", label: "Overview", icon: Briefcase },
    { to: "/admin/opportunities/listings", label: "Listings", icon: ClipboardCheck, badge: "oppListings" },
    { to: "/admin/opportunities/employers", label: "Employers", icon: Building2, badge: "oppEmployers" },
    { to: "/admin/opportunities/reports", label: "Reports", icon: Flag, badge: "oppReports" },
    { to: "/admin/opportunities/automation", label: "Sources & automation", icon: Bot },
  ] },
  { group: "Platform", items: [
    { to: "/admin/people", label: "Customers & staff", icon: Users },
    { to: "/admin/messages", label: "WhatsApp messages", icon: MessageSquareWarning, badge: "messages" },
    { to: "/admin/activity", label: "Activity log", icon: History },
  ] },
];

export default function AdminApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isLoading, isAuthenticated, logout } = useAuth({ redirectOnUnauthenticated: true, redirectPath: `/login?redirect=${encodeURIComponent(location.pathname)}` });
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = user?.role === "admin";
  const { data: shopBadges } = trpc.admin.badges.useQuery(undefined, { enabled: isAdmin, refetchInterval: 60_000 });
  const { data: oppBadges } = trpc.oppAdmin.badges.useQuery(undefined, { enabled: isAdmin, refetchInterval: 60_000 });
  const { data: trade } = trpc.trade.adminOverview.useQuery(undefined, { enabled: isAdmin, refetchInterval: 60_000 });
  const badges: Partial<Record<NonNullable<NavItem["badge"]>, number>> = { ...shopBadges, oppListings: oppBadges?.listings, oppEmployers: oppBadges?.employers, oppReports: oppBadges?.reports, trade: trade ? trade.verifications + trade.awaitingFunds + trade.disputes : 0 };

  if (isLoading || !isAuthenticated) return <div className="grid min-h-screen place-items-center bg-[#f7f6f4]"><Loader2 className="h-5 w-5 animate-spin text-stone-400" /></div>;
  if (!isAdmin) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f7f6f4] p-6">
        <div className="max-w-sm text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-rose-50 text-rose-600"><ShieldAlert className="h-6 w-6" /></span>
          <h1 className="mt-4 text-lg font-semibold text-stone-900">Admins only</h1>
          <p className="mt-1 text-sm text-stone-500">This account doesn't have access to PEZA Admin. Ask an existing admin to give you access.</p>
          <button onClick={() => navigate("/")} className="mt-5 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white">Back to the shop</button>
        </div>
      </div>
    );
  }

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-amber-300 to-amber-500 text-sm font-black text-stone-900">P</span>
        <div className="leading-tight"><p className="text-[15px] font-semibold tracking-tight text-white">PEZA</p><p className="text-[10px] font-medium uppercase tracking-[0.18em] text-amber-300/80">Admin console</p></div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {NAV.map((section) => (
          <div key={section.group} className="mt-4 first:mt-1">
            {section.group && <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">{section.group}</p>}
            {section.items.map(({ to, label, icon: Icon, badge }) => {
              const count = badge ? badges?.[badge] ?? 0 : 0;
              return (
                <NavLink key={to} to={to} end={to === "/admin" || to === "/admin/opportunities"} onClick={() => setMenuOpen(false)}
                  className={({ isActive }) => cx("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition", isActive ? "bg-white/[0.08] text-white" : "text-stone-400 hover:bg-white/[0.04] hover:text-stone-100")}>
                  {({ isActive }) => (<>
                    {isActive && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r bg-amber-400" />}
                    <Icon className={cx("h-4 w-4", isActive ? "text-amber-300" : "text-stone-500 group-hover:text-stone-300")} />
                    <span className="flex-1">{label}</span>
                    {count > 0 && <span className={cx("rounded-full px-1.5 py-px text-[10px] font-semibold", badge === "messages" ? "bg-rose-500/90 text-white" : "bg-amber-400 text-stone-900")}>{count}</span>}
                  </>)}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>
      <div className="border-t border-white/[0.06] p-3">
        <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] text-stone-400 hover:bg-white/[0.04] hover:text-stone-100"><ExternalLink className="h-4 w-4" /> View shop</a>
        <div className="mt-2 flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-2.5">
          <Avatar name={user?.name || user?.email} size={30} />
          <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium text-white">{user?.name || "Admin"}</p><p className="truncate text-[11px] text-stone-500">{user?.email || user?.phone}</p></div>
          <button onClick={() => logout()} title="Sign out" className="rounded-md p-1.5 text-stone-500 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#f7f6f4] text-stone-900 antialiased">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 bg-[#17110d] lg:block">{sidebar}</aside>
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-[#17110d] shadow-2xl animate-in slide-in-from-left duration-200">
            <button onClick={() => setMenuOpen(false)} className="absolute right-3 top-4 rounded-md p-1.5 text-stone-400 hover:text-white"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-stone-200/70 bg-[#f7f6f4]/85 px-4 backdrop-blur lg:hidden">
          <button onClick={() => setMenuOpen(true)} className="rounded-md p-1.5 text-stone-600 hover:bg-stone-200/60"><Menu className="h-5 w-5" /></button>
          <span className="text-sm font-semibold">PEZA Admin</span>
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Suspense fallback={<div className="grid place-items-center py-24"><Loader2 className="h-5 w-5 animate-spin text-stone-400" /></div>}>
            <Routes>
              <Route index element={<Overview />} />
              <Route path="orders" element={<Orders />} />
              <Route path="sellers" element={<Sellers />} />
              <Route path="riders" element={<Riders />} />
              <Route path="products" element={<Products />} />
              <Route path="people" element={<People />} />
              <Route path="messages" element={<Messages />} />
              <Route path="activity" element={<Activity />} />
              <Route path="stories" element={<Stories />} />
              <Route path="import" element={<Importer />} />
              <Route path="seo" element={<Seo />} />
              <Route path="suppliers-hub" element={<Trade />} />
              <Route path="opportunities" element={<OppOverview />} />
              <Route path="opportunities/listings" element={<OppListings />} />
              <Route path="opportunities/employers" element={<OppEmployers />} />
              <Route path="opportunities/reports" element={<OppReports />} />
              <Route path="opportunities/automation" element={<OppAutomation />} />
              <Route path="product-import" element={<Navigate to="/admin/import" replace />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
