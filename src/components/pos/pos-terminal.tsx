"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ProductThumbnail } from "@/components/ui/product-thumbnail";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  Package,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  PawPrint,
  LayoutDashboard,
  LogOut,
  Ticket,
  Tag,
  User,
  UserPlus,
  UserCheck,
  X,
  ShoppingCart,
  Barcode,
  Loader2,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { CheckoutDialog } from "./checkout-dialog";
import { useCurrency } from "@/lib/currency";
import { useStoreSettings } from "@/lib/store-settings";
import { type Serialized, isValidEmail, isValidPhone } from "@/lib/utils";
import type { Product, Category, ProductVariant, Promotion, PromotionProduct } from "@prisma/client";
import type { UserRole } from "@prisma/client";

interface CustomerSearchResult {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  isActive: boolean;
}

type ProductWithRelations = Serialized<Product & {
  category: Category;
  variants: ProductVariant[];
}>;

type PromotionWithProducts = Serialized<Promotion & {
  products: (PromotionProduct & { product: Product })[];
}>;

interface CartItem {
  id: string;
  productId: string;
  variantId?: string;
  name: string;
  variantName?: string;
  price: number;
  quantity: number;
  taxRate: number;
}

interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

interface POSTerminalProps {
  products: ProductWithRelations[];
  categories: Category[];
  promotions: PromotionWithProducts[];
  user: User;
}

export function POSTerminal({
  products,
  categories,
  promotions,
  user,
}: POSTerminalProps) {
  const router = useRouter();
  const { format: formatCurrency } = useCurrency();
  const { storeName } = useStoreSettings();
  const searchInputRef = useRef<HTMLInputElement>(null);
  
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountType: string;
    discountValue: number;
    maxDiscount?: number;
    minPurchase?: number;
  } | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [customerInfo, setCustomerInfo] = useState({
    name: "",
    phone: "",
    email: "",
  });
  const [customerErrors, setCustomerErrors] = useState<{ name?: string; phone?: string; email?: string }>({});

  // Customer lookup/creation for the current sale (§8, §10). A selected or
  // newly-created customer sets `selectedCustomerId`, which is sent to
  // /api/sales as `customerId` so the sale is linked via a real database
  // relationship. Typing a name/phone/email manually below (without
  // selecting a customer) still works exactly as before — a walk-in sale
  // that only stores the free-text snapshot fields on the Sale itself.
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerResults, setCustomerResults] = useState<CustomerSearchResult[]>([]);
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);
  const [showAddCustomerForm, setShowAddCustomerForm] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: "", phone: "", email: "", address: "", notes: "" });
  const [newCustomerErrors, setNewCustomerErrors] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [duplicateCustomer, setDuplicateCustomer] = useState<CustomerSearchResult | null>(null);

  // Debounced customer search — fires ~300ms after typing stops so every
  // keystroke doesn't hit the API. Stale results from a previous query are
  // never explicitly cleared here (that would be a setState call directly
  // in the effect body) — the render below only displays results while
  // there's still text in the search box, so an emptied box just hides
  // them instead.
  useEffect(() => {
    if (selectedCustomerId || !customerQuery.trim()) {
      return;
    }
    const handle = setTimeout(async () => {
      setIsSearchingCustomers(true);
      try {
        const response = await fetch(`/api/customers?search=${encodeURIComponent(customerQuery.trim())}&limit=8`);
        if (response.ok) {
          setCustomerResults(await response.json());
        }
      } catch {
        // Silent — the search box just shows no results; not worth a toast
        // interrupting the cashier for a transient lookup failure.
      } finally {
        setIsSearchingCustomers(false);
      }
    }, 300);
    return () => clearTimeout(handle);
  }, [customerQuery, selectedCustomerId]);

  const selectCustomer = useCallback((c: CustomerSearchResult) => {
    setSelectedCustomerId(c.id);
    setCustomerInfo({ name: c.name, phone: c.phone || "", email: c.email || "" });
    setCustomerErrors({});
    setCustomerQuery("");
    setCustomerResults([]);
    setShowAddCustomerForm(false);
    setDuplicateCustomer(null);
  }, []);

  const clearSelectedCustomer = useCallback(() => {
    setSelectedCustomerId(null);
    setCustomerInfo({ name: "", phone: "", email: "" });
  }, []);

  const validateNewCustomer = useCallback(() => {
    const errors: { name?: string; phone?: string; email?: string } = {};
    if (!newCustomer.name.trim()) errors.name = "Customer name is required";
    if (!newCustomer.phone.trim()) errors.phone = "Phone number is required";
    else if (!isValidPhone(newCustomer.phone)) errors.phone = "Enter a valid phone number";
    if (newCustomer.email.trim() && !isValidEmail(newCustomer.email)) errors.email = "Enter a valid email address";
    setNewCustomerErrors(errors);
    return Object.keys(errors).length === 0;
  }, [newCustomer]);

  const handleCreateCustomer = useCallback(async () => {
    if (!validateNewCustomer()) return;
    setIsCreatingCustomer(true);
    setDuplicateCustomer(null);
    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newCustomer),
      });
      const result = await response.json();

      if (response.status === 409 && result.code === "DUPLICATE_PHONE") {
        setDuplicateCustomer(result.customer);
        toast.error("Customer already exists", {
          description: "A customer with this phone number already exists. Use the existing customer instead.",
        });
        return;
      }

      if (!response.ok) {
        throw new Error(result.message || "Could not create customer");
      }

      toast.success("Customer successfully added", { description: result.name });
      selectCustomer(result);
      setNewCustomer({ name: "", phone: "", email: "", address: "", notes: "" });
      setNewCustomerErrors({});
    } catch (error) {
      toast.error("Unable to create customer", {
        description: error instanceof Error ? error.message : "Please try again",
      });
    } finally {
      setIsCreatingCustomer(false);
    }
  }, [newCustomer, validateNewCustomer, selectCustomer]);

  // Focus search on mount and after barcode scan
  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  const filteredProducts = useMemo(() => products.filter((product) => {
    const matchesSearch =
      search === "" ||
      product.name.toLowerCase().includes(search.toLowerCase()) ||
      product.sku.toLowerCase().includes(search.toLowerCase()) ||
      product.barcode?.includes(search);

    const matchesCategory =
      selectedCategory === "all" || product.categoryId === selectedCategory;

    return matchesSearch && matchesCategory;
  }), [products, search, selectedCategory]);

  const getProductAvailability = useCallback((productId: string, variantId?: string) => {
    const product = products.find((item) => item.id === productId);
    if (!product) return 0;

    const variant = product.variants.find((item) => item.id === variantId);
    return variant ? Number(variant.stockQuantity) : Number(product.stockQuantity);
  }, [products]);

  const hasStockIssue = useMemo(() => cart.some((item) => {
    const availableStock = getProductAvailability(item.productId, item.variantId);
    return availableStock <= 0 || item.quantity > availableStock;
  }), [cart, getProductAvailability]);

  const addToCart = useCallback((product: ProductWithRelations, variant?: Serialized<ProductVariant>) => {
    const itemId = variant ? `${product.id}-${variant.id}` : product.id;
    const availableStock = variant ? Number(variant.stockQuantity) : Number(product.stockQuantity);
    const price = variant ? Number(product.basePrice) + Number(variant.priceModifier) : Number(product.basePrice);

    if (availableStock <= 0) {
      toast.error("Out of Stock", { description: `${product.name} is currently unavailable` });
      return;
    }

    setCart((prev) => {
      const existingItem = prev.find((item) => item.id === itemId);
      const nextQuantity = (existingItem?.quantity || 0) + 1;
      if (nextQuantity > availableStock) {
        toast.error("Requested quantity exceeds available stock.", { description: `Only ${availableStock} ${product.unit}${availableStock !== 1 ? "s" : ""} available` });
        return prev;
      }
      if (existingItem) {
        return prev.map((item) => item.id === itemId ? { ...item, quantity: nextQuantity } : item);
      }
      return [...prev, { id: itemId, productId: product.id, variantId: variant?.id, name: product.name, variantName: variant?.name, price, quantity: 1, taxRate: Number(product.taxRate) }];
    });

    // Deliberately silent: a toast here used to pop up over/near the
    // customer info section on every single click, covering the Name/Phone
    // fields and interrupting the cashier's workflow. The cart list itself
    // (and its updated quantity/subtotal/total) is the only feedback a
    // product add needs — errors (out of stock, exceeds available qty)
    // still surface via toast.error above, since those need the cashier's
    // attention.
  }, []);

  // Handle barcode scanner input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && search) {
        const product = products.find(
          (p) => p.barcode === search || p.sku === search
        );
        if (product) {
          addToCart(product);
          setSearch("");
        } else {
          // Check variants
          for (const product of products) {
            const variant = product.variants.find(
              (v) => v.barcode === search || v.sku === search
            );
            if (variant) {
              addToCart(product, variant);
              setSearch("");
              return;
            }
          }
          toast.error("Product not found", {
            description: `No product found with code: ${search}`,
          });
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [search, products, addToCart]);

  const updateQuantity = (itemId: string, delta: number) => {
    setCart((prev) => {
      const updated = prev.flatMap((item) => {
        if (item.id !== itemId) return [item];
        const availableStock = getProductAvailability(item.productId, item.variantId);
        const nextQuantity = item.quantity + delta;
        if (nextQuantity <= 0) return [];
        if (nextQuantity > availableStock) {
          toast.error("Requested quantity exceeds available stock.", {
            description: `Only ${availableStock} item${availableStock !== 1 ? "s" : ""} available`,
          });
          return [item];
        }
        return [{ ...item, quantity: nextQuantity }];
      });
      return updated;
    });
  };

  const removeFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== itemId));
  };

  const clearCart = () => {
    setCart([]);
    setAppliedCoupon(null);
    setCouponCode("");
    setCustomerInfo({ name: "", phone: "", email: "" });
    setCustomerErrors({});
    setSelectedCustomerId(null);
    setCustomerQuery("");
    setCustomerResults([]);
    setShowAddCustomerForm(false);
    setNewCustomer({ name: "", phone: "", email: "", address: "", notes: "" });
    setNewCustomerErrors({});
    setDuplicateCustomer(null);
  };

  const validateCustomer = useCallback(() => {
    const errors: { name?: string; phone?: string; email?: string } = {};
    if (!customerInfo.name.trim()) {
      errors.name = "Customer name is required";
    }
    if (customerInfo.phone.trim() && !isValidPhone(customerInfo.phone)) {
      errors.phone = "Enter a valid phone number";
    }
    if (customerInfo.email.trim() && !isValidEmail(customerInfo.email)) {
      errors.email = "Enter a valid email address";
    }
    setCustomerErrors(errors);
    return Object.keys(errors).length === 0;
  }, [customerInfo]);

  const subtotal = useMemo(() => cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  ), [cart]);

  const taxAmount = useMemo(() => cart.reduce(
    (sum, item) => sum + (item.price * item.quantity * item.taxRate) / 100,
    0
  ), [cart]);

  // Find the best active promotion that applies to the current cart.
  // Promotions with no product associations apply order-wide; otherwise they
  // only apply to the matching line items. If multiple promotions qualify,
  // the one yielding the largest discount is auto-applied.
  const eligiblePromotion = useMemo(() => {
    if (cart.length === 0) return null;

    const now = new Date();
    let best: {
      id: string;
      name: string;
      discountType: "PERCENTAGE" | "FIXED_AMOUNT";
      discountValue: number;
      discountAmount: number;
    } | null = null;

    for (const promo of promotions) {
      if (!promo.isActive) continue;
      if (new Date(promo.startDate) > now || new Date(promo.endDate) < now) continue;

      const promoProductIds = new Set(promo.products.map((p) => p.productId));
      const isOrderWide = promoProductIds.size === 0;
      const eligibleItems = isOrderWide
        ? cart
        : cart.filter((item) => promoProductIds.has(item.productId));
      const eligibleSubtotal = eligibleItems.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      );

      if (eligibleSubtotal <= 0) continue;

      const minPurchase = promo.minPurchase !== null ? Number(promo.minPurchase) : null;
      if (minPurchase !== null && subtotal < minPurchase) continue;

      let amount = 0;
      if (promo.discountType === "PERCENTAGE") {
        amount = (eligibleSubtotal * Number(promo.discountValue)) / 100;
        const maxDiscount = promo.maxDiscount !== null ? Number(promo.maxDiscount) : null;
        if (maxDiscount !== null) amount = Math.min(amount, maxDiscount);
      } else {
        amount = Math.min(Number(promo.discountValue), eligibleSubtotal);
      }

      if (amount <= 0) continue;

      if (!best || amount > best.discountAmount) {
        best = {
          id: promo.id,
          name: promo.name,
          discountType: promo.discountType,
          discountValue: Number(promo.discountValue),
          discountAmount: amount,
        };
      }
    }

    return best;
  }, [promotions, cart, subtotal]);

  // Coupons and promotions are never combined: a valid coupon always takes
  // priority, and a promotion is only auto-applied when no coupon is active.
  const activePromotion = appliedCoupon ? null : eligiblePromotion;

  const discountAmount = useMemo(() => {
    if (appliedCoupon) {
      let amount = 0;
      if (appliedCoupon.discountType === "PERCENTAGE") {
        amount = (subtotal * appliedCoupon.discountValue) / 100;
        if (appliedCoupon.maxDiscount) {
          amount = Math.min(amount, appliedCoupon.maxDiscount);
        }
      } else {
        amount = appliedCoupon.discountValue;
      }
      return amount;
    }

    if (activePromotion) {
      return activePromotion.discountAmount;
    }

    return 0;
  }, [appliedCoupon, activePromotion, subtotal]);

  const total = subtotal + taxAmount - discountAmount;

  const applyCoupon = async () => {
    if (!couponCode) return;

    try {
      const response = await fetch(`/api/coupons/validate?code=${couponCode}`);
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message);
      }

      const coupon = await response.json();

      if (coupon.minPurchase && subtotal < coupon.minPurchase) {
        toast.error("Invalid coupon", {
          description: `Minimum purchase is ${formatCurrency(coupon.minPurchase)}`,
        });
        return;
      }

      setAppliedCoupon({
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: Number(coupon.discountValue),
        maxDiscount: coupon.maxDiscount ? Number(coupon.maxDiscount) : undefined,
        minPurchase: coupon.minPurchase ? Number(coupon.minPurchase) : undefined,
      });

      toast.success("Coupon applied", {
        description: `${coupon.description || coupon.code}`,
      });
    } catch (error) {
      toast.error("Invalid coupon", {
        description: error instanceof Error ? error.message : "Error validating coupon",
      });
    }
  };

  const handleCheckoutComplete = () => {
    clearCart();
    setCheckoutOpen(false);
    toast.success("Sale completed!", {
      description: "Receipt has been generated",
    });
  };

  const handleCheckoutOpen = () => {
    if (!validateCustomer()) {
      toast.error("Customer details required", {
        description: "Please provide a valid customer name before checking out",
      });
      setCustomerSheetOpen(true);
      return;
    }

    setCheckoutOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-background">
      {/* Left Panel - Products */}
      <div className="flex-1 flex min-w-0 flex-col">
        {/* Header */}
        <header className="h-16 border-b bg-card flex items-center justify-between px-4 gap-2 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-primary flex items-center justify-center">
              <PawPrint className="h-5 w-5 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-lg truncate">{storeName} POS</h1>
              <p className="text-xs text-muted-foreground truncate">{user.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user.role !== "CASHIER" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push("/dashboard")}
              >
                <LayoutDashboard className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Dashboard</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => signOut({ callbackUrl: "/login" })}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>

        {/* Search and Categories */}
        <div className="p-4 space-y-4 border-b bg-muted/30 sticky top-16 z-10">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Barcode className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                type="text"
                placeholder="Search or scan barcode..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10 pr-10 h-12 text-lg"
              />
            </div>
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="w-full sm:w-[200px] h-12">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Products Grid */}
        <div className="p-4">
          <div className="pos-grid">
            {filteredProducts.length === 0 ? (
              <div className="col-span-full text-center py-12">
                <Package className="h-16 w-16 mx-auto text-muted-foreground/30 mb-4" />
                <p className="text-muted-foreground">No products found</p>
              </div>
            ) : (
              filteredProducts.map((product) => {
                const hasVariants = product.variants.length > 0;
                const isOutOfStock = Number(product.stockQuantity) <= 0;
                const isLowStock = !isOutOfStock && Number(product.stockQuantity) <= Number(product.lowStockThreshold);

                return (
                  <Card
                    key={product.id}
                    className={`cursor-pointer transition-all hover:shadow-md hover:scale-[1.02] ${
                      isLowStock ? "border-destructive/50" : ""
                    }`}
                    onClick={() => !hasVariants && !isOutOfStock && addToCart(product)}
                  >
                    <CardContent className="p-3">
                      <div className="aspect-square rounded-lg bg-muted/50 flex items-center justify-center mb-2 relative overflow-hidden">
                        <ProductThumbnail
                          src={product.image}
                          alt={product.name}
                          sizes="160px"
                          iconClassName="h-8 w-8 text-muted-foreground/50"
                        />
                        {isOutOfStock ? (
                          <Badge
                            variant="destructive"
                            className="absolute top-1 right-1 text-[10px] px-1"
                          >
                            Out of stock
                          </Badge>
                        ) : isLowStock ? (
                          <Badge
                            variant="destructive"
                            className="absolute top-1 right-1 text-[10px] px-1"
                          >
                            Low stock
                          </Badge>
                        ) : null}
                      </div>
                      <h3 className="font-medium text-sm line-clamp-2 min-h-[2.5rem]">
                        {product.name}
                      </h3>
                      <div className="flex items-center justify-between mt-2">
                        <span className="font-bold text-primary">
                          {formatCurrency(product.basePrice)}
                        </span>
                        {hasVariants ? (
                          <Badge variant="secondary" className="text-[10px]">
                            {product.variants.length} var.
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            {product.stockQuantity} {product.unit}
                          </Badge>
                        )}
                      </div>
                      {hasVariants && (
                        <div className="mt-2 space-y-1">
                          {product.variants.slice(0, 3).map((variant) => (
                            <Button
                              key={variant.id}
                              variant="outline"
                              size="sm"
                              className="w-full h-7 text-xs justify-between"
                              disabled={Number(variant.stockQuantity) <= 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (Number(variant.stockQuantity) > 0) {
                                  addToCart(product, variant);
                                }
                              }}
                            >
                              <span>{variant.name}</span>
                              <span className="font-medium">
                                {formatCurrency(Number(product.basePrice) + Number(variant.priceModifier))}
                              </span>
                            </Button>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Panel - Cart */}
      <div className="w-full lg:w-[400px] lg:max-w-[400px] shrink-0 border-t lg:border-t-0 lg:border-l bg-card flex flex-col lg:sticky lg:top-0 lg:h-screen">
        <div className="p-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5" />
            <h2 className="font-semibold">Cart</h2>
            <Badge variant="secondary">{cart.length}</Badge>
          </div>
          {cart.length > 0 && (
            <Button variant="ghost" size="sm" onClick={clearCart}>
              <Trash2 className="h-4 w-4 mr-1" />
              Clear
            </Button>
          )}
        </div>

        {/* Customer Info */}
        <Button
          variant="ghost"
          className={`mx-4 mt-2 justify-start truncate ${customerInfo.name ? "text-foreground" : "text-destructive"}`}
          onClick={() => setCustomerSheetOpen(true)}
        >
          <User className="h-4 w-4 mr-2 shrink-0" />
          <span className="truncate">{customerInfo.name || "Add customer name (required)"}</span>
        </Button>

        {/* Cart Items */}
        <ScrollArea className="flex-1 min-h-0 p-4">
          {cart.length === 0 ? (
            <div className="text-center py-12">
              <ShoppingCart className="h-12 w-12 mx-auto text-muted-foreground/30 mb-3" />
              <p className="text-muted-foreground">Cart is empty</p>
              <p className="text-xs text-muted-foreground mt-1">
                Search or scan products to add them
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 p-3 rounded-lg bg-muted/50"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{item.name}</p>
                    {item.variantName && (
                      <p className="text-xs text-muted-foreground">
                        {item.variantName}
                      </p>
                    )}
                    <p className="text-sm font-semibold text-primary">
                      {formatCurrency(item.price)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => updateQuantity(item.id, -1)}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-8 text-center font-medium">
                      {item.quantity}
                    </span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      disabled={getProductAvailability(item.productId, item.variantId) <= 0 || item.quantity >= getProductAvailability(item.productId, item.variantId)}
                      onClick={() => updateQuantity(item.id, 1)}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => removeFromCart(item.id)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        {/* Coupon & Promotion */}
        <div className="p-4 border-t space-y-2">
          {appliedCoupon ? (
            <div className="flex items-center justify-between p-2 rounded-lg bg-primary/10">
              <div className="flex items-center gap-2">
                <Ticket className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">{appliedCoupon.code}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setAppliedCoupon(null);
                  setCouponCode("");
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <>
              {activePromotion && (
                <div className="flex items-center justify-between p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag className="h-4 w-4 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{activePromotion.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Promotion auto-applied &middot;{" "}
                        {activePromotion.discountType === "PERCENTAGE"
                          ? `${activePromotion.discountValue}% off`
                          : `${formatCurrency(activePromotion.discountValue)} off`}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                <Input
                  placeholder="Coupon code"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  className="uppercase"
                />
                <Button variant="outline" onClick={applyCoupon}>
                  Apply
                </Button>
              </div>
            </>
          )}
        </div>

        {/* Totals */}
        <div className="p-4 border-t space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Tax</span>
            <span>{formatCurrency(taxAmount)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-sm text-primary">
              <span>
                Discount
                {appliedCoupon
                  ? ` (Coupon: ${appliedCoupon.code})`
                  : activePromotion
                  ? ` (Promotion: ${activePromotion.name})`
                  : ""}
              </span>
              <span>-{formatCurrency(discountAmount)}</span>
            </div>
          )}
          <Separator />
          <div className="flex justify-between text-xl font-bold">
            <span>Total</span>
            <span>{formatCurrency(total)}</span>
          </div>
        </div>

        {/* Payment Buttons */}
        <div className="p-4 border-t space-y-2">
          {hasStockIssue && (
            <p className="text-xs text-destructive">Some items are out of stock or exceed available quantity.</p>
          )}
          <Button
            size="lg"
            className="h-14 w-full"
            disabled={cart.length === 0 || hasStockIssue}
            onClick={handleCheckoutOpen}
          >
            <CreditCard className="h-5 w-5 mr-2" />
            Checkout
          </Button>
        </div>
      </div>

      {/* Customer Sheet */}
      <Sheet open={customerSheetOpen} onOpenChange={setCustomerSheetOpen}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Customer</SheetTitle>
          </SheetHeader>
          <div className="space-y-4 mt-6 px-4 pb-6">
            {selectedCustomerId ? (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-2">
                <div className="flex items-center gap-2 text-primary">
                  <UserCheck className="h-4 w-4" />
                  <span className="text-sm font-semibold">Selected Customer</span>
                </div>
                <p className="font-medium">{customerInfo.name}</p>
                {customerInfo.phone && <p className="text-sm text-muted-foreground">{customerInfo.phone}</p>}
                {customerInfo.email && <p className="text-sm text-muted-foreground">{customerInfo.email}</p>}
                <Button variant="outline" size="sm" onClick={clearSelectedCustomer}>
                  Change Customer
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Search Customer</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search by name or phone..."
                      value={customerQuery}
                      onChange={(e) => setCustomerQuery(e.target.value)}
                      className="pl-9"
                    />
                    {isSearchingCustomers && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  {customerQuery.trim() && customerResults.length > 0 && (
                    <div className="rounded-lg border divide-y max-h-60 overflow-y-auto">
                      {customerResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="w-full text-left p-3 hover:bg-muted/50 transition-colors"
                          onClick={() => selectCustomer(c)}
                        >
                          <p className="font-medium text-sm">{c.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {[c.phone, c.email].filter(Boolean).join(" · ") || "No contact info"}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                  {customerQuery.trim() && !isSearchingCustomers && customerResults.length === 0 && (
                    <p className="text-xs text-muted-foreground">No matching customers found.</p>
                  )}
                </div>

                {!showAddCustomerForm ? (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setShowAddCustomerForm(true)}
                  >
                    <UserPlus className="h-4 w-4 mr-2" />
                    Add New Customer
                  </Button>
                ) : (
                  <div className="rounded-lg border p-4 space-y-3">
                    <p className="text-sm font-semibold">Add Customer</p>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">
                        Customer Name <span className="text-destructive">*</span>
                      </label>
                      <Input
                        placeholder="Customer name"
                        value={newCustomer.name}
                        onChange={(e) => {
                          setNewCustomer({ ...newCustomer, name: e.target.value });
                          if (newCustomerErrors.name) setNewCustomerErrors({ ...newCustomerErrors, name: undefined });
                        }}
                        aria-invalid={!!newCustomerErrors.name}
                        className={newCustomerErrors.name ? "border-destructive" : ""}
                      />
                      {newCustomerErrors.name && <p className="text-xs text-destructive">{newCustomerErrors.name}</p>}
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">
                        Phone Number <span className="text-destructive">*</span>
                      </label>
                      <Input
                        placeholder="98XXXXXXXX"
                        value={newCustomer.phone}
                        onChange={(e) => {
                          setNewCustomer({ ...newCustomer, phone: e.target.value });
                          if (newCustomerErrors.phone) setNewCustomerErrors({ ...newCustomerErrors, phone: undefined });
                          setDuplicateCustomer(null);
                        }}
                        aria-invalid={!!newCustomerErrors.phone}
                        className={newCustomerErrors.phone ? "border-destructive" : ""}
                      />
                      {newCustomerErrors.phone && <p className="text-xs text-destructive">{newCustomerErrors.phone}</p>}
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Email</label>
                      <Input
                        type="email"
                        placeholder="email@example.com"
                        value={newCustomer.email}
                        onChange={(e) => {
                          setNewCustomer({ ...newCustomer, email: e.target.value });
                          if (newCustomerErrors.email) setNewCustomerErrors({ ...newCustomerErrors, email: undefined });
                        }}
                        aria-invalid={!!newCustomerErrors.email}
                        className={newCustomerErrors.email ? "border-destructive" : ""}
                      />
                      {newCustomerErrors.email && <p className="text-xs text-destructive">{newCustomerErrors.email}</p>}
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium">Address</label>
                      <Input
                        placeholder="Address (optional)"
                        value={newCustomer.address}
                        onChange={(e) => setNewCustomer({ ...newCustomer, address: e.target.value })}
                      />
                    </div>

                    {duplicateCustomer && (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          A customer with this phone number already exists: <strong>{duplicateCustomer.name}</strong>
                        </p>
                        <Button size="sm" variant="outline" onClick={() => selectCustomer(duplicateCustomer)}>
                          Use Existing Customer
                        </Button>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="flex-1"
                        onClick={() => {
                          setShowAddCustomerForm(false);
                          setNewCustomer({ name: "", phone: "", email: "", address: "", notes: "" });
                          setNewCustomerErrors({});
                          setDuplicateCustomer(null);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        className="flex-1"
                        disabled={isCreatingCustomer}
                        onClick={handleCreateCustomer}
                      >
                        {isCreatingCustomer ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4 mr-2" />
                        )}
                        Save Customer
                      </Button>
                    </div>
                  </div>
                )}

                <Separator />
                <p className="text-xs text-muted-foreground">
                  Or enter details for this sale only (no customer record will be saved):
                </p>

                <div className="space-y-2">
                  <label className="text-sm font-medium">
                    Name <span className="text-destructive">*</span>
                  </label>
                  <Input
                    placeholder="Customer name"
                    value={customerInfo.name}
                    onChange={(e) => {
                      setCustomerInfo({ ...customerInfo, name: e.target.value });
                      if (customerErrors.name) setCustomerErrors({ ...customerErrors, name: undefined });
                    }}
                    aria-invalid={!!customerErrors.name}
                    className={customerErrors.name ? "border-destructive" : ""}
                  />
                  {customerErrors.name && (
                    <p className="text-xs text-destructive">{customerErrors.name}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Phone</label>
                  <Input
                    placeholder="Phone number"
                    value={customerInfo.phone}
                    onChange={(e) => {
                      setCustomerInfo({ ...customerInfo, phone: e.target.value });
                      if (customerErrors.phone) setCustomerErrors({ ...customerErrors, phone: undefined });
                    }}
                    aria-invalid={!!customerErrors.phone}
                    className={customerErrors.phone ? "border-destructive" : ""}
                  />
                  {customerErrors.phone && (
                    <p className="text-xs text-destructive">{customerErrors.phone}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Email</label>
                  <Input
                    type="email"
                    placeholder="email@example.com"
                    value={customerInfo.email}
                    onChange={(e) => {
                      setCustomerInfo({ ...customerInfo, email: e.target.value });
                      if (customerErrors.email) setCustomerErrors({ ...customerErrors, email: undefined });
                    }}
                    aria-invalid={!!customerErrors.email}
                    className={customerErrors.email ? "border-destructive" : ""}
                  />
                  {customerErrors.email && (
                    <p className="text-xs text-destructive">{customerErrors.email}</p>
                  )}
                </div>
              </>
            )}

            <Button
              className="w-full"
              onClick={() => {
                if (validateCustomer()) {
                  setCustomerSheetOpen(false);
                }
              }}
            >
              Done
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Checkout Dialog */}
      <CheckoutDialog
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        cart={cart}
        subtotal={subtotal}
        taxAmount={taxAmount}
        discountAmount={discountAmount}
        total={total}
        coupon={appliedCoupon}
        promotion={
          activePromotion
            ? {
                id: activePromotion.id,
                name: activePromotion.name,
                discountType: activePromotion.discountType,
                discountValue: activePromotion.discountValue,
              }
            : null
        }
        customerInfo={customerInfo}
        customerId={selectedCustomerId}
        userId={user.id}
        onComplete={handleCheckoutComplete}
      />
    </div>
  );
}
