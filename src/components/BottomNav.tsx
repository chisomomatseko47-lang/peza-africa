import { Link, useLocation } from "react-router";
import { Home, LayoutGrid, ShoppingCart, User, MessageCircle } from "lucide-react";
import { useCart } from "@/App";
import { useLanguage } from "@/lib/i18n";

export default function BottomNav() {
  const location = useLocation();
  const { count } = useCart();
  const { t } = useLanguage();

  const tabs = [
    { path: "/", icon: Home, label: t("nav.home") },
    { path: "/shop", icon: LayoutGrid, label: t("nav.categories") },
    { path: "/cart", icon: ShoppingCart, label: t("nav.cart"), badge: count },
    { path: "/profile", icon: User, label: t("nav.saved") },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-md border-t border-peza-cream-dark shadow-[0_-8px_26px_rgba(0,0,0,0.09)] pb-safe">
      <div className="max-w-7xl mx-auto flex items-center justify-around py-1 relative">
        {tabs.map((tab, i) => {
          const isActive = location.pathname === tab.path;
          const Icon = tab.icon;

          const whatsappFab = i === 2 && (
            <a
              key="whatsapp"
              href="https://wa.me/260570230160?text=Hi%20PEZA!"
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-w-[56px] flex-col items-center -mt-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 rounded-full"
              aria-label="Chat on WhatsApp"
            >
              <div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center text-white shadow-lg shadow-green-500/30 ring-4 ring-white hover:bg-green-600 transition-colors">
                <MessageCircle className="w-6 h-6" />
              </div>
              <span className="text-[10px] font-medium text-green-700 mt-0.5 max-w-[68px] text-center leading-[1.1] line-clamp-2">{t("nav.chat")}</span>
            </a>
          );

          return (
            <div key={tab.path} className="contents">
              <Link
                to={tab.path}
                className={`flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 px-2 rounded-lg transition-colors relative ${isActive ? "text-peza-orange" : "text-gray-400 hover:text-gray-600"}`}
                aria-label={tab.label}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 bg-peza-orange text-white text-[9px] font-bold rounded-full flex items-center justify-center px-1">
                      {tab.badge > 99 ? "99+" : tab.badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] font-medium max-w-[68px] text-center leading-[1.1] line-clamp-2 ${isActive ? "text-peza-orange" : ""}`}>
                  {tab.label}
                </span>
                {isActive && (
                  <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-5 h-0.5 bg-peza-orange rounded-b" />
                )}
              </Link>
              {whatsappFab}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
