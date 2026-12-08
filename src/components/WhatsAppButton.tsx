import { MessageCircle } from "lucide-react";
import { trackWhatsAppClick, whatsappHref } from "@/lib/attribution";

interface Props {
  productName: string;
  productId?: number;
  phone?: string | null;
  size?: "sm" | "md" | "lg";
  variant?: "button" | "fab";
}

export default function WhatsAppButton({ productName, productId, phone, size = "md", variant = "button" }: Props) {
  const href = whatsappHref(phone || "260570230160", `Hi! I'm interested in "${productName}" on PEZA. Is it still available?`, productId);
  const onClick = () => trackWhatsAppClick(productId);

  const sizeClasses = {
    sm: "px-3 py-1.5 text-[10px]",
    md: "px-4 py-2 text-xs",
    lg: "px-6 py-3 text-sm",
  };

  if (variant === "fab") {
    return (
      <a
        href={href}
        onClick={onClick}
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))] right-4 z-40 w-14 h-14 bg-green-500 rounded-full flex items-center justify-center text-white shadow-lg hover:bg-green-600 transition-all hover:scale-110"
        title="Chat with PEZA on WhatsApp"
        aria-label="Chat with PEZA on WhatsApp at +260 570 230 160"
      >
        <MessageCircle className="w-6 h-6" />
      </a>
    );
  }

  return (
    <a
      href={href}
        onClick={onClick}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center justify-center gap-2 bg-green-500 text-white rounded-xl font-bold ${sizeClasses[size]} hover:bg-green-600 transition-colors`}
    >
      <MessageCircle className="w-4 h-4" />
      Ask Seller
    </a>
  );
}
