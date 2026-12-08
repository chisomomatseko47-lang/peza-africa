import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Eye, EyeOff, MessageCircle, ShoppingCart, Truck, CheckCircle, AlertCircle, ImageOff } from "lucide-react";
import { trackWhatsAppClick, whatsappHref } from "@/lib/attribution";
import { useCart } from "@/App";

import { formatK } from "@/lib/money";
interface Product {
  id: number;
  name: string;
  price: string;
  comparePrice: string | null;
  image: string;
  realPhoto: string | null;
  rating?: string;
  reviewCount?: number;
  vendor: string;
  whatsappNumber: string | null;
  laybyMonths: number | null;
  stock?: number | null;
  isDeal?: boolean;
}

interface Props {
  product: Product;
  variant?: "grid" | "horizontal";
}

export default function PremiumProductCard({ product, variant = "grid" }: Props) {
  const navigate = useNavigate();
  const { addItem } = useCart();
  const [showReal, setShowReal] = useState(false);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);

  const fmtK = formatK;
  const discount = (price: string, compare: string | null) => {
    if (!compare || Number(compare) <= Number(price)) return 0;
    return Math.round(((Number(compare) - Number(price)) / Number(compare)) * 100);
  };

  const d = discount(product.price, product.comparePrice);
  const monthly = product.laybyMonths ? Math.ceil(Number(product.price) / product.laybyMonths) : 0;
  const stock = product.stock ?? null;
  const outOfStock = stock !== null && stock <= 0;
  const lowStock = stock !== null && stock > 0 && stock <= 5;
  const imageSrc = showReal && product.realPhoto ? product.realPhoto : product.image;

  const handleWhatsApp = (e: React.MouseEvent) => {
    e.stopPropagation();
    trackWhatsAppClick(product.id);
    window.open(whatsappHref(product.whatsappNumber || "260570230160", `Hi! I'm interested in "${product.name}" on PEZA. Is it still available?`, product.id), "_blank");
  };

  return (
    <div
      className={`bg-white rounded-2xl border border-peza-cream-dark overflow-hidden cursor-pointer hover:shadow-peza transition-all hover:-translate-y-1 group w-full ${variant === "horizontal" ? "flex gap-3" : "flex flex-col h-full"}`}
      onClick={() => navigate(`/product/${product.id}`)}
    >
      <div className={`relative bg-gradient-to-br from-peza-cream to-peza-cream-dark flex-shrink-0 overflow-hidden ${variant === "horizontal" ? "w-32 h-32" : "aspect-square"}`}>
        {imageSrc && brokenSrc !== imageSrc ? (
          <img src={imageSrc} alt={product.name} loading="lazy" onError={() => setBrokenSrc(imageSrc)} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-peza-brown/40" role="img" aria-label={product.name}>
            <ImageOff className="h-8 w-8" aria-hidden />
            <span className="text-[10px] font-semibold">Photo coming soon</span>
          </div>
        )}

        <div className="absolute top-2 left-2 flex flex-col gap-1">
          {d > 0 && !showReal && (
            <span className="bg-gradient-to-r from-peza-orange to-red-500 text-white text-[10px] font-bold px-2 py-1 rounded-full shadow-sm">
              {d}% OFF
            </span>
          )}
          {product.isDeal && (
            <span className="bg-peza-brown text-white text-[9px] font-bold px-2 py-1 rounded-full">DEAL</span>
          )}
        </div>

        {product.realPhoto && (
          <button onClick={(e) => { e.stopPropagation(); setShowReal(!showReal); }} className={`absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-md transition-all ${showReal ? "bg-peza-green text-white" : "bg-white/90 text-peza-brown hover:bg-white"}`} title={showReal ? "View studio photo" : "View real photo"}>
            {showReal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}

        {showReal && product.realPhoto && <span className="absolute bottom-2 left-2 bg-peza-green text-white text-[9px] font-bold px-2 py-1 rounded-full">✓ REAL PHOTO</span>}
      </div>

      <div className={`p-3 flex flex-col flex-1 min-w-0 ${variant === "horizontal" ? "py-2" : ""}`}>
        <Link to={`/product/${product.id}`} onClick={(e) => e.stopPropagation()} className="text-[13px] font-semibold text-peza-brown line-clamp-2 leading-snug min-h-[2.75em] break-words hover:underline">{product.name}</Link>

        <div className="flex flex-wrap items-baseline gap-x-1.5 mt-2">
          <span className="text-base font-extrabold tabular-nums text-peza-orange">{fmtK(product.price)}</span>
          {product.comparePrice && <span className="text-[10px] tabular-nums text-gray-400 line-through">{fmtK(product.comparePrice)}</span>}
        </div>

        {/* Star ratings return when real, verified-purchase reviews exist. */}
        <div className="flex items-center justify-end mt-1.5 gap-2">
          {stock === null ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-peza-green"><Truck className="w-3 h-3" /> Delivery</span>
          ) : outOfStock ? (
            <span className="text-[10px] font-bold text-red-600">Out of stock</span>
          ) : lowStock ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-600"><AlertCircle className="w-3 h-3" /> {stock} left</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-peza-green"><CheckCircle className="w-3 h-3" /> In stock</span>
          )}
        </div>

        {monthly > 0 && (
          <div className="mt-2 bg-purple-50 border border-purple-100 rounded-lg px-2 py-1 leading-none">
            <span className="block text-[10px] font-semibold leading-tight text-purple-700">Pay from {formatK(monthly)}/mo × {product.laybyMonths}mo</span>
          </div>
        )}

        <div className="flex gap-2 mt-auto pt-3">
          <button disabled={outOfStock} onClick={(e) => { e.stopPropagation(); addItem(product); }} aria-label={outOfStock ? `${product.name} is sold out` : `Add ${product.name} to cart`} className="flex-1 min-w-0 min-h-[44px] px-2 bg-peza-orange text-white text-[11px] font-bold rounded-lg hover:bg-peza-orange-dark transition-colors flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed">
            {!outOfStock && <ShoppingCart className="w-3.5 h-3.5 shrink-0" />} <span className="truncate">{outOfStock ? "Sold out" : <><span className="sm:hidden">Add</span><span className="hidden sm:inline">Add to cart</span></>}</span>
          </button>
          <button onClick={handleWhatsApp} aria-label={`Ask about ${product.name} on WhatsApp`} className="shrink-0 min-h-[44px] px-3 bg-green-500 text-white text-[11px] font-bold rounded-lg hover:bg-green-600 transition-colors flex items-center justify-center gap-1">
            <MessageCircle className="w-3 h-3" /> Ask
          </button>
        </div>
      </div>
    </div>
  );
}
