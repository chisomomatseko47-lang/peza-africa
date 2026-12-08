import { useNavigate } from "react-router";
import { Minus, Plus, Trash2, ShoppingBag, CreditCard } from "lucide-react";
import { useState } from "react";
import { useCart } from "@/App";
import { trpc } from "@/providers/trpc";
import { toast } from "sonner";
import { PAYMENT_METHODS, DEFAULT_PAYMENT_METHOD, COD_EXPLAINER, COMING_SOON_LABEL, MOBILE_MONEY_NOTE, SHIPPING_FEE_K, type PaymentMethod } from "../../shared/payments";

import { formatK } from "@/lib/money";
import { sessionIdForOrder, track } from "@/lib/attribution";
import { ga4Event, ga4Purchase } from "@/lib/ga4";
export default function Cart() {
  const navigate = useNavigate();
  const { items, removeItem, updateQuantity, total, count, clearCart } = useCart();
  const [paymentMethod] = useState<PaymentMethod>(DEFAULT_PAYMENT_METHOD);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);

  // Attribution runs beside checkout: it never blocks or changes the order.
  const linkOrder = trpc.attribution.linkOrder.useMutation({ onError: () => {} });
  const createOrder = trpc.order.create.useMutation({
    onSuccess: (order) => {
      try {
        const sessionId = sessionIdForOrder();
        if (sessionId) linkOrder.mutate({ orderId: order.id, sessionId });
        ga4Purchase({ id: order.id, orderNumber: order.orderNumber, total: order.total, items: items.map((i) => ({ id: i.productId, name: i.name, price: i.price, quantity: i.quantity })) });
      } catch { /* never block the confirmation */ }
      toast.success("Order placed — pay cash when your delivery arrives.");
      clearCart();
      navigate("/orders");
    },
    onError: (err) => {
      // Not signed in — send them to log in and back to checkout, instead
      // of leaving them stuck on a toast with no way forward.
      if (err.data?.code === "UNAUTHORIZED") {
        toast.error("Sign in to complete checkout.");
        navigate(`/login?redirect=${encodeURIComponent("/cart")}`);
        setCheckingOut(false);
        return;
      }
      toast.error(err.message || "Failed to place order. Please try again.");
      setCheckingOut(false);
    },
  });

  // Shown for the shopper's convenience only — the server recomputes every
  // price and total from the database, so this display total is never what
  // actually gets charged.
  const shipping = count > 0 ? SHIPPING_FEE_K : 0;
  const grandTotal = total + shipping;
  const deliveryWindow = count > 0 ? "2-4 business days" : "Choose products";

  const fmtK = formatK;

  const handleCheckout = () => {
    if (items.length === 0) return;
    if (deliveryAddress.trim().length < 5) {
      toast.error("Please enter a delivery address");
      return;
    }
    if (deliveryPhone.trim().length < 6) {
      toast.error("Please enter a contact phone number");
      return;
    }
    setCheckingOut(true);
    track("checkout_start", { value: total });
    ga4Event("begin_checkout", { currency: "ZMW", value: total });

    createOrder.mutate({
      paymentMethod,
      deliveryAddress: deliveryAddress.trim(),
      deliveryPhone: deliveryPhone.trim(),
      items: items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
    });
  };

  if (items.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-24 h-24 bg-peza-cream rounded-full flex items-center justify-center mb-6">
            <ShoppingBag className="w-12 h-12 text-gray-400" />
          </div>
          <h2 className="text-xl font-bold text-peza-brown">Your cart is empty</h2>
          <p className="text-sm text-gray-500 mt-2 mb-6">Add products to start shopping</p>
          <button
            onClick={() => navigate("/shop")}
            className="bg-peza-orange text-white px-8 py-3 rounded-xl font-bold text-sm hover:bg-peza-orange-dark transition-colors"
          >
            Browse Products
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 pb-8">
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-peza-orange">Cart</p>
          <h1 className="text-2xl font-extrabold text-peza-brown mt-1">
            My Cart ({count} {count === 1 ? "item" : "items"})
          </h1>
        </div>
        <div className="rounded-full border border-peza-cream-dark bg-white px-3 py-1.5 text-xs font-semibold text-peza-brown-light">
          Delivery ETA: {deliveryWindow}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cart Items */}
        <div className="lg:col-span-2 space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-peza-cream-dark p-4 flex gap-4 shadow-sm hover:shadow-md transition-shadow"
            >
              <div
                className="w-24 h-24 rounded-xl overflow-hidden bg-peza-cream flex-shrink-0 cursor-pointer"
                onClick={() => navigate(`/product/${item.productId}`)}
              >
                <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <h3
                    className="text-sm font-semibold text-peza-brown line-clamp-2 cursor-pointer hover:text-peza-orange transition-colors"
                    onClick={() => navigate(`/product/${item.productId}`)}
                  >
                    {item.name}
                  </h3>
                  <button
                    onClick={() => removeItem(item.id)}
                    className="text-red-400 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{item.vendor}</p>
                <p className="text-lg font-bold text-peza-orange mt-2">{fmtK(item.price)}</p>
                <div className="flex items-center justify-between mt-3">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      className="w-7 h-7 rounded-full border border-peza-cream-dark flex items-center justify-center hover:border-peza-orange transition-colors"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-sm font-bold w-6 text-center">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      className="w-7 h-7 rounded-full border border-peza-cream-dark flex items-center justify-center hover:border-peza-orange transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-xs font-semibold text-peza-brown-light">Subtotal {fmtK(item.price * item.quantity)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Order Summary */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="bg-white rounded-2xl border border-peza-cream-dark p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-peza-brown">Order Summary</h2>
              <span className="rounded-full bg-peza-green/10 text-peza-green px-2 py-1 text-[10px] font-bold uppercase tracking-wide">
                Secure
              </span>
            </div>

            <div className="space-y-3 mb-5">
              <div className="rounded-xl bg-peza-cream p-3 text-xs text-peza-brown-light">
                <div className="flex items-center justify-between">
                  <span>Delivery window</span>
                  <span className="font-bold text-peza-brown">{deliveryWindow}</span>
                </div>
              </div>

              <input
                type="text"
                placeholder="Delivery address (area, street, landmark)"
                className="w-full border-2 border-peza-cream-dark rounded-xl px-4 py-2.5 text-sm outline-none focus:border-peza-orange transition-colors"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
              />
              <input
                type="tel"
                placeholder="Contact phone number"
                className="w-full border-2 border-peza-cream-dark rounded-xl px-4 py-2.5 text-sm outline-none focus:border-peza-orange transition-colors"
                value={deliveryPhone}
                onChange={(e) => setDeliveryPhone(e.target.value)}
              />
            </div>

            <div className="space-y-3 border-t border-peza-cream-dark pt-4">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Subtotal</span>
                <span className="font-semibold text-peza-brown">{fmtK(total)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Shipping</span>
                <span className="font-semibold text-peza-brown">{fmtK(shipping)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Discount</span>
                <span className="font-semibold text-peza-green">-K0</span>
              </div>
              <div className="border-t border-peza-cream-dark pt-3 flex justify-between">
                <span className="font-bold text-peza-brown">Total</span>
                <span className="font-extrabold text-peza-orange text-lg">{fmtK(grandTotal)}</span>
              </div>
              <p className="text-[11px] text-gray-400">Final total is confirmed by the server at checkout.</p>
            </div>

            {/* Payment Methods: COD is the only active method at launch */}
            <div className="mt-5">
              <h3 className="text-sm font-bold text-peza-brown mb-3">Payment Method</h3>
              <div className="grid grid-cols-1 gap-2">
                {PAYMENT_METHODS.filter((m) => m.visible).map((m) => {
                  const selected = paymentMethod === m.id && m.enabled;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!m.enabled}
                      aria-disabled={!m.enabled}
                      aria-pressed={selected}
                      className={`flex items-center justify-between py-2.5 px-3 rounded-lg text-sm font-semibold border-2 transition-all ${selected ? "border-peza-orange text-peza-orange bg-orange-50" : m.enabled ? "border-peza-cream-dark text-gray-600" : "border-peza-cream-dark text-gray-400 bg-gray-50 cursor-not-allowed"}`}
                    >
                      <span>{m.label}</span>
                      {m.comingSoon && (
                        <span className="rounded-full bg-gray-200 text-gray-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">{COMING_SOON_LABEL}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-gray-500 mt-2">{COD_EXPLAINER}</p>
              <p className="text-[11px] text-gray-400 mt-1">{MOBILE_MONEY_NOTE}</p>
            </div>

            <div className="mt-5 flex gap-3">
              <button
                onClick={() => navigate("/shop")}
                className="flex-1 py-3 border border-peza-orange text-peza-orange rounded-xl font-bold text-sm hover:bg-peza-orange/5 transition-colors"
              >
                Continue Shopping
              </button>
              <button
                onClick={handleCheckout}
                disabled={checkingOut}
                className="flex-1 py-3 bg-peza-orange text-white rounded-xl font-bold text-sm hover:bg-peza-orange-dark transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <CreditCard className="w-4 h-4" />
                {checkingOut ? "Processing..." : "Checkout"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
