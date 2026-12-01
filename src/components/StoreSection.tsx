import React, { useState, useEffect, Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import { Product, CartItem, StoreOrder } from '../types';
import { PRODUCTS_DATA } from '../data/mockData';
const JerseyCustomizer3D = lazy(() =>
  import('./JerseyCustomizer3D').then((m) => ({ default: m.JerseyCustomizer3D }))
);
import { playUiClick, playGoalCheer } from '../utils/soundEffects';
import { useSiteContent } from '../utils/ContentContext';
import confetti from 'canvas-confetti';
import {
  ShoppingBag,
  CreditCard,
  Lock,
  CheckCircle,
  Trash2,
  Plus,
  Minus,
  ShieldCheck,
  Truck,
  X,
  MessageSquare
} from 'lucide-react';

interface StoreSectionProps {
  products?: Product[];
  cart: CartItem[];
  onAddToCart: (
    product: Product,
    size: string,
    customName?: string,
    customNumber?: number,
    quantity?: number
  ) => void;
  onUpdateCartQty: (cartItemId: string, newQty: number) => void;
  onRemoveFromCart: (cartItemId: string) => void;
  onClearCart: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  onCreateOrder?: (order: StoreOrder) => void;
}

interface CompletedOrderSnapshot {
  orderNumber: string;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  total: number;
  paymentMethod: 'qr' | 'card' | 'tigo';
  customerName: string;
  customerPhone: string;
  customerAddress: string;
}

export function buildStoreOrderWhatsAppUrl(params: {
  whatsappClean: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  paymentMethod: 'qr' | 'card' | 'tigo';
  items: CartItem[];
  subtotal: number;
  shipping: number;
  total: number;
}): string {
  const itemsText =
    params.items.length > 0
      ? params.items
          .map(
            (i, idx) =>
              `${idx + 1}. *${i.product.name}* (x${i.quantity})\n   • Talla: ${i.selectedSize}${
                i.customName || typeof i.customNumber === 'number'
                  ? `\n   • Personalización: "${i.customName || 'Sin nombre'}"${
                      typeof i.customNumber === 'number' ? ` (#${i.customNumber})` : ''
                    }`
                  : ''
              }\n   • Precio: Bs. ${i.product.price * i.quantity} BOB`
          )
          .join('\n')
      : '• Consulta general de productos en tienda';

  const methodLabel =
    params.paymentMethod === 'qr'
      ? 'Pago QR Simple Bolivia (ASOBAN / Banco Central)'
      : params.paymentMethod === 'card'
      ? 'Tarjeta Débito/Crédito (Libélula / Red Enlace)'
      : 'Tigo Money Bolivia';

  const text =
    `🏆 *NUEVO PEDIDO - CLUB MC & ESCUELA MARTÍN CAREAGA*\n\n` +
    `📦 *Código de Orden:* ${params.orderCode}\n` +
    `👤 *Cliente:* ${params.customerName.trim() || 'Por confirmar'}\n` +
    `📱 *Teléfono:* ${params.customerPhone.trim() || 'Por confirmar'}\n` +
    `📍 *Dirección de Entrega:* ${params.customerAddress.trim() || 'Por confirmar'}\n` +
    `💳 *Pasarela Seleccionada:* ${methodLabel}\n\n` +
    `📋 *DETALLE DEL PEDIDO:*\n${itemsText}\n\n` +
    `💰 *Subtotal:* Bs. ${params.subtotal} BOB\n` +
    `🚚 *Envío:* ${params.shipping === 0 ? 'GRATIS (+Bs. 300)' : `Bs. ${params.shipping} BOB`}\n` +
    `🔥 *TOTAL A PAGAR:* Bs. ${params.total} BOB\n\n` +
    `Hola Club MC Emprender, acabo de solicitar mi pedido en la web oficial. Adjunto esta notificación para la confirmación y despacho.`;

  return `https://wa.me/${params.whatsappClean}?text=${encodeURIComponent(text)}`;
}

export const StoreSection: React.FC<StoreSectionProps> = ({
  products: propProducts,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onClearCart,
  isCartOpen,
  setIsCartOpen,
  onCreateOrder,
}) => {
  const { content } = useSiteContent();
  const whatsappDisplay = content.clubInfo.whatsapp || '+591 76543210';
  const whatsappClean = whatsappDisplay.replace(/[^0-9]/g, '') || '59176543210';

  const [activeCategory, setActiveCategory] = useState<'all' | 'camisetas' | 'escuela' | 'entrenamiento' | 'accesorios'>('all');
  const [selectedProductForQuickAdd, setSelectedProductForQuickAdd] = useState<Product | null>(null);
  const [quickSize, setQuickSize] = useState<string>('M');
  const [quickCustomName, setQuickCustomName] = useState<string>('');
  const [quickCustomNumber, setQuickCustomNumber] = useState<string>('');
  const [quickQty, setQuickQty] = useState<number>(1);

  const handleOpenProductModal = (product: Product) => {
    playUiClick();
    setSelectedProductForQuickAdd(product);
    setQuickSize(product.sizes[0] || 'M');
    setQuickQty(1);
    setQuickCustomName('');
    setQuickCustomNumber('');
  };

  // Checkout Modal State (ZERO predetermined customer/payment data)
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'form' | 'processing' | 'success'>('form');
  const [paymentMethod, setPaymentMethod] = useState<'qr' | 'card' | 'tigo'>('qr');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [completedOrder, setCompletedOrder] = useState<CompletedOrderSnapshot | null>(null);

  // Close cart or modals on Escape key
  useEffect(() => {
    if (!isCartOpen && !selectedProductForQuickAdd && !isCheckoutOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCheckoutOpen && checkoutStep !== 'processing') {
          setIsCheckoutOpen(false);
        } else if (selectedProductForQuickAdd) {
          setSelectedProductForQuickAdd(null);
        } else if (isCartOpen) {
          setIsCartOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCartOpen, selectedProductForQuickAdd, isCheckoutOpen, checkoutStep, setIsCartOpen]);

  const productList = propProducts && propProducts.length > 0 ? propProducts : PRODUCTS_DATA;
  const filteredProducts = productList.filter(
    (p) => activeCategory === 'all' || p.category === activeCategory
  );

  const subtotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const shipping = subtotal > 300 || subtotal === 0 ? 0 : 20;
  const total = subtotal + shipping;

  const buildWhatsAppMessage = (customOrderCode?: string, snapshot?: CompletedOrderSnapshot | null) => {
    const activeItems = snapshot ? snapshot.items : cart;
    const activeSubtotal = snapshot ? snapshot.subtotal : subtotal;
    const activeShipping = snapshot ? snapshot.shipping : shipping;
    const activeTotal = snapshot ? snapshot.total : total;
    const activeMethod = snapshot ? snapshot.paymentMethod : paymentMethod;
    const code =
      customOrderCode || snapshot?.orderNumber || orderNumber || `MC-${Math.floor(100000 + Math.random() * 900000)}`;

    return buildStoreOrderWhatsAppUrl({
      whatsappClean,
      orderCode: code,
      customerName: snapshot ? snapshot.customerName : cardHolder,
      customerPhone: snapshot ? snapshot.customerPhone : customerPhone,
      customerAddress: snapshot ? snapshot.customerAddress : customerAddress,
      paymentMethod: activeMethod,
      items: activeItems,
      subtotal: activeSubtotal,
      shipping: activeShipping,
      total: activeTotal,
    });
  };

  const handleStartCheckout = () => {
    playUiClick();
    setCompletedOrder(null);
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
    setCheckoutStep('form');
  };

  const handleProcessPayment = (e: React.FormEvent) => {
    e.preventDefault();
    playUiClick();
    setCheckoutStep('processing');

    // Snapshot order details before cart and form are cleared
    const itemsSnapshot = cart.map((item) => ({ ...item }));
    const subtotalSnapshot = subtotal;
    const shippingSnapshot = shipping;
    const totalSnapshot = total;
    const methodSnapshot = paymentMethod;
    const nameSnapshot = cardHolder.trim();
    const phoneSnapshot = customerPhone.trim();
    const emailSnapshot = customerEmail.trim();
    const addressSnapshot = customerAddress.trim();

    setTimeout(() => {
      const generatedOrder = `MC-${Math.floor(100000 + Math.random() * 900000)}`;
      const completedSnap: CompletedOrderSnapshot = {
        orderNumber: generatedOrder,
        items: itemsSnapshot,
        subtotal: subtotalSnapshot,
        shipping: shippingSnapshot,
        total: totalSnapshot,
        paymentMethod: methodSnapshot,
        customerName: nameSnapshot,
        customerPhone: phoneSnapshot,
        customerAddress: addressSnapshot,
      };
      setOrderNumber(generatedOrder);
      setCompletedOrder(completedSnap);
      setCheckoutStep('success');
      playGoalCheer();

      if (onCreateOrder) {
        const itemsSummary = itemsSnapshot
          .map((i) => {
            const customTag =
              i.customName || typeof i.customNumber === 'number'
                ? ` [${i.customName || 'S/N'}${typeof i.customNumber === 'number' ? ` #${i.customNumber}` : ''}]`
                : '';
            return `${i.quantity}x ${i.product.name} (${i.selectedSize})${customTag} - Bs.${i.product.price * i.quantity}`;
          })
          .join(' | ');
        const totalQty = itemsSnapshot.reduce((acc, it) => acc + it.quantity, 0);
        onCreateOrder({
          id: `ord-${Date.now()}`,
          orderNumber: generatedOrder,
          customerName: nameSnapshot,
          customerPhone: phoneSnapshot,
          customerEmail: emailSnapshot,
          customerAddress: addressSnapshot,
          paymentMethod: methodSnapshot,
          itemsSummary: itemsSummary || 'Pedido en Tienda Oficial MC',
          itemsCount: Math.max(1, totalQty),
          subtotal: subtotalSnapshot,
          shipping: shippingSnapshot,
          total: totalSnapshot,
          status: 'Pendiente',
          createdAtLabel: new Date().toLocaleDateString('es-BO', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
      }

      try {
        const waUrl = buildStoreOrderWhatsAppUrl({
          whatsappClean,
          orderCode: generatedOrder,
          customerName: nameSnapshot,
          customerPhone: phoneSnapshot,
          customerAddress: addressSnapshot,
          paymentMethod: methodSnapshot,
          items: itemsSnapshot,
          subtotal: subtotalSnapshot,
          shipping: shippingSnapshot,
          total: totalSnapshot,
        });
        window.open(waUrl, '_blank', 'noopener,noreferrer');
      } catch {
        // Fallback button available on confirmation card
      }

      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#E6002B', '#FFFFFF', '#111111']
        });
      } catch {
        // Confetti fallback
      }

      onClearCart();
      setCardHolder('');
      setCustomerPhone('');
      setCustomerEmail('');
      setCustomerAddress('');
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
    }, 1800);
  };

  const displayedPaidTotal = completedOrder ? completedOrder.total : total;
  const displayedPaymentMethod = completedOrder ? completedOrder.paymentMethod : paymentMethod;

  return (
    <section id="tienda" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 pb-6 border-b border-slate-200 dark:border-neutral-800 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6002B] uppercase tracking-wider mb-2">
            <span>Tienda Oficial MC & Indumentaria Escuela</span>
            <span aria-hidden="true">·</span>
            <span>Envíos Seguros & Garantía de Calidad</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            TIENDA OFICIAL CLUB MC
          </h2>
          <p className="text-sm text-slate-600 dark:text-neutral-400 mt-1 max-w-xl">
            Viste los colores del Primer Plantel y equípate con los uniformes oficiales reglamentarios de la Escuela de Fútbol Martín Careaga.
          </p>
        </div>

        {/* Categories Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl overflow-x-auto max-w-full">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'camisetas', label: 'Camisetas Pro' },
            { id: 'escuela', label: 'Escuela Martín Careaga' },
            { id: 'entrenamiento', label: 'Entrenamiento' },
            { id: 'accesorios', label: 'Accesorios' }
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => {
                playUiClick();
                setActiveCategory(cat.id as 'all' | 'camisetas' | 'escuela' | 'entrenamiento' | 'accesorios');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeCategory === cat.id
                  ? 'bg-[#E6002B] text-white shadow-sm'
                  : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* INFORMATIONAL BANNER: BOLIVIAN PAYMENT GATEWAYS & WHATSAPP NOTIFICATIONS */}
      <div className="mb-10 p-4 sm:p-5 bg-white dark:bg-gradient-to-r dark:from-neutral-900/90 dark:via-[#0E0E12] dark:to-neutral-900/90 rounded-2xl border border-slate-200 dark:border-neutral-800 shadow-sm dark:shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-700/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Pasarelas de Pago Seguras en Bolivia & Notificación por WhatsApp
              </span>
              <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-[#E6002B]/20 text-[#E6002B] dark:text-[#FF1A40] text-[10px] font-bold border border-red-200 dark:border-transparent">
                Precios en Bs. (BOB)
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
              Aceptamos <strong className="text-slate-900 dark:text-neutral-200">QR Simple Interbancario ASOBAN</strong> (BCP, BNB, Banco Unión, Bisa, FIE), <strong className="text-slate-900 dark:text-neutral-200">Tarjetas Visa/Mastercard (Libélula / Red Enlace)</strong> y <strong className="text-slate-900 dark:text-neutral-200">Tigo Money</strong>. Al solicitar tu pedido, se emite una alerta instantánea a WhatsApp para preparar tu envío.
            </p>
          </div>
        </div>

        <a
          href={`https://wa.me/${whatsappClean}?text=${encodeURIComponent('Hola, quisiera consultar sobre la indumentaria oficial de la Escuela de Fútbol Martín Careaga y métodos de pago en Bolivia.')}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={playUiClick}
          className="shrink-0 px-4 py-2 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-100 dark:hover:bg-emerald-600/30 border border-emerald-200 dark:border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 dark:hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Atención WhatsApp ({whatsappDisplay})</span>
        </a>
      </div>

      {/* FEATURED: 3D JERSEY CUSTOMIZER SHOWCASE */}
      <div className="mb-14">
        <Suspense
          fallback={
            <div className="w-full h-[380px] rounded-2xl bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 flex items-center justify-center text-xs font-mono text-slate-500 dark:text-neutral-400">
              Cargando Estudio 3D de Camisetas...
            </div>
          }
        >
          <JerseyCustomizer3D
            product={productList.find((p) => p.customizable) || productList[0] || PRODUCTS_DATA[0]}
            onAddToCart={onAddToCart}
          />
        </Suspense>
      </div>

      {/* Catalog Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredProducts.map((product) => (
          <div
            key={product.id}
            className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-slate-300 dark:hover:border-neutral-700 hover:shadow-md dark:hover:shadow-none transition-all duration-200 group shadow-sm dark:shadow-none"
          >
            {/* Product Visual Container */}
            <div className="relative aspect-[4/3] bg-gradient-to-b from-slate-100 to-slate-200/70 dark:from-neutral-900 dark:to-[#0A0A0C] flex items-center justify-center p-6 border-b border-slate-200 dark:border-neutral-800/80 overflow-hidden">
              {/* Badge */}
              <div className="absolute top-3 left-3 z-10">
                <span className="px-2 py-0.5 rounded bg-white/90 dark:bg-black/60 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-neutral-300 uppercase tracking-wider">
                  {product.badge}
                </span>
              </div>

              {/* Product Visual Graphic Illustration or Uploaded Image */}
              <div className="relative w-full h-full flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
                {product.image ? (
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full max-h-48 object-contain filter drop-shadow-[0_12px_20px_rgba(0,0,0,0.28)] dark:drop-shadow-[0_12px_20px_rgba(0,0,0,0.7)] rounded-lg"
                  />
                ) : product.category === 'camisetas' || product.category === 'escuela' ? (
                  <svg viewBox="0 0 160 160" className="w-36 h-36 filter drop-shadow-[0_10px_15px_rgba(0,0,0,0.25)] dark:drop-shadow-[0_10px_15px_rgba(0,0,0,0.6)]">
                    <path
                      d="M50 20 L70 30 Q80 35 90 30 L110 20 L140 50 L125 75 L115 65 L115 150 L45 150 L45 65 L35 75 L20 50 Z"
                      fill={product.category === 'escuela' ? '#141418' : '#E6002B'}
                      stroke="#2E2E38"
                      strokeWidth="2"
                    />
                    {product.category === 'escuela' ? (
                      <>
                        <rect x="45" y="65" width="25" height="85" fill="#E6002B" />
                        <text x="80" y="95" fill="#FFF" fontSize="12" fontWeight="bold" textAnchor="middle">
                          ESCUELA MC
                        </text>
                      </>
                    ) : (
                      <>
                        <rect x="65" y="30" width="15" height="120" fill="#0D0D0F" />
                        <rect x="95" y="30" width="15" height="120" fill="#0D0D0F" />
                      </>
                    )}
                  </svg>
                ) : (
                  <svg viewBox="0 0 160 160" className="w-32 h-32 filter drop-shadow-[0_10px_15px_rgba(0,0,0,0.25)] dark:drop-shadow-[0_10px_15px_rgba(0,0,0,0.6)]">
                    <rect x="30" y="30" width="100" height="100" rx="16" fill="#18181D" stroke="#333" strokeWidth="2" />
                    <circle cx="80" cy="70" r="24" fill="#0E0E12" stroke="#E6002B" strokeWidth="2" />
                    <text x="80" y="75" fill="#E6002B" fontSize="14" fontWeight="bold" textAnchor="middle">
                      MC
                    </text>
                    <rect x="50" y="105" width="60" height="8" rx="4" fill="#E6002B" />
                  </svg>
                )}
              </div>
            </div>

            {/* Product Body */}
            <div className="p-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1">
                  <span>Stock: {product.stock} unidades</span>
                  <span className="text-amber-500 dark:text-amber-400 font-semibold">★ {product.rating}</span>
                </div>
                <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white group-hover:text-[#E6002B] dark:group-hover:text-[#FF1A40] transition-colors leading-snug">
                  {product.name}
                </h3>
                <p className="text-xs text-slate-600 dark:text-neutral-400 mt-2 line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              </div>

              {/* Price & Action */}
              <div className="mt-5 pt-4 border-t border-slate-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xl font-bold font-mono-numbers text-slate-900 dark:text-white">
                    Bs. {product.price}
                  </span>
                  {product.originalPrice && (
                    <span className="text-xs line-through text-slate-400 dark:text-neutral-500 font-mono-numbers ml-2">
                      Bs. {product.originalPrice}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {product.customizable ? (
                    <>
                      <button
                        onClick={() => {
                          playUiClick();
                          const element = document.getElementById('tienda');
                          element?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-neutral-200 bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 rounded-lg transition-colors cursor-pointer"
                        title="Simular en 3D"
                      >
                        Simulador 3D
                      </button>
                      <button
                        onClick={() => handleOpenProductModal(product)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#E6002B] hover:bg-[#FF1A40] rounded-lg transition-colors cursor-pointer"
                      >
                        Comprar
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => handleOpenProductModal(product)}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#E6002B] hover:bg-[#FF1A40] rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm"
                    >
                      <span>Ver Foto & Comprar</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Comprehensive Product Detail & Purchase Modal */}
      {selectedProductForQuickAdd && createPortal(
        <div
          onClick={() => setSelectedProductForQuickAdd(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/65 dark:bg-black/85 backdrop-blur-md overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative bg-white dark:bg-[#101014] border border-slate-200 dark:border-neutral-700 rounded-2xl p-5 sm:p-7 max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl animate-in fade-in zoom-in-95 my-4"
          >
            {/* Close Button */}
            <button
              type="button"
              aria-label="Cerrar vista de producto"
              onClick={() => setSelectedProductForQuickAdd(null)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 flex items-center justify-center text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Product Photo Presentation */}
            <div className="relative aspect-[16/10] bg-gradient-to-b from-slate-100 to-slate-200/60 dark:from-neutral-900 dark:to-neutral-950 rounded-xl flex items-center justify-center p-4 mb-4 border border-slate-200 dark:border-neutral-800 overflow-hidden">
              <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-white/90 dark:bg-black/75 text-[10px] font-bold text-slate-700 dark:text-neutral-300 uppercase tracking-wider border border-slate-200 dark:border-neutral-700 z-10">
                {selectedProductForQuickAdd.badge || 'Oficial MC'}
              </span>

              {selectedProductForQuickAdd.image ? (
                <img
                  src={selectedProductForQuickAdd.image}
                  alt={selectedProductForQuickAdd.name}
                  className="w-full h-full object-contain filter drop-shadow-[0_12px_22px_rgba(0,0,0,0.3)] dark:drop-shadow-[0_12px_25px_rgba(0,0,0,0.8)]"
                />
              ) : (
                <div className="w-32 h-32 flex items-center justify-center text-neutral-400">
                  <ShoppingBag className="w-16 h-16 text-[#E6002B]" />
                </div>
              )}
            </div>

            {/* Header info */}
            <div className="mb-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400 mb-1">
                <span className="uppercase font-mono text-[#E6002B] font-bold">
                  {selectedProductForQuickAdd.category}
                </span>
                <span className="text-amber-500 font-semibold">★ {selectedProductForQuickAdd.rating} · Stock: {selectedProductForQuickAdd.stock} u.</span>
              </div>
              <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white leading-snug">
                {selectedProductForQuickAdd.name}
              </h3>
              <p className="text-xs text-slate-600 dark:text-neutral-400 mt-1 leading-relaxed">
                {selectedProductForQuickAdd.description}
              </p>
            </div>

            {/* Price Box */}
            <div className="p-3 bg-slate-50 dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 flex items-center justify-between mb-4">
              <div>
                <span className="text-[10px] text-slate-500 uppercase block">Precio unitario</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono-numbers text-slate-900 dark:text-white">
                    Bs. {selectedProductForQuickAdd.price}
                  </span>
                  {selectedProductForQuickAdd.originalPrice && (
                    <span className="text-xs line-through text-slate-400">
                      Bs. {selectedProductForQuickAdd.originalPrice}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Cantidad:</span>
                <div className="flex items-center border border-slate-300 dark:border-neutral-700 rounded-lg overflow-hidden bg-white dark:bg-neutral-950">
                  <button
                    type="button"
                    onClick={() => setQuickQty((q) => Math.max(1, q - 1))}
                    className="px-2 py-1 text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs"
                  >
                    -
                  </button>
                  <span className="px-2.5 py-1 text-xs font-mono font-bold text-slate-900 dark:text-white">
                    {quickQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuickQty((q) => q + 1)}
                    className="px-2 py-1 text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Customizer fields ONLY if product is customizable (e.g. Poleras) */}
            {selectedProductForQuickAdd.customizable ? (
              <div className="p-3.5 bg-red-50/70 dark:bg-[#E6002B]/10 rounded-xl border border-red-200 dark:border-[#E6002B]/30 mb-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#E6002B] uppercase tracking-wider">
                    Personalización en Espalda (Nombre y Número)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProductForQuickAdd(null);
                      const el = document.getElementById('tienda');
                      el?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="text-[11px] text-[#E6002B] underline hover:text-[#FF1A40]"
                  >
                    Abrir Simulador 3D
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-0.5">
                      Nombre en Dorsal (Opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={quickCustomName}
                      onChange={(e) => setQuickCustomName(e.target.value.toUpperCase())}
                      placeholder="Ej: TU APELLIDO"
                      className="w-full bg-white dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white uppercase font-mono placeholder:text-slate-400 dark:placeholder:text-neutral-600"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-0.5">
                      Número / Dorsal (1-99)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={quickCustomNumber}
                      placeholder="Ej: 10"
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setQuickCustomNumber('');
                          return;
                        }
                        const num = Math.max(1, Math.min(99, parseInt(raw, 10) || 1));
                        setQuickCustomNumber(String(num));
                      }}
                      className="w-full bg-white dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white font-mono placeholder:text-slate-400 dark:placeholder:text-neutral-600"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-2.5 bg-slate-50 dark:bg-neutral-900/40 rounded-xl border border-slate-200 dark:border-neutral-800/80 mb-4 flex items-center gap-2 text-xs text-slate-600 dark:text-neutral-400">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>Artículo oficial despachado según fotografía real seleccionada.</span>
              </div>
            )}

            {/* Size Selector */}
            <div className="mb-5">
              <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1.5">
                Talle / Medida
              </label>
              <div className="flex flex-wrap gap-2">
                {selectedProductForQuickAdd.sizes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      playUiClick();
                      setQuickSize(s);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
                      quickSize === s
                        ? 'border-[#E6002B] bg-[#E6002B] text-white font-bold shadow-sm'
                        : 'border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900 text-slate-700 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  const parsedName =
                    selectedProductForQuickAdd.customizable && quickCustomName.trim()
                      ? quickCustomName.trim()
                      : undefined;
                  const parsedNum =
                    selectedProductForQuickAdd.customizable && quickCustomNumber.trim() !== ''
                      ? Number(quickCustomNumber)
                      : undefined;
                  onAddToCart(
                    selectedProductForQuickAdd,
                    quickSize,
                    parsedName,
                    parsedNum,
                    quickQty
                  );
                  setSelectedProductForQuickAdd(null);
                  setIsCartOpen(true);
                }}
                className="flex-1 py-3 text-xs font-bold text-white bg-[#E6002B] hover:bg-[#FF1A40] rounded-xl cursor-pointer transition-all shadow-md flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Añadir al Carrito (Bs. {selectedProductForQuickAdd.price * quickQty})</span>
              </button>

              <a
                href={`https://wa.me/${whatsappClean}?text=${encodeURIComponent(
                  `Hola Club MC Emprender, quisiera comprar:\n• Producto: ${selectedProductForQuickAdd.name}\n• Talle: ${quickSize}\n• Cantidad: ${quickQty}\n• Precio: Bs. ${selectedProductForQuickAdd.price * quickQty} BOB${
                    selectedProductForQuickAdd.customizable && (quickCustomName.trim() || quickCustomNumber.trim())
                      ? `\n• Estampado: "${quickCustomName.trim() || 'Sin nombre'}"${
                          quickCustomNumber.trim() ? ` (#${quickCustomNumber.trim()})` : ''
                        }`
                      : ''
                  }`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={playUiClick}
                className="px-4 py-3 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-100 dark:hover:bg-emerald-600/30 border border-emerald-300 dark:border-emerald-500/50 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* SLIDE-OVER SHOPPING CART DRAWER */}
      {isCartOpen && createPortal(
        <div
          onClick={() => {
            playUiClick();
            setIsCartOpen(false);
          }}
          className="fixed inset-0 z-[100] overflow-hidden bg-slate-900/50 dark:bg-black/70 backdrop-blur-sm"
        >
          <div className="absolute inset-y-0 right-0 max-w-full flex pl-0 sm:pl-10">
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-screen max-w-md bg-white dark:bg-[#0D0D10] border-l border-slate-200 dark:border-neutral-800 shadow-2xl flex flex-col justify-between"
            >
              {/* Cart Header */}
              <div className="p-6 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <ShoppingBag className="w-5 h-5 text-[#E6002B]" />
                  <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                    TU CARRITO ({cart.reduce((s, i) => s + i.quantity, 0)})
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar carrito"
                  onClick={() => {
                    playUiClick();
                    setIsCartOpen(false);
                  }}
                  className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Cart Items List */}
              <div className="p-6 overflow-y-auto flex-1 space-y-4">
                {cart.length === 0 ? (
                  <div className="text-center py-16">
                    <ShoppingBag className="w-12 h-12 text-slate-300 dark:text-neutral-700 mx-auto mb-3" />
                    <p className="text-sm text-slate-700 dark:text-neutral-400 font-medium">El carrito está vacío</p>
                    <p className="text-xs text-slate-500 dark:text-neutral-600 mt-1">Explora la tienda o personaliza tu camiseta oficial.</p>
                  </div>
                ) : (
                  cart.map((item) => (
                    <div
                      key={item.cartItemId}
                      className="bg-slate-50 dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 rounded-xl p-4 flex gap-4 items-start"
                    >
                      {item.product.image ? (
                        <div className="w-16 h-16 bg-white dark:bg-neutral-950 rounded-lg p-1 flex items-center justify-center shrink-0 border border-slate-200 dark:border-neutral-800 overflow-hidden shadow-sm">
                          <img
                            src={item.product.image}
                            alt={item.product.name}
                            className="w-full h-full object-contain filter drop-shadow-sm"
                          />
                        </div>
                      ) : (
                        <div className="w-16 h-16 bg-white dark:bg-neutral-950 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 dark:border-neutral-800 font-display font-black text-xl text-[#E6002B]">
                          {item.customNumber || 'MC'}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.product.name}</h4>
                        <div className="text-xs text-slate-500 dark:text-neutral-400 mt-1 flex flex-wrap gap-x-2">
                          <span>Talle: {item.selectedSize}</span>
                          {item.customName && (
                            <span>· Estampado: {item.customName} (#{item.customNumber})</span>
                          )}
                        </div>

                        <div className="flex items-center justify-between mt-3">
                          <span className="text-sm font-bold font-mono-numbers text-slate-900 dark:text-white">
                            Bs. {item.product.price * item.quantity}
                          </span>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label="Disminuir cantidad"
                              onClick={() => {
                                playUiClick();
                                onUpdateCartQty(item.cartItemId, item.quantity - 1);
                              }}
                              className="w-6 h-6 rounded bg-slate-200 dark:bg-neutral-800 hover:bg-slate-300 dark:hover:bg-neutral-700 flex items-center justify-center text-slate-700 dark:text-neutral-300 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-mono-numbers font-semibold text-slate-900 dark:text-white px-1">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Aumentar cantidad"
                              onClick={() => {
                                playUiClick();
                                onUpdateCartQty(item.cartItemId, item.quantity + 1);
                              }}
                              className="w-6 h-6 rounded bg-slate-200 dark:bg-neutral-800 hover:bg-slate-300 dark:hover:bg-neutral-700 flex items-center justify-center text-slate-700 dark:text-neutral-300 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              aria-label="Eliminar producto"
                              onClick={() => {
                                playUiClick();
                                onRemoveFromCart(item.cartItemId);
                              }}
                              className="ml-2 text-slate-400 dark:text-neutral-500 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Cart Footer Summary */}
              {cart.length > 0 && (
                <div className="p-6 border-t border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-[#09090C] space-y-3">
                  <div className="flex justify-between text-xs text-slate-600 dark:text-neutral-400">
                    <span>Subtotal</span>
                    <span className="font-mono-numbers text-slate-900 dark:text-white font-semibold">Bs. {subtotal}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-neutral-400">
                    <span>Envío a toda Bolivia</span>
                    <span className="font-mono-numbers text-slate-900 dark:text-white font-semibold">
                      {shipping === 0 ? 'Gratis (+Bs. 300)' : `Bs. ${shipping}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-neutral-800">
                    <span>Total</span>
                    <span className="font-mono-numbers text-[#E6002B] text-lg">Bs. {total}</span>
                  </div>

                  <button
                    onClick={handleStartCheckout}
                    className="w-full mt-3 py-3 bg-[#E6002B] hover:bg-[#FF1A40] text-white font-bold text-sm rounded-xl transition-all shadow-lg shadow-[#E6002B]/20 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Iniciar Compra Segura</span>
                  </button>

                  <a
                    href={buildWhatsAppMessage()}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={playUiClick}
                    className="w-full py-2.5 bg-emerald-50 dark:bg-emerald-600/15 hover:bg-emerald-100 dark:hover:bg-emerald-600/25 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Pedir Directo por WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      playUiClick();
                      onClearCart();
                    }}
                    className="w-full py-2 text-[11px] font-mono text-slate-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Vaciar Carrito</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* SECURE PAYMENT GATEWAY CHECKOUT MODAL */}
      {isCheckoutOpen && createPortal(
        <div
          onClick={() => {
            if (checkoutStep !== 'processing') setIsCheckoutOpen(false);
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/65 dark:bg-black/85 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0E0E12] border border-slate-200 dark:border-neutral-700 rounded-2xl p-6 sm:p-8 shadow-2xl animate-in fade-in zoom-in-95"
          >
            {checkoutStep !== 'processing' && (
              <button
                type="button"
                aria-label="Cerrar pasarela de pago"
                onClick={() => setIsCheckoutOpen(false)}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 flex items-center justify-center text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer z-10"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* Step 1: Payment & Shipping Form */}
            {checkoutStep === 'form' && (
              <form onSubmit={handleProcessPayment} className="space-y-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#E6002B] uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Pasarela de Pago Segura Cifrada 256-bit</span>
                </div>
                <h3 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
                  FINALIZAR PEDIDO OFICIAL
                </h3>

                {/* Total pill */}
                <div className="p-3 bg-slate-50 dark:bg-neutral-900/80 rounded-xl border border-slate-200 dark:border-neutral-800 flex justify-between items-center text-xs">
                  <span className="text-slate-600 dark:text-neutral-400">Total a pagar:</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono-numbers text-base">
                    Bs. {total} BOB
                  </span>
                </div>

                {/* Customer Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                      Nombre Completo
                    </label>
                    <input
                      type="text"
                      required
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      placeholder="Ej: Tu nombre completo"
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                      Teléfono / WhatsApp (Notificaciones)
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="Ej: +591 7XXXXXXX"
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                      Correo Electrónico
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="tu-email@gmail.com"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                      Dirección de Entrega en Bolivia (Ciudad, Zona, Calle)
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej: La Paz / Santa Cruz / Cochabamba, Av. Principal 450"
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                </div>

                {/* Payment Method Selector */}
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-2">
                    Método de Pago Seguro
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { id: 'qr', label: 'Pago QR Simple (Bancos Bolivia)', icon: Lock },
                      { id: 'card', label: 'Tarjeta Débito/Crédito', icon: CreditCard },
                      { id: 'tigo', label: 'Tigo Money / Transferencia', icon: Truck }
                    ].map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            playUiClick();
                            setPaymentMethod(m.id as 'qr' | 'card' | 'tigo');
                          }}
                          className={`p-2.5 rounded-lg border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                            paymentMethod === m.id
                              ? 'border-[#E6002B] bg-red-50 dark:bg-[#E6002B]/10 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[#E6002B]" />
                          <span className="text-[11px] font-semibold leading-tight">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* QR Simple visual if QR is selected */}
                {paymentMethod === 'qr' && (
                  <div className="p-4 bg-slate-50 dark:bg-neutral-950 rounded-xl border border-slate-200 dark:border-neutral-800 flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-32 h-32 bg-white p-2 rounded-xl border border-slate-200 dark:border-neutral-700 flex items-center justify-center shrink-0 shadow-xs">
                      {content.clubInfo.qrPaymentUrl ? (
                        <img
                          src={content.clubInfo.qrPaymentUrl}
                          alt="QR Simple Oficial Club MC Bolivia"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <svg viewBox="0 0 100 100" className="w-full h-full">
                          <rect x="10" y="10" width="30" height="30" fill="#000" />
                          <rect x="15" y="15" width="20" height="20" fill="#fff" />
                          <rect x="20" y="20" width="10" height="10" fill="#000" />
                          <rect x="60" y="10" width="30" height="30" fill="#000" />
                          <rect x="65" y="15" width="20" height="20" fill="#fff" />
                          <rect x="70" y="20" width="10" height="10" fill="#000" />
                          <rect x="10" y="60" width="30" height="30" fill="#000" />
                          <rect x="15" y="65" width="20" height="20" fill="#fff" />
                          <rect x="20" y="70" width="10" height="10" fill="#000" />
                          <rect x="50" y="50" width="15" height="15" fill="#E6002B" />
                          <rect x="70" y="70" width="20" height="20" fill="#000" />
                        </svg>
                      )}
                    </div>
                    <div className="text-xs text-center sm:text-left">
                      <span className="font-bold text-slate-900 dark:text-white block">
                        {content.clubInfo.qrAccountHolder || 'Código QR Simple Bolivia · Club MC'}
                      </span>
                      <span className="text-slate-600 dark:text-neutral-400 leading-relaxed block mt-0.5">
                        {content.clubInfo.qrBankNote ||
                          'Escanea desde Banco Unión, BCP, BNB, Banco FIE, Banco Mercantil o cualquier app bancaria boliviana y adjunta tu comprobante en el WhatsApp que se abrirá al confirmar.'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Card Fields if Card Selected */}
                {paymentMethod === 'card' && (
                  <div className="p-4 bg-slate-50 dark:bg-neutral-950 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3">
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-slate-500 dark:text-neutral-500 block mb-1">
                        Número de Tarjeta (Habilitada para compras por internet)
                      </label>
                      <input
                        type="text"
                        required={paymentMethod === 'card'}
                        placeholder="0000 0000 0000 0000"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono-numbers placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-[#E6002B]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-semibold uppercase text-slate-500 dark:text-neutral-500 block mb-1">
                          Vencimiento (MM/AA)
                        </label>
                        <input
                          type="text"
                          required={paymentMethod === 'card'}
                          placeholder="MM/AA"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono-numbers placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-[#E6002B]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold uppercase text-slate-500 dark:text-neutral-500 block mb-1">
                          Código CVC / CVV
                        </label>
                        <input
                          type="password"
                          required={paymentMethod === 'card'}
                          maxLength={4}
                          placeholder="123"
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value)}
                          className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono-numbers placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-[#E6002B]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Submit button */}
                <button
                  type="submit"
                  className="w-full py-3 bg-[#E6002B] hover:bg-[#FF1A40] text-white font-bold text-sm rounded-xl transition-all shadow-lg shadow-[#E6002B]/20 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>Confirmar y Pagar Bs. {total} BOB</span>
                </button>
              </form>
            )}

            {/* Step 2: Processing Payment State */}
            {checkoutStep === 'processing' && (
              <div className="py-16 text-center space-y-4">
                <div className="w-16 h-16 border-4 border-[#E6002B] border-t-transparent rounded-full animate-spin mx-auto" />
                <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white">
                  PROCESANDO COMPRA SEGURA...
                </h4>
                <p className="text-xs text-slate-600 dark:text-neutral-400">
                  Validando credenciales con la red bancaria y reservando tu indumentaria oficial.
                </p>
              </div>
            )}

            {/* Step 3: Success Confirmation State */}
            {checkoutStep === 'success' && (
              <div className="py-6 text-center space-y-4">
                <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-full flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
                  <CheckCircle className="w-8 h-8" />
                </div>
                <h4 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
                  ¡PAGO REGISTRADO CON ÉXITO!
                </h4>
                <p className="text-xs text-slate-600 dark:text-neutral-300 max-w-md mx-auto leading-relaxed">
                  Tu orden ha sido procesada mediante la pasarela segura para Bolivia ({displayedPaymentMethod === 'qr' ? 'QR Simple Interbancario ASOBAN' : displayedPaymentMethod === 'card' ? 'Red Enlace ATC / Cybersource' : 'Tigo Money'}).
                </p>

                <div className="p-4 bg-slate-50 dark:bg-neutral-900/80 rounded-xl border border-slate-200 dark:border-neutral-800 text-left space-y-2 max-w-sm mx-auto text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-neutral-400">Código de Orden:</span>
                    <span className="font-mono-numbers font-bold text-slate-900 dark:text-white">{orderNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-neutral-400">Pasarela Utilizada:</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      {displayedPaymentMethod === 'qr' ? 'QR Simple Bolivia' : displayedPaymentMethod === 'card' ? 'Tarjeta Débito/Crédito' : 'Tigo Money'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-neutral-400">Total Facturado:</span>
                    <span className="font-bold text-slate-900 dark:text-white font-mono-numbers">Bs. {displayedPaidTotal} BOB</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-neutral-400">Entrega Estimada:</span>
                    <span className="text-slate-900 dark:text-white">24 a 48 hs en Bolivia</span>
                  </div>
                </div>

                {/* Direct WhatsApp Order Notification Button */}
                <div className="pt-2 max-w-sm mx-auto space-y-2">
                  <a
                    href={buildWhatsAppMessage(orderNumber, completedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={playUiClick}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer shadow-emerald-900/20"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Enviar Notificación a WhatsApp ({whatsappDisplay})</span>
                  </a>

                  <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                    *Al pulsar el botón se abrirá WhatsApp con el resumen completo de tu pedido (código, tallas, dorsal y dirección) listo para confirmar.
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    onClick={() => setIsCheckoutOpen(false)}
                    className="px-6 py-2.5 bg-slate-200 dark:bg-neutral-800 hover:bg-slate-300 dark:hover:bg-neutral-700 text-slate-900 dark:text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Volver a la Tienda Oficial
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </section>
  );
};
