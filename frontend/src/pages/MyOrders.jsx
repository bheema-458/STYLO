
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  Package,
  Truck,
  CheckCircle2,
  Clock3,
  XCircle,
  MapPin,
  CreditCard,
  FileText,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  X,
  AlertCircle,
  ShoppingBag,
  CalendarDays,
  LoaderCircle,
  RotateCcw,
  ArrowRightLeft,
  Wallet,
  ShieldCheck,
  Image as ImageIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import api from "../api";
import Navbar from "../components/Navbar";
import "./MyOrders.css";

/* =========================================================
   CONSTANTS
========================================================= */

const ORDER_STEPS = [
  { key: "pending", label: "Pending", icon: Clock3 },
  { key: "confirmed", label: "Confirmed", icon: CheckCircle2 },
  { key: "shipped", label: "Shipped", icon: Package },
  { key: "out_for_delivery", label: "Out for Delivery", icon: Truck },
  { key: "delivered", label: "Delivered", icon: CheckCircle2 },
];

const RETURN_REASONS = [
  { value: "size", label: "Size issue" },
  { value: "color", label: "Color issue" },
  { value: "damaged", label: "Product damaged" },
  { value: "wrong_product", label: "Wrong product received" },
  { value: "quality", label: "Quality issue" },
  { value: "changed_mind", label: "Changed my mind" },
  { value: "other", label: "Other" },
];

const ACTIVE_RETURN_STATUSES = ["requested", "approved"];

const normalizeStatus = (status = "") =>
  String(status)
    .toLowerCase()
    .trim()
    .replaceAll(" ", "_")
    .replaceAll("-", "_");

const formatPrice = (amount) =>
  Number(amount || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });

const formatDate = (value) => {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatDateTime = (value) => {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getStatusLabel = (status = "") => {
  const normalized = normalizeStatus(status);

  const labels = {
    pending: "Pending",
    confirmed: "Confirmed",
    processing: "Processing",
    shipped: "Shipped",
    out_for_delivery: "Out for Delivery",
    delivered: "Delivered",
    cancelled: "Cancelled",
    canceled: "Cancelled",
    returned: "Returned",
    return_requested: "Return Requested",
    requested: "Requested",
    approved: "Approved",
    rejected: "Rejected",
    completed: "Completed",
    paid: "Paid",
    failed: "Failed",
    partially_refunded: "Partially Refunded",
    refunded: "Refunded",
  };

  return labels[normalized] || String(status || "").replaceAll("_", " ");
};

const getStatusClass = (status = "") => {
  const normalized = normalizeStatus(status);

  if (normalized === "delivered") return "status-delivered";

  if (["cancelled", "canceled"].includes(normalized)) {
    return "status-cancelled";
  }

  if (["shipped", "out_for_delivery"].includes(normalized)) {
    return "status-shipped";
  }

  if (["confirmed", "processing"].includes(normalized)) {
    return "status-confirmed";
  }

  if (
    ["returned", "return_requested", "requested", "approved"].includes(
      normalized
    )
  ) {
    return "status-returned";
  }

  return "status-pending";
};

const getErrorMessage = (err, fallback) => {
  const data = err?.response?.data;

  if (typeof data?.detail === "string") return data.detail;
  if (typeof data?.error === "string") return data.error;

  if (data && typeof data === "object") {
    const firstError = Object.values(data).flat(Infinity)[0];

    if (typeof firstError === "string") return firstError;
  }

  return fallback;
};

/* =========================================================
   ORDER PROGRESS
========================================================= */

function OrderProgress({ status }) {
  const normalized = normalizeStatus(status || "pending");

  if (["cancelled", "canceled"].includes(normalized)) {
    return (
      <div className="order-progress-cancelled">
        <span className="progress-cancel-icon">
          <XCircle size={21} />
        </span>

        <div>
          <strong>Order Cancelled</strong>
          <p>This order has been cancelled.</p>
        </div>
      </div>
    );
  }

  const displayStatus =
    normalized === "processing" ? "confirmed" : normalized;

  const currentIndex = ORDER_STEPS.findIndex(
    (step) => step.key === displayStatus
  );

  const activeIndex = currentIndex === -1 ? 0 : currentIndex;

  return (
    <section className="order-progress-section">
      <div className="progress-heading">
        <h4>Order Progress</h4>

        <span className="progress-current-status">
          {getStatusLabel(status)}
        </span>
      </div>

      <div className="order-progress-track">
        {ORDER_STEPS.map((step, index) => {
          const completed = index <= activeIndex;
          const current = index === activeIndex;
          const StepIcon = step.icon;

          return (
            <div className="order-progress-step" key={step.key}>
              <div
                className={[
                  "order-progress-circle",
                  completed ? "completed" : "",
                  current ? "current" : "",
                ].join(" ")}
              >
                {completed ? <StepIcon size={14} /> : index + 1}
              </div>

              <span
                className={[
                  "order-progress-label",
                  current ? "active-label" : "",
                ].join(" ")}
              >
                {step.label}
              </span>

              {index !== ORDER_STEPS.length - 1 && (
                <div
                  className={[
                    "order-progress-line",
                    index < activeIndex ? "completed-line" : "",
                  ].join(" ")}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* =========================================================
   REUSABLE DETAILS
========================================================= */

function InfoRow({ label, value }) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  return (
    <div className="detail-info-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

/* =========================================================
   CANCEL ORDER MODAL
========================================================= */

function CancelOrderModal({
  order,
  reason,
  setReason,
  onClose,
  onConfirm,
  loading,
}) {
  if (!order) return null;

  return (
    <div className="orders-modal-overlay" onMouseDown={onClose}>
      <div
        className="orders-modal"
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-modal-title"
      >
        <button
          className="orders-modal-close"
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          disabled={loading}
        >
          <X size={19} />
        </button>

        <div className="modal-icon modal-icon-danger">
          <XCircle size={25} />
        </div>

        <h3 id="cancel-modal-title">Cancel Order</h3>

        <p className="modal-description">
          Are you sure you want to cancel order #
          {order.order_number || order.id}? Please provide a reason.
        </p>

        <label className="modal-label" htmlFor="cancel-order-reason">
          Cancellation reason <span>*</span>
        </label>

        <textarea
          id="cancel-order-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Tell us why you want to cancel this order..."
          rows={4}
          maxLength={500}
        />

        <div className="modal-character-count">
          {reason.length}/500
        </div>

        <div className="orders-modal-actions">
          <button
            className="modal-secondary-btn"
            type="button"
            onClick={onClose}
            disabled={loading}
          >
            Keep Order
          </button>

          <button
            className="modal-confirm-btn danger-btn"
            type="button"
            onClick={onConfirm}
            disabled={loading || !reason.trim()}
          >
            {loading ? "Please wait..." : "Confirm Cancellation"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   RETURN / EXCHANGE MODAL
========================================================= */

function ReturnExchangeModal({
  modal,
  form,
  setForm,
  variants,
  variantsLoading,
  submitting,
  onClose,
  onSubmit,
}) {
  if (!modal) return null;

  const { order, item } = modal;

  const isCOD = normalizeStatus(order.payment_method) === "cod";

  const isExchange = form.request_type === "exchange";

  const isOtherReason = form.reason === "other";

  const updateField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const selectedVariant = variants.find(
    (variant) => String(variant.id) === String(form.exchange_variant)
  );

  const getVariantLabel = (variant) => {
    const productLabel =
      String(variant.product) === String(item.product)
        ? "Same product"
        : `Product #${variant.product}`;

    const color = variant.color_name || "Color";
    const size = variant.size_name || "Size";

    return `${productLabel} · ${color} · ${size} · ${formatPrice(
      variant.current_price ?? variant.regular_price
    )} · Stock: ${variant.stock}`;
  };

  return (
    <div
      className="orders-modal-overlay return-modal-overlay"
      onMouseDown={onClose}
    >
      <div
        className="orders-modal return-exchange-modal"
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="return-modal-title"
      >
        <button
          className="orders-modal-close"
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          disabled={submitting}
        >
          <X size={19} />
        </button>

        <div className="modal-icon modal-icon-return">
          <RefreshCw size={25} />
        </div>

        <span className="return-modal-eyebrow">STYLO CUSTOMER CARE</span>

        <h3 id="return-modal-title">Return or Exchange</h3>

        <p className="modal-description">
          Choose how you would like us to help with your purchased item.
        </p>

        {/* SELECTED ITEM */}

        <div className="return-selected-product">
          <div className="return-selected-icon">
            <Package size={23} />
          </div>

          <div>
            <strong>
              {item.product_name || item.name || "Product"}
            </strong>

            <span>
              Qty: {item.quantity || 1}
              {item.size ? ` · Size: ${item.size}` : ""}
              {item.color ? ` · Color: ${item.color}` : ""}
            </span>

            <b>{formatPrice(item.total_price ?? item.price)}</b>
          </div>
        </div>

        {/* REQUEST TYPE */}

        <div className="return-form-section">
          <label className="return-form-label">
            What would you like to do? <span>*</span>
          </label>

          <div className="return-choice-grid">
            <button
              type="button"
              className={`return-choice-card ${
                form.request_type === "refund" ? "selected" : ""
              }`}
              onClick={() => {
                updateField("request_type", "refund");
                updateField("exchange_type", "same_product");
                updateField("exchange_variant", "");
              }}
              disabled={submitting}
            >
              <Wallet size={21} />

              <strong>Refund</strong>

              <span>Get your money back</span>
            </button>

            <button
              type="button"
              className={`return-choice-card ${
                form.request_type === "exchange" ? "selected" : ""
              }`}
              onClick={() => {
                updateField("request_type", "exchange");
                updateField("exchange_type", "same_product");
                updateField("exchange_variant", "");
              }}
              disabled={submitting}
            >
              <ArrowRightLeft size={21} />

              <strong>Exchange</strong>

              <span>Choose another variant</span>
            </button>
          </div>
        </div>

        {/* REASON */}

        <div className="return-form-section">
          <label className="return-form-label" htmlFor="return-reason">
            Reason for request <span>*</span>
          </label>

          <select
            id="return-reason"
            value={form.reason}
            onChange={(event) => updateField("reason", event.target.value)}
            disabled={submitting}
          >
            <option value="">Select a reason</option>

            {RETURN_REASONS.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </select>
        </div>

        {isOtherReason && (
          <div className="return-form-section">
            <label className="return-form-label" htmlFor="return-description">
              Please describe your reason <span>*</span>
            </label>

            <textarea
              id="return-description"
              value={form.description}
              onChange={(event) =>
                updateField("description", event.target.value)
              }
              placeholder="Explain your reason..."
              rows={3}
              maxLength={500}
              disabled={submitting}
            />
          </div>
        )}

        {!isOtherReason && (
          <div className="return-form-section">
            <label className="return-form-label" htmlFor="return-description">
              Additional details (optional)
            </label>

            <textarea
              id="return-description"
              value={form.description}
              onChange={(event) =>
                updateField("description", event.target.value)
              }
              placeholder="Add any additional information..."
              rows={3}
              maxLength={500}
              disabled={submitting}
            />
          </div>
        )}

        {/* EXCHANGE OPTIONS */}

        {isExchange && (
          <div className="return-form-section exchange-options">
            <label className="return-form-label">
              Exchange type <span>*</span>
            </label>

            <div className="return-radio-options">
              <label>
                <input
                  type="radio"
                  name="exchange-type"
                  value="same_product"
                  checked={form.exchange_type === "same_product"}
                  onChange={(event) => {
                    updateField("exchange_type", event.target.value);
                    updateField("exchange_variant", "");
                  }}
                  disabled={submitting}
                />

                <span>Same product, different variant</span>
              </label>

              <label>
                <input
                  type="radio"
                  name="exchange-type"
                  value="different_product"
                  checked={form.exchange_type === "different_product"}
                  onChange={(event) => {
                    updateField("exchange_type", event.target.value);
                    updateField("exchange_variant", "");
                  }}
                  disabled={submitting}
                />

                <span>Different product</span>
              </label>
            </div>

            <label className="return-form-label" htmlFor="exchange-variant">
              Select exchange product / variant <span>*</span>
            </label>

            {variantsLoading ? (
              <div className="return-variants-loading">
                <LoaderCircle size={18} className="button-spinner" />
                Loading available variants...
              </div>
            ) : (
              <select
                id="exchange-variant"
                value={form.exchange_variant}
                onChange={(event) =>
                  updateField("exchange_variant", event.target.value)
                }
                disabled={submitting || variants.length === 0}
              >
                <option value="">
                  {variants.length
                    ? "Select a variant"
                    : "No available variants"}
                </option>

                {variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {getVariantLabel(variant)}
                  </option>
                ))}
              </select>
            )}

            {selectedVariant && (
              <div className="selected-exchange-variant">
                <ShieldCheck size={16} />

                <span>
                  Selected: {selectedVariant.color_name || "Color"} /{" "}
                  {selectedVariant.size_name || "Size"}
                </span>
              </div>
            )}

            <p className="return-help-text">
              Exchange options depend on current product availability and
              stock.
            </p>
          </div>
        )}

        {/* COD REFUND BANK DETAILS */}

        {!isExchange && isCOD && (
          <div className="return-bank-section">
            <div className="return-bank-heading">
              <CreditCard size={19} />

              <div>
                <strong>Bank details for refund</strong>

                <p>
                  Your order was placed using Cash on Delivery. Please provide
                  your bank details for the refund.
                </p>
              </div>
            </div>

            <div className="return-form-section">
              <label className="return-form-label" htmlFor="bank-holder">
                Account holder name <span>*</span>
              </label>

              <input
                id="bank-holder"
                type="text"
                autoComplete="name"
                value={form.bank_account_holder}
                onChange={(event) =>
                  updateField("bank_account_holder", event.target.value)
                }
                placeholder="Name as per bank account"
                disabled={submitting}
              />
            </div>

            <div className="return-form-section">
              <label className="return-form-label" htmlFor="bank-account">
                Account number <span>*</span>
              </label>

              <input
                id="bank-account"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={form.bank_account_number}
                onChange={(event) =>
                  updateField(
                    "bank_account_number",
                    event.target.value.replace(/\D/g, "").slice(0, 18)
                  )
                }
                placeholder="Enter bank account number"
                disabled={submitting}
              />
            </div>

            <div className="return-form-section">
              <label className="return-form-label" htmlFor="bank-confirm">
                Confirm account number <span>*</span>
              </label>

              <input
                id="bank-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={form.confirm_account_number}
                onChange={(event) =>
                  updateField(
                    "confirm_account_number",
                    event.target.value.replace(/\D/g, "").slice(0, 18)
                  )
                }
                placeholder="Re-enter account number"
                disabled={submitting}
              />
            </div>

            <div className="return-form-section">
              <label className="return-form-label" htmlFor="bank-name">
                Bank name <span>*</span>
              </label>

              <input
                id="bank-name"
                type="text"
                value={form.bank_name}
                onChange={(event) =>
                  updateField("bank_name", event.target.value)
                }
                placeholder="Enter bank name"
                disabled={submitting}
              />
            </div>

            <div className="return-form-section">
              <label className="return-form-label" htmlFor="bank-ifsc">
                IFSC code <span>*</span>
              </label>

              <input
                id="bank-ifsc"
                type="text"
                autoCapitalize="characters"
                value={form.bank_ifsc}
                onChange={(event) =>
                  updateField(
                    "bank_ifsc",
                    event.target.value.toUpperCase().replace(/\s/g, "")
                  )
                }
                placeholder="Example: SBIN0001234"
                maxLength={11}
                disabled={submitting}
              />
            </div>

            <p className="return-security-note">
              <ShieldCheck size={15} />
              Your bank details are used only for processing your refund.
            </p>
          </div>
        )}

        {!isExchange && !isCOD && (
          <div className="return-payment-info">
            <ShieldCheck size={18} />

            <div>
              <strong>Refund to original payment method</strong>

              <p>
                Your refund will be processed through the original online
                payment method, subject to approval.
              </p>
            </div>
          </div>
        )}

        {isExchange && (
          <div className="return-payment-info">
            <RefreshCw size={18} />

            <div>
              <strong>Exchange request</strong>

              <p>
                Bank details are not required for an exchange request.
              </p>
            </div>
          </div>
        )}

        <div className="orders-modal-actions return-modal-actions">
          <button
            className="modal-secondary-btn"
            type="button"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>

          <button
            className="modal-confirm-btn"
            type="button"
            onClick={onSubmit}
            disabled={submitting || variantsLoading}
          >
            {submitting ? (
              <>
                <LoaderCircle size={15} className="button-spinner" />
                Submitting...
              </>
            ) : (
              "Submit Request"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   MAIN COMPONENT
========================================================= */

function MyOrders() {
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [expandedOrder, setExpandedOrder] = useState(null);

  

  const [actionLoading, setActionLoading] = useState(null);
  const [invoiceLoading, setInvoiceLoading] = useState(null);

  const [cancelModal, setCancelModal] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const [returnModal, setReturnModal] = useState(null);
  const [returnSubmitting, setReturnSubmitting] = useState(false);

  const [variants, setVariants] = useState([]);
  const [variantsLoading, setVariantsLoading] = useState(false);

  const [returnForm, setReturnForm] = useState({
    request_type: "refund",
    exchange_type: "same_product",
    exchange_variant: "",
    reason: "",
    description: "",
    bank_account_holder: "",
    bank_account_number: "",
    confirm_account_number: "",
    bank_name: "",
    bank_ifsc: "",
  });

  /* =======================================================
     FETCH ORDERS
  ======================================================= */

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await api.get("orders/my-orders/");
      const data = response.data;

      const orderList = Array.isArray(data)
        ? data
        : data?.results || data?.orders || [];

      setOrders(orderList);
    } catch (err) {
      console.error("Failed to load orders:", err);

      setError(
        getErrorMessage(
          err,
          "Unable to load your orders. Please try again."
        )
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  /* =======================================================
     FETCH EXCHANGE VARIANTS
  ======================================================= */

  useEffect(() => {
    if (!returnModal || returnForm.request_type !== "exchange") {
      setVariants([]);
      setVariantsLoading(false);
      return;
    }

    const item = returnModal.item;

    const productId =
      typeof item.product === "object"
        ? item.product?.id
        : item.product;

    if (!productId) {
      setVariants([]);
      return;
    }

    let cancelled = false;

    const loadVariants = async () => {
      setVariantsLoading(true);
      setVariants([]);

      try {
        const params =
          returnForm.exchange_type === "same_product"
            ? { product: productId }
            : { exclude_product: productId };

        const response = await api.get(
          "products/customer/return-variants/",
          { params }
        );

        const data = response.data;

        const variantList = Array.isArray(data)
          ? data
          : data?.results || [];

        if (!cancelled) {
          setVariants(variantList);
        }
      } catch (err) {
        console.error("Failed to load exchange variants:", err);

        if (!cancelled) {
          setVariants([]);

          setError(
            getErrorMessage(
              err,
              "Unable to load exchange options. Please try again."
            )
          );
        }
      } finally {
        if (!cancelled) {
          setVariantsLoading(false);
        }
      }
    };

    loadVariants();

    return () => {
      cancelled = true;
    };
  }, [
    returnModal,
    returnForm.request_type,
    returnForm.exchange_type,
  ]);

  /* =======================================================
     SEARCH
  ======================================================= */

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return orders;

    return orders.filter((order) => {
      const orderNumber = String(
        order.order_number || order.id || ""
      ).toLowerCase();

      const status = getStatusLabel(order.status).toLowerCase();

      const productNames = (order.items || [])
        .map((item) => item.product_name || item.product?.name || "")
        .join(" ")
        .toLowerCase();

      return (
        orderNumber.includes(query) ||
        status.includes(query) ||
        productNames.includes(query)
      );
    });
  }, [orders, searchQuery]);

  /* =======================================================
     MESSAGES
  ======================================================= */

  const showMessage = (message, type = "success") => {
    if (type === "error") {
      setError(message);
      setSuccess("");
    } else {
      setSuccess(message);
      setError("");
    }
  };

  /* =======================================================
     ORDER DETAILS
  ======================================================= */

  const toggleDetails = (orderId) => {
    setExpandedOrder((current) =>
      current === orderId ? null : orderId
    );
  };

  /* =======================================================
     TRACK ORDER
  ======================================================= */

 const handleTrackOrder = (orderId) => {
  navigate(`/my-orders/${orderId}/track`);
};
  /* =======================================================
     DOWNLOAD INVOICE
  ======================================================= */

  const handleInvoiceDownload = async (orderId) => {
    setInvoiceLoading(orderId);
    setError("");

    try {
      const response = await api.get(
        `orders/detail/${orderId}/invoice/`,
        { responseType: "blob" }
      );

      const blob = new Blob([response.data], {
        type:
          response.headers?.["content-type"] ||
          "application/pdf",
      });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `STYLO-Invoice-${orderId}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);

      showMessage("Invoice downloaded successfully.");
    } catch (err) {
      console.error("Invoice download error:", err);

      showMessage(
        "Unable to download the invoice. Please try again.",
        "error"
      );
    } finally {
      setInvoiceLoading(null);
    }
  };

  /* =======================================================
     CANCEL ORDER
  ======================================================= */

  const openCancelModal = (order) => {
    setCancelReason("");
    setCancelModal(order);
    setError("");
    setSuccess("");
  };

  const closeCancelModal = () => {
    if (actionLoading) return;

    setCancelModal(null);
    setCancelReason("");
  };

  const handleCancelOrder = async () => {
    if (!cancelModal || !cancelReason.trim()) return;

    const order = cancelModal;

    setActionLoading(order.id);
    setError("");
    setSuccess("");

    try {
      await api.post(`orders/cancel/${order.id}/`, {
        reason: cancelReason.trim(),
      });

      setCancelModal(null);
      setCancelReason("");

      showMessage("Your order has been cancelled.");

      await fetchOrders();
    } catch (err) {
      console.error("Cancel order error:", err);

      showMessage(
        getErrorMessage(
          err,
          "Unable to cancel this order. Please try again."
        ),
        "error"
      );
    } finally {
      setActionLoading(null);
    }
  };

  /* =======================================================
     RETURN / EXCHANGE FORM
  ======================================================= */

  const resetReturnForm = () => {
    setReturnForm({
      request_type: "refund",
      exchange_type: "same_product",
      exchange_variant: "",
      reason: "",
      description: "",
      bank_account_holder: "",
      bank_account_number: "",
      confirm_account_number: "",
      bank_name: "",
      bank_ifsc: "",
    });

    setVariants([]);
  };

  const openReturnModal = (order, item) => {
    resetReturnForm();

    setReturnModal({ order, item });

    setError("");
    setSuccess("");
  };

  const closeReturnModal = () => {
    if (returnSubmitting) return;

    setReturnModal(null);
    resetReturnForm();
  };

  const handleReturnSubmit = async () => {
    if (!returnModal || returnSubmitting) return;

    const { order, item } = returnModal;

    const isExchange = returnForm.request_type === "exchange";

    const isCOD = normalizeStatus(order.payment_method) === "cod";

    if (!item.id) {
      showMessage(
        "Order item information is missing. Please contact support.",
        "error"
      );
      return;
    }

    if (!returnForm.reason) {
      showMessage("Please select a reason for your request.", "error");
      return;
    }

    if (
      returnForm.reason === "other" &&
      !returnForm.description.trim()
    ) {
      showMessage("Please describe your reason.", "error");
      return;
    }

    if (isExchange && !returnForm.exchange_variant) {
      showMessage("Please select an exchange variant.", "error");
      return;
    }

    if (isExchange) {
      const selectedVariant = variants.find(
        (variant) =>
          String(variant.id) === String(returnForm.exchange_variant)
      );

      if (!selectedVariant) {
        showMessage(
          "Please select a valid available exchange variant.",
          "error"
        );
        return;
      }

      const originalProductId =
        typeof item.product === "object"
          ? item.product?.id
          : item.product;

      if (
        returnForm.exchange_type === "same_product" &&
        String(selectedVariant.product) !== String(originalProductId)
      ) {
        showMessage(
          "Please select a variant of the same product.",
          "error"
        );
        return;
      }

      if (
        returnForm.exchange_type === "different_product" &&
        String(selectedVariant.product) === String(originalProductId)
      ) {
        showMessage(
          "Please select a different product.",
          "error"
        );
        return;
      }
    }

    if (!isExchange && isCOD) {
      const {
        bank_account_holder,
        bank_account_number,
        confirm_account_number,
        bank_name,
        bank_ifsc,
      } = returnForm;

      if (
        !bank_account_holder.trim() ||
        !bank_account_number ||
        !confirm_account_number ||
        !bank_name.trim() ||
        !bank_ifsc.trim()
      ) {
        showMessage(
          "Please complete all required bank details.",
          "error"
        );
        return;
      }

      if (!/^\d{9,18}$/.test(bank_account_number)) {
        showMessage(
          "Bank account number must contain 9 to 18 digits.",
          "error"
        );
        return;
      }

      if (bank_account_number !== confirm_account_number) {
        showMessage(
          "Bank account numbers do not match.",
          "error"
        );
        return;
      }

      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bank_ifsc.trim())) {
        showMessage(
          "Please enter a valid IFSC code.",
          "error"
        );
        return;
      }
    }

    const payload = {
      order_item: item.id,
      request_type: returnForm.request_type,
      reason: returnForm.reason,
      description: returnForm.description.trim(),
    };

    if (isExchange) {
      payload.exchange_type = returnForm.exchange_type;
      payload.exchange_variant = Number(returnForm.exchange_variant);
    } else if (isCOD) {
      payload.bank_account_holder =
        returnForm.bank_account_holder.trim();

      payload.bank_account_number =
        returnForm.bank_account_number;

      payload.confirm_account_number =
        returnForm.confirm_account_number;

      payload.bank_name = returnForm.bank_name.trim();

      payload.bank_ifsc = returnForm.bank_ifsc.trim().toUpperCase();
    }

    setReturnSubmitting(true);
    setError("");
    setSuccess("");

    try {
      await api.post(`orders/return/${order.id}/`, payload);

      setReturnModal(null);
      resetReturnForm();

      showMessage(
        isExchange
          ? "Your exchange request has been submitted successfully."
          : "Your refund request has been submitted successfully."
      );

      await fetchOrders();
    } catch (err) {
      console.error("Return / Exchange request error:", err);

      showMessage(
        getErrorMessage(
          err,
          "Unable to submit your request. Please try again."
        ),
        "error"
      );
    } finally {
      setReturnSubmitting(false);
    }
  };

  /* =======================================================
     ORDER HELPERS
  ======================================================= */

  const canCancel = (status) =>
    ["pending", "confirmed"].includes(normalizeStatus(status));

  const canReturn = (status) =>
    normalizeStatus(status) === "delivered";

  const getItems = (order) =>
    Array.isArray(order.items) ? order.items : [];

  const getItemName = (item) =>
    item.product_name ||
    item.product?.name ||
    item.name ||
    "Product";

  const getItemImage = (item) =>
    item.product_image ||
    item.image ||
    item.product?.image ||
    item.product?.images?.[0]?.image ||
    "";

  const getItemQuantity = (item) =>
    item.quantity ?? item.qty ?? 1;

  const getItemPrice = (item) =>
    item.price ?? item.unit_price ?? item.product?.price ?? 0;

  const getAddress = (order) => {
    if (typeof order.address === "string") {
      return [
        order.address,
        order.city,
        order.state,
        order.pincode,
      ]
        .filter(Boolean)
        .join(", ");
    }

    if (order.address && typeof order.address === "object") {
      return [
        order.address.address_line,
        order.address.city,
        order.address.state,
        order.address.pincode,
      ]
        .filter(Boolean)
        .join(", ");
    }

    return [
      order.address_line,
      order.city,
      order.state,
      order.pincode,
    ]
      .filter(Boolean)
      .join(", ");
  };

  const getPaymentMethod = (order) =>
    order.payment_method_display ||
    order.payment_method ||
    order.payment_type ||
    "Not available";

  const isPaid = (order) =>
  normalizeStatus(order.payment_status) === "paid";

// =====================================================
// INVOICE DOWNLOAD ELIGIBILITY
// =====================================================

const canDownloadInvoice = (order) => {
  const status = normalizeStatus(order.status);
  const paymentStatus = normalizeStatus(order.payment_status);

  if (["cancelled", "canceled"].includes(status)) {
    return false;
  }

  if (paymentStatus === "failed") {
    return false;
  }

  if (paymentStatus === "refunded") {
    return true;
  }

  if (normalizeStatus(order.payment_method) === "cod") {
    return true;
  }

  return paymentStatus === "paid";
};

  const getItemReturnRequests = (order, itemId) => {
    if (!Array.isArray(order.return_requests)) return [];

    return order.return_requests.filter(
      (request) =>
        String(
          typeof request.order_item === "object"
            ? request.order_item?.id
            : request.order_item
        ) === String(itemId)
    );
  };

  const hasActiveReturnForItem = (order, itemId) =>
    getItemReturnRequests(order, itemId).some((request) =>
      ACTIVE_RETURN_STATUSES.includes(normalizeStatus(request.status))
    );

  const getLatestReturnRequest = (order, itemId) => {
    const requests = getItemReturnRequests(order, itemId);

    return [...requests].sort(
      (a, b) =>
        new Date(b.requested_at || b.created_at || 0) -
        new Date(a.requested_at || a.created_at || 0)
    )[0] || null;
  };

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <div className="my-orders-page">
      <Navbar />

      <main className="my-orders-container">
        {/* PAGE HEADER */}

        <div className="orders-page-heading">
          <div>
            <span className="orders-eyebrow">
              YOUR STYLO ACCOUNT
            </span>

            <h1>My Orders</h1>

            <p>
              View, manage and track all your purchases in one place.
            </p>
          </div>

          <div className="orders-heading-icon">
            <ShoppingBag size={27} />
          </div>
        </div>

        {/* ALERTS */}

        {success && (
          <div className="orders-alert orders-alert-success">
            <CheckCircle2 size={18} />

            <span>{success}</span>

            <button
              type="button"
              onClick={() => setSuccess("")}
              aria-label="Dismiss success message"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {error && (
          <div className="orders-alert orders-alert-error">
            <AlertCircle size={18} />

            <span>{error}</span>

            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error message"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* LOADING */}

        {loading ? (
          <div className="orders-loading">
            <LoaderCircle
              className="loading-spinner"
              size={34}
            />

            <p>Loading your orders...</p>
          </div>
        ) : orders.length === 0 ? (
          /* EMPTY ORDERS */

          <div className="orders-empty">
            <div className="empty-icon">
              <ShoppingBag size={38} />
            </div>

            <h2>No orders yet</h2>

            <p>
              Your orders will appear here once you make a purchase.
            </p>

            <Link to="/home" className="continue-shopping-btn">
              Explore Collection
            </Link>
          </div>
        ) : (
          <>
            {/* SUMMARY */}

            <div className="orders-summary-row">
              <div>
                <span className="summary-label">Total Orders</span>
                <strong>{orders.length}</strong>
              </div>

              <div>
                <span className="summary-label">Showing</span>
                <strong>{filteredOrders.length}</strong>
              </div>

              <div>
                <span className="summary-label">Delivered</span>

                <strong>
                  {
                    orders.filter(
                      (order) =>
                        normalizeStatus(order.status) === "delivered"
                    ).length
                  }
                </strong>
              </div>
            </div>

            {/* SEARCH */}

            <div className="orders-toolbar">
              <div className="orders-search-box">
                <Search size={19} />

                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) =>
                    setSearchQuery(event.target.value)
                  }
                  placeholder="Search by order number, status or product..."
                  aria-label="Search orders"
                />

                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                  >
                    <X size={17} />
                  </button>
                )}
              </div>

              <span className="orders-results-count">
                {filteredOrders.length}{" "}
                {filteredOrders.length === 1 ? "order" : "orders"}
              </span>
            </div>

            {/* NO SEARCH RESULTS */}

            {filteredOrders.length === 0 ? (
              <div className="orders-no-results">
                <Search size={30} />

                <h3>No matching orders</h3>

                <p>
                  Try another order number, product name or status.
                </p>

                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                >
                  Clear Search
                </button>
              </div>
            ) : (
              /* ORDER LIST */

              <div className="orders-list">
                {filteredOrders.map((order) => {
                  const items = getItems(order);

                  const isExpanded = expandedOrder === order.id;

                

                  return (
                    <article className="order-card" key={order.id}>
                      {/* ORDER HEADER */}

                      <div className="order-card-header">
                        <div className="order-header-main">
                          <div className="order-number-block">
                            <span className="order-number-label">
                              ORDER ID
                            </span>

                            <strong>
                              #{order.order_number || order.id}
                            </strong>
                          </div>

                          <div className="order-date-block">
                            <CalendarDays size={15} />

                            <span>
                              {formatDate(
                                order.created_at || order.order_date
                              )}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`order-status-badge ${getStatusClass(
                            order.status
                          )}`}
                        >
                          {getStatusLabel(order.status)}
                        </span>
                      </div>

                      <div className="order-card-body">
                        {/* PROGRESS */}

                        <OrderProgress status={order.status} />

                        {/* ORDER PRODUCTS */}

                        <div className="order-products">
                          {items.length > 0 ? (
                            items.map((item, index) => {
                              const image = getItemImage(item);

                              const activeReturn =
                                hasActiveReturnForItem(order, item.id);

                              const latestRequest =
                                getLatestReturnRequest(order, item.id);

                              return (
                                <div
                                  className="order-product-wrapper"
                                  key={item.id || index}
                                >
                                  <div className="order-product">
                                    <div className="order-product-image">
                                      {image ? (
                                        <img
                                          src={image}
                                          alt={getItemName(item)}
                                        />
                                      ) : (
                                        <ImageIcon size={24} />
                                      )}
                                    </div>

                                    <div className="order-product-info">
                                      <strong>
                                        {getItemName(item)}
                                      </strong>

                                      <span>
                                        Qty: {getItemQuantity(item)}
                                      </span>

                                      {item.size && (
                                        <span>Size: {item.size}</span>
                                      )}

                                      {item.color && (
                                        <span>Color: {item.color}</span>
                                      )}

                                      <span>
                                        {formatPrice(getItemPrice(item))}
                                      </span>
                                    </div>
                                  </div>

                                  {/* ITEM RETURN STATUS */}

                                  {latestRequest && (
                                    <div className="item-return-status">
                                      <div>
                                        <RefreshCw size={15} />

                                        <span>
                                          {getStatusLabel(
                                            latestRequest.request_type
                                          )}{" "}
                                          request:{" "}
                                          <strong>
                                            {getStatusLabel(
                                              latestRequest.status
                                            )}
                                          </strong>
                                        </span>
                                      </div>

                                      {latestRequest.admin_note && (
                                        <p>
                                          Admin note:{" "}
                                          {latestRequest.admin_note}
                                        </p>
                                      )}
                                    </div>
                                  )}

                                  {/* ITEM-SPECIFIC RETURN BUTTON */}

                                  {canReturn(order.status) &&
                                    !activeReturn && (
                                      <button
                                        type="button"
                                        className="order-action-btn return-action item-return-button"
                                        onClick={() =>
                                          openReturnModal(order, item)
                                        }
                                      >
                                        <RefreshCw size={15} />

                                        {latestRequest
                                          ? "Request Again"
                                          : "Return / Exchange"}
                                      </button>
                                    )}

                                  {activeReturn && (
                                    <div className="item-active-return-note">
                                      <Clock3 size={14} />

                                      An active request already exists for
                                      this item.
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            <p className="order-no-items">
                              Product details are not available.
                            </p>
                          )}
                        </div>

                        {/* ORDER TOTAL */}

                        <div className="order-total-row">
                          <span>Order Total</span>

                          <strong>
                            {formatPrice(order.total_amount)}
                          </strong>
                        </div>

                        {/* ORDER ACTIONS */}

                        <div className="order-card-actions">
                          <button
                            type="button"
                            className="order-action-btn primary-action"
                            onClick={() => toggleDetails(order.id)}
                          >
                            {isExpanded ? "Hide Details" : "View Details"}

                            {isExpanded ? (
                              <ChevronUp size={16} />
                            ) : (
                              <ChevronDown size={16} />
                            )}
                          </button>

                          <button
  type="button"
  className="order-action-btn"
  onClick={() => handleTrackOrder(order.id)}
>
  <Truck size={16} />
  Track Order
</button>

                          {canDownloadInvoice(order) && (
                            <button
                              type="button"
                              className="order-action-btn"
                              onClick={() =>
                                handleInvoiceDownload(order.id)
                              }
                              disabled={invoiceLoading === order.id}
                            >
                              {invoiceLoading === order.id ? (
                                <LoaderCircle
                                  className="button-spinner"
                                  size={16}
                                />
                              ) : (
                                <FileText size={16} />
                              )}

                              {invoiceLoading === order.id
                                ? "Downloading..."
                                : "Invoice"}
                            </button>
                          )}

                          {canCancel(order.status) && (
                            <button
                              type="button"
                              className="order-action-btn cancel-action"
                              onClick={() => openCancelModal(order)}
                            >
                              <XCircle size={16} />
                              Cancel Order
                            </button>
                          )}
                        </div>

                        {/* TRACKING */}

                        

                        {/* ORDER DETAILS */}

                        {isExpanded && (
                          <section className="order-details-panel">
                            <div className="details-panel-heading">
                              <h3>Order Details</h3>

                              <span>
                                #{order.order_number || order.id}
                              </span>
                            </div>

                            <div className="order-details-grid">
                              {/* ADDRESS */}

                              <div className="detail-box">
                                <h4>
                                  <MapPin size={16} />
                                  Delivery Address
                                </h4>

                                <InfoRow
                                  label="Name"
                                  value={order.full_name}
                                />

                                <InfoRow
                                  label="Phone"
                                  value={order.phone_number}
                                />

                                <p className="detail-address">
                                  {getAddress(order) ||
                                    "Address not available"}
                                </p>
                              </div>

                              {/* PAYMENT */}

                              <div className="detail-box">
                                <h4>
                                  <CreditCard size={16} />
                                  Payment Information
                                </h4>

                                <InfoRow
                                  label="Method"
                                  value={getPaymentMethod(order)}
                                />

                                <InfoRow
                                  label="Payment Status"
                                  value={getStatusLabel(
                                    order.payment_status
                                  )}
                                />

                                <InfoRow
                                  label="Order Date"
                                  value={formatDate(order.created_at)}
                                />
                              </div>
                            </div>

                            {/* PRICE SUMMARY */}

                            <div className="price-breakdown">
                              <h4>Price Summary</h4>

                              <InfoRow
                                label="Subtotal"
                                value={formatPrice(order.subtotal)}
                              />

                              <InfoRow
                                label="Shipping"
                                value={formatPrice(order.shipping_charge)}
                              />

                              <InfoRow
                                label="Tax"
                                value={formatPrice(order.tax_amount)}
                              />

                              {Number(order.discount_amount || 0) > 0 && (
                                <InfoRow
                                  label="Discount"
                                  value={`-${formatPrice(
                                    order.discount_amount
                                  )}`}
                                />
                              )}

                              <div className="price-total">
                                <span>Total Amount</span>

                                <strong>
                                  {formatPrice(order.total_amount)}
                                </strong>
                              </div>
                            </div>

                            {/* RETURN REQUEST HISTORY */}

                            {Array.isArray(order.return_requests) &&
                              order.return_requests.length > 0 && (
                                <div className="return-history-panel">
                                  <h4>
                                    <RotateCcw size={17} />
                                    Return / Exchange History
                                  </h4>

                                  {order.return_requests.map((request) => (
                                    <div
                                      className="return-history-item"
                                      key={request.id}
                                    >
                                      <div>
                                        <strong>
                                          {getStatusLabel(
                                            request.request_type
                                          )}
                                        </strong>

                                        <span
                                          className={`order-status-badge ${getStatusClass(
                                            request.status
                                          )}`}
                                        >
                                          {getStatusLabel(request.status)}
                                        </span>
                                      </div>

                                      <p>
                                        Reason:{" "}
                                        {RETURN_REASONS.find(
                                          (reason) =>
                                            reason.value === request.reason
                                        )?.label || request.reason}
                                      </p>

                                      {request.description && (
                                        <p>{request.description}</p>
                                      )}

                                      {request.admin_note && (
                                        <p>
                                          Admin note: {request.admin_note}
                                        </p>
                                      )}

                                      <small>
                                        {formatDateTime(
                                          request.requested_at
                                        )}
                                      </small>
                                    </div>
                                  ))}
                                </div>
                              )}

                            {/* CANCELLATION */}

                            {order.cancellation_reason && (
                              <div className="cancellation-info">
                                <strong>Cancellation reason</strong>

                                <p>{order.cancellation_reason}</p>
                              </div>
                            )}
                          </section>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* CANCEL MODAL */}

      <CancelOrderModal
        order={cancelModal}
        reason={cancelReason}
        setReason={setCancelReason}
        onClose={closeCancelModal}
        onConfirm={handleCancelOrder}
        loading={Boolean(actionLoading)}
      />

      {/* RETURN / EXCHANGE MODAL */}

      <ReturnExchangeModal
        modal={returnModal}
        form={returnForm}
        setForm={setReturnForm}
        variants={variants}
        variantsLoading={variantsLoading}
        submitting={returnSubmitting}
        onClose={closeReturnModal}
        onSubmit={handleReturnSubmit}
      />
    </div>
  );
}

export default MyOrders;
