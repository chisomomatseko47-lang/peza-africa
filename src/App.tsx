import { Routes, Route, Navigate, useLocation } from "react-router";
import { useState, useEffect, createContext, useContext, lazy, Suspense } from "react";
import { Toaster, toast } from "sonner";
import Header from "./components/Header";
import BottomNav from "./components/BottomNav";
import USSDBanner from "./components/USSDBanner";
import { LanguageProvider } from "./lib/i18n";
import Home from "./pages/Home";
import Shop from "./pages/Shop";
import ProductDetail from "./pages/ProductDetail";
import Cart from "./pages/Cart";
import Orders from "./pages/Orders";
import Wallet from "./pages/Wallet";
import Chat from "./pages/Chat";
import Profile from "./pages/Profile";
import AboutUs from "./pages/AboutUs";
import Settings from "./pages/Settings";
import Language from "./pages/Language";
import Notifications from "./pages/Notifications";
import MarketPrices from "./pages/MarketPrices";
import ShippingCalc from "./pages/ShippingCalc";
import ReturnsPolicy from "./pages/ReturnsPolicy";
import Login from "./pages/Login";
import Track from "./pages/Track";
import NotFound from "./pages/NotFound";
import RequireAuth from "./components/RequireAuth";
import { track, trackPageView } from "./lib/attribution";
import { ga4Event, ga4PageView, initGa4 } from "./lib/ga4";
// Staff and seller pages: shoppers never download them.
const Vendor = lazy(() => import("./pages/Vendor"));
const HubDiscover = lazy(() => import("./pages/suppliers/Discover"));
const HubDirectory = lazy(() => import("./pages/suppliers/Directory"));
const HubSupplier = lazy(() => import("./pages/suppliers/Directory").then((m) => ({ default: m.SupplierProfile })));
const HubProduct = lazy(() => import("./pages/suppliers/ProductPage"));
const HubLandedCost = lazy(() => import("./pages/suppliers/LandedCost"));
const HubRfqs = lazy(() => import("./pages/suppliers/Rfqs"));
const HubRfqNew = lazy(() => import("./pages/suppliers/Rfqs").then((m) => ({ default: m.RfqNew })));
const HubRfq = lazy(() => import("./pages/suppliers/Rfqs").then((m) => ({ default: m.RfqDetail })));
const HubDeals = lazy(() => import("./pages/suppliers/DealRoom"));
const HubDealRoom = lazy(() => import("./pages/suppliers/DealRoom").then((m) => ({ default: m.DealRoom })));
const HubOrders = lazy(() => import("./pages/suppliers/TradeOrders"));
const HubOrder = lazy(() => import("./pages/suppliers/TradeOrders").then((m) => ({ default: m.TradeOrder })));
const HubSell = lazy(() => import("./pages/suppliers/Sell"));
const HubProductEditor = lazy(() => import("./pages/suppliers/Sell").then((m) => ({ default: m.ProductEditor })));
const RiderDashboard = lazy(() => import("./pages/RiderDashboard"));
const AdminApp = lazy(() => import("./pages/admin/AdminApp"));
const StoriesFeed = lazy(() => import("./pages/stories/StoriesFeed"));
const StoryArticle = lazy(() => import("./pages/stories/StoryArticle"));
const StoryEditor = lazy(() => import("./pages/stories/StoryEditor"));
const MyStories = lazy(() => import("./pages/stories/MyStories"));
// PEZA Opportunities
const OppDiscover = lazy(() => import("./pages/opportunities/Discover"));
const OppBrowse = lazy(() => import("./pages/opportunities/Browse"));
const OppDetail = lazy(() => import("./pages/opportunities/Detail"));
const OppApplications = lazy(() => import("./pages/opportunities/Applications"));
const OppProfile = lazy(() => import("./pages/opportunities/SeekerProfile"));
const OppCvList = lazy(() => import("./pages/opportunities/CvBuilder").then((m) => ({ default: m.CvList })));
const OppCvEditor = lazy(() => import("./pages/opportunities/CvBuilder").then((m) => ({ default: m.CvEditor })));
const OppAssistant = lazy(() => import("./pages/opportunities/Assistant"));
const OppCareer = lazy(() => import("./pages/opportunities/Career"));
const OppSafety = lazy(() => import("./pages/opportunities/Career").then((m) => ({ default: m.Safety })));
const OppPostGig = lazy(() => import("./pages/opportunities/PostGig"));
const OppEmployers = lazy(() => import("./pages/opportunities/EmployerPortal"));
const OppListingEditor = lazy(() => import("./pages/opportunities/EmployerPortal").then((m) => ({ default: m.EmployerListingEditor })));
const OppApplicants = lazy(() => import("./pages/opportunities/EmployerPortal").then((m) => ({ default: m.EmployerApplicants })));
const OppEmployerPage = lazy(() => import("./pages/opportunities/EmployerPage"));

interface CartItem { id:number; productId:number; name:string; price:number; image:string; quantity:number; vendor:string; }
interface CartContextType { items:CartItem[]; addItem:(product:{id:number;name:string;price:string|number;image:string;vendor:string},quantity?:number)=>void; removeItem:(id:number)=>void; updateQuantity:(id:number,qty:number)=>void; clearCart:()=>void; count:number; total:number; }
const CartContext=createContext<CartContextType>({items:[],addItem:()=>{},removeItem:()=>{},updateQuantity:()=>{},clearCart:()=>{},count:0,total:0});
export const useCart=()=>useContext(CartContext);
function loadCart():CartItem[]{try{const saved=localStorage.getItem("peza_cart");if(!saved)return[];const parsed=JSON.parse(saved);return Array.isArray(parsed)?parsed:[]}catch{localStorage.removeItem("peza_cart");return[];}}
export default function App(){
 const [cartItems,setCartItems]=useState<CartItem[]>(loadCart); useEffect(()=>{localStorage.setItem("peza_cart",JSON.stringify(cartItems));},[cartItems]);
 const addItem=(product:{id:number;name:string;price:string|number;image:string;vendor:string},quantity=1)=>{const priceNum=typeof product.price==="string"?parseFloat(product.price):product.price;const normalizedQty=Math.max(1,quantity);track("add_to_cart",{productId:product.id,value:priceNum*normalizedQty});ga4Event("add_to_cart",{currency:"ZMW",value:priceNum*normalizedQty,items:[{item_id:String(product.id),item_name:product.name,price:priceNum,quantity:normalizedQty}]});setCartItems(prev=>{const existing=prev.find(i=>i.productId===product.id);if(existing)return prev.map(i=>i.productId===product.id?{...i,quantity:i.quantity+normalizedQty}:i);const newItem={id:Date.now(),productId:product.id,name:product.name,price:priceNum,image:product.image,quantity:normalizedQty,vendor:product.vendor};toast.success(`${product.name} added to cart${normalizedQty>1?` (${normalizedQty})`:""}!`);return[...prev,newItem];});};
 const removeItem=(id:number)=>setCartItems(prev=>prev.filter(i=>i.id!==id)); const updateQuantity=(id:number,qty:number)=>{if(qty>=1)setCartItems(prev=>prev.map(i=>i.id===id?{...i,quantity:qty}:i));}; const clearCart=()=>setCartItems([]); const cartCount=cartItems.reduce((s,i)=>s+i.quantity,0); const cartTotal=cartItems.reduce((s,i)=>s+i.price*i.quantity,0);
 const location=useLocation();
 // Visit + page-view tracking for the shop (never the admin console).
 useEffect(()=>{if(location.pathname.startsWith("/admin"))return;initGa4();trackPageView(location.pathname);ga4PageView(location.pathname+location.search);},[location.pathname,location.search]);
 if(location.pathname==="/admin"||location.pathname.startsWith("/admin/")) return <LanguageProvider><Toaster position="top-center" richColors/><Suspense fallback={null}><Routes><Route path="/admin/*" element={<AdminApp/>}/></Routes></Suspense></LanguageProvider>;
 return <LanguageProvider><CartContext.Provider value={{items:cartItems,addItem,removeItem,updateQuantity,clearCart,count:cartCount,total:cartTotal}}><div className="min-h-screen bg-peza-cream"><Toaster position="top-center" toastOptions={{style:{background:"#3E2723",color:"#fff",border:"1px solid #FFC107"}}}/><Header/><main className="pb-nav pt-16"><USSDBanner/><Suspense fallback={null}><Routes>
 <Route path="/" element={<Home/>}/><Route path="/shop" element={<Shop/>}/>{["electronics","home","fashion","groceries","auto","beauty","baby-kids","agro"].map((slug) => <Route key={slug} path={`/${slug}`} element={<Shop key={slug} category={slug}/>}/>)}<Route path="/product/:id" element={<ProductDetail/>}/><Route path="/cart" element={<Cart/>}/><Route path="/orders" element={<RequireAuth><Orders/></RequireAuth>}/><Route path="/wallet" element={<RequireAuth><Wallet/></RequireAuth>}/><Route path="/chat" element={<Chat/>}/><Route path="/jobs" element={<Navigate to="/opportunities/jobs" replace/>}/><Route path="/opportunities" element={<OppDiscover/>}/><Route path="/opportunities/o/:slug" element={<OppDetail/>}/><Route path="/opportunities/applications" element={<RequireAuth><OppApplications/></RequireAuth>}/><Route path="/opportunities/profile" element={<RequireAuth><OppProfile/></RequireAuth>}/><Route path="/opportunities/cv" element={<RequireAuth><OppCvList/></RequireAuth>}/><Route path="/opportunities/cv/:id" element={<RequireAuth><OppCvEditor/></RequireAuth>}/><Route path="/opportunities/assistant" element={<OppAssistant/>}/><Route path="/opportunities/career" element={<OppCareer/>}/><Route path="/opportunities/safety" element={<OppSafety/>}/><Route path="/opportunities/post-gig" element={<RequireAuth><OppPostGig/></RequireAuth>}/><Route path="/opportunities/employers" element={<RequireAuth><OppEmployers/></RequireAuth>}/><Route path="/opportunities/employers/listing/:id" element={<RequireAuth><OppListingEditor/></RequireAuth>}/><Route path="/opportunities/employers/applicants/:id" element={<RequireAuth><OppApplicants/></RequireAuth>}/><Route path="/opportunities/employer/:slug" element={<OppEmployerPage/>}/><Route path="/opportunities/:department" element={<OppBrowse/>}/><Route path="/suppliers" element={<HubDiscover/>}/><Route path="/suppliers/directory" element={<HubDirectory/>}/><Route path="/suppliers/s/:slug" element={<HubSupplier/>}/><Route path="/suppliers/p/:id" element={<HubProduct/>}/><Route path="/suppliers/landed-cost" element={<HubLandedCost/>}/><Route path="/suppliers/rfqs" element={<RequireAuth><HubRfqs/></RequireAuth>}/><Route path="/suppliers/rfq/new" element={<RequireAuth><HubRfqNew/></RequireAuth>}/><Route path="/suppliers/rfq/:id" element={<RequireAuth><HubRfq/></RequireAuth>}/><Route path="/suppliers/deals" element={<RequireAuth><HubDeals/></RequireAuth>}/><Route path="/suppliers/deals/:id" element={<RequireAuth><HubDealRoom/></RequireAuth>}/><Route path="/suppliers/orders" element={<RequireAuth><HubOrders/></RequireAuth>}/><Route path="/suppliers/orders/:id" element={<RequireAuth><HubOrder/></RequireAuth>}/><Route path="/suppliers/sell" element={<RequireAuth><HubSell/></RequireAuth>}/><Route path="/suppliers/sell/product/:id" element={<RequireAuth><HubProductEditor/></RequireAuth>}/><Route path="/profile" element={<Profile/>}/><Route path="/vendor" element={<Vendor/>}/><Route path="/about" element={<AboutUs/>}/><Route path="/chilimba" element={<Navigate to="/about" replace/>}/><Route path="/settings" element={<Settings/>}/><Route path="/language" element={<Language/>}/><Route path="/notifications" element={<Notifications/>}/><Route path="/market-prices" element={<MarketPrices/>}/><Route path="/market" element={<Navigate to="/market-prices" replace/>}/><Route path="/shipping" element={<ShippingCalc/>}/><Route path="/returns" element={<ReturnsPolicy/>}/><Route path="/login" element={<Login/>}/><Route path="/track/:orderId" element={<RequireAuth><Track/></RequireAuth>}/><Route path="/rider" element={<RequireAuth><RiderDashboard/></RequireAuth>}/><Route path="/stories" element={<StoriesFeed/>}/><Route path="/stories/mine" element={<RequireAuth><MyStories/></RequireAuth>}/><Route path="/stories/write" element={<RequireAuth><StoryEditor/></RequireAuth>}/><Route path="/stories/write/:id" element={<RequireAuth><StoryEditor key="edit"/></RequireAuth>}/><Route path="/stories/:slug" element={<StoryArticle/>}/><Route path="*" element={<NotFound/>}/>
 </Routes></Suspense></main><BottomNav/></div></CartContext.Provider></LanguageProvider>;
}
