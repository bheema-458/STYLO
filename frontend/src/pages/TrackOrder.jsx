
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  MapPin,
  Package,
  Truck,
  CheckCircle2,
  Clock3,
  Phone,
  CreditCard,
  CalendarDays,
  ShoppingBag,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

// IMPORTANT:
// MyOrders.jsx-ൽ ഉപയോഗിക്കുന്ന അതേ api import path ഇവിടെ ഉപയോഗിക്കുക.
// ഉദാഹരണത്തിന്: import api from "../services/api";

import api from "../api";
import "./TrackOrder.css";

const ORDER_STEPS = [
  {
    key: "pending",
    title: "Order Placed",
    description: "We have received your order.",
    icon: ShoppingBag,
  },
  {
    key: "confirmed",
    title: "Order Confirmed",
    description: "Your order has been confirmed.",
    icon: CheckCircle2,
  },
  {
    key: "processing",
    title: "Processing",
    description: "Your order is being prepared.",
    icon: Package,
  },
  {
    key: "shipped",
    title: "Shipped",
    description: "Your package is on its way.",
    icon: Truck,
  },
  {
    key: "out_for_delivery",
    title: "Out for Delivery",
    description: "Your package is arriving soon.",
    icon: MapPin,
  },
  {
    key: "delivered",
    title: "Delivered",
    description: "Your order has been delivered.",
    icon: CheckCircle2,
  },
];

const STATUS_LABELS = {
  pending: "Order Placed",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getOrderList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.orders)) return data.orders;
  return [];
}

function getTrackingHistory(data) {
  if (Array.isArray(data)) return data;

  return (
    data?.tracking_history ||
    data?.history ||
    data?.status_history ||
    data?.results ||
    []
  );
}

function TrackOrder() {
  const { orderId } = useParams();
  const navigate = useNavigate();

  const [order, setOrder] = useState(null);
  const [trackingHistory, setTrackingHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const loadTrackingDetails = async () => {
      setLoading(true);
      setError("");

      try {
        const [ordersResponse, trackingResponse] = await Promise.all([
          api.get("orders/my-orders/"),
          api.get(`orders/detail/${orderId}/tracking/`),
        ]);

        if (!active) return;

        const orders = getOrderList(ordersResponse.data);

        const selectedOrder = orders.find(
          (item) => String(item.id) === String(orderId)
        );

        if (!selectedOrder) {
          setError("Order not found or you do not have access to this order.");
          setOrder(null);
          return;
        }

        setOrder(selectedOrder);
        setTrackingHistory(
          getTrackingHistory(trackingResponse.data)
        );
      } catch (err) {
        console.error("Track order error:", err);

        if (active) {
          setError(
            err?.response?.data?.detail ||
            err?.response?.data?.message ||
            "Unable to load tracking details. Please try again."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadTrackingDetails();

    return () => {
      active = false;
    };
  }, [orderId]);

  const currentStatus = order?.status || "pending";

  const currentStepIndex = ORDER_STEPS.findIndex(
    (step) => step.key === currentStatus
  );

  const isCancelled = currentStatus === "cancelled";

  const address = useMemo(() => {
    if (!order) return "";

    return [
      order.address,
      order.city,
      order.state,
      order.pincode,
    ]
      .filter(Boolean)
      .join(", ");
  }, [order]);

  const mapUrl = address
    ? `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`
    : "";

  const openGoogleMaps = () => {
    if (!address) return;

    window.open(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  if (loading) {
    return (
      <div className="track-loading">
        <div className="track-spinner" />
        <p>Loading your order tracking...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="track-error-page">
        <AlertCircle size={42} />
        <h2>Unable to load order</h2>
        <p>{error || "Order details are unavailable."}</p>
        <button onClick={() => navigate("/my-orders")}>
          <ArrowLeft size={17} />
          Back to My Orders
        </button>
      </div>
    );
  }

  const items = order.items || [];

  return (
    <main className="track-page">
      <div className="track-container">

        {/* HEADER */}

        <button
          className="track-back-btn"
          onClick={() => navigate("/my-orders")}
        >
          <ArrowLeft size={18} />
          Back to My Orders
        </button>

        <div className="track-page-heading">
          <div>
            <span className="track-eyebrow">STYLO ORDER TRACKING</span>
            <h1>Track Your Order</h1>
            <p>Stay updated on your order from purchase to delivery.</p>
          </div>

          <div className="track-order-badge">
            <Package size={18} />
            <span>{STATUS_LABELS[currentStatus] || currentStatus}</span>
          </div>
        </div>

        {/* ORDER SUMMARY */}

        <section className="track-summary-card">
          <div className="track-summary-item">
            <span>Order Number</span>
            <strong>{order.order_number || `#${order.id}`}</strong>
          </div>

          <div className="track-summary-item">
            <span>Order Date</span>
            <strong>{formatDate(order.created_at)}</strong>
          </div>

          <div className="track-summary-item">
            <span>Expected Delivery</span>
            <strong>
              {formatDate(order.expected_delivery_date)}
            </strong>
          </div>

          <div className="track-summary-item">
            <span>Order Status</span>
            <strong className="track-status-text">
              {STATUS_LABELS[currentStatus] || currentStatus}
            </strong>
          </div>
        </section>

        {/* CANCELLED ORDER */}

        {isCancelled ? (
          <section className="track-cancelled-card">
            <AlertCircle size={26} />
            <div>
              <h3>Order Cancelled</h3>
              <p>
                {order.cancellation_reason ||
                  "This order has been cancelled."}
              </p>
              {order.cancelled_at && (
                <small>
                  Cancelled on {formatDateTime(order.cancelled_at)}
                </small>
              )}
            </div>
          </section>
        ) : (
          <>
            {/* DELIVERY PROGRESS */}

            <section className="track-card">
              <div className="track-section-heading">
                <div>
                  <span className="track-eyebrow">ORDER JOURNEY</span>
                  <h2>Delivery Progress</h2>
                </div>
                <Truck size={25} />
              </div>

              <div className="track-timeline">
                {ORDER_STEPS.map((step, index) => {
                  const Icon = step.icon;
                  const completed = currentStepIndex >= index;
                  const current = currentStepIndex === index;

                  return (
                    <div
                      className={`track-step ${
                        completed ? "completed" : ""
                      } ${current ? "current" : ""}`}
                      key={step.key}
                    >
                      <div className="track-step-marker">
                        <Icon size={19} />
                      </div>

                      <div className="track-step-content">
                        <h3>{step.title}</h3>
                        <p>{step.description}</p>

                        {current && (
                          <span className="track-current-label">
                            Current Status
                          </span>
                        )}
                      </div>

                      {index !== ORDER_STEPS.length - 1 && (
                        <div className="track-step-line" />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* TRACKING HISTORY */}

        <section className="track-card">
          <div className="track-section-heading">
            <div>
              <span className="track-eyebrow">LATEST UPDATES</span>
              <h2>Tracking History</h2>
            </div>
            <Clock3 size={24} />
          </div>

          {trackingHistory.length > 0 ? (
            <div className="track-history-list">
              {trackingHistory.map((history, index) => (
                <div
                  className="track-history-item"
                  key={history.id || index}
                >
                  <div className="track-history-dot" />

                  <div className="track-history-content">
                    <strong>
                      {STATUS_LABELS[history.status] ||
                        history.status ||
                        "Order Update"}
                    </strong>

                    <p>
                      {history.description ||
                        "Your order status has been updated."}
                    </p>

                    <span>
                      {formatDateTime(
                        history.created_at || history.timestamp
                      )}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="track-empty-history">
              <Clock3 size={28} />
              <p>No additional tracking updates available yet.</p>
            </div>
          )}
        </section>

        {/* GOOGLE MAP */}

        <section className="track-card">
          <div className="track-section-heading">
            <div>
              <span className="track-eyebrow">DELIVERY LOCATION</span>
              <h2>Find Your Delivery Address</h2>
            </div>
            <MapPin size={25} />
          </div>

          {address ? (
            <>
              <div className="track-map">
                <iframe
                  title="STYLO delivery location"
                  src={mapUrl}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              </div>

              <div className="track-map-address">
                <MapPin size={21} />
                <div>
                  <strong>Delivery Address</strong>
                  <p>{address}</p>
                </div>
              </div>

              <button
                className="track-map-button"
                onClick={openGoogleMaps}
              >
                <MapPin size={17} />
                Open in Google Maps
              </button>

              <p className="track-map-note">
                Map shows your saved delivery address. It does not
                represent the live location of the delivery agent.
              </p>
            </>
          ) : (
            <p className="track-muted">
              Delivery address is not available.
            </p>
          )}
        </section>

        {/* PRODUCTS */}

        <section className="track-card">
          <div className="track-section-heading">
            <div>
              <span className="track-eyebrow">YOUR PURCHASE</span>
              <h2>Ordered Products</h2>
            </div>
            <ShoppingBag size={24} />
          </div>

          {items.length > 0 ? (
            <div className="track-products-list">
              {items.map((item) => {
                const image =
                  item.product_image ||
                  item.image ||
                  item.product?.image ||
                  item.product?.main_image;

                return (
                  <div className="track-product" key={item.id}>
                    <div className="track-product-image">
                      {image ? (
                        <img src={image} alt={item.product_name} />
                      ) : (
                        <Package size={30} />
                      )}
                    </div>

                    <div className="track-product-info">
                      <strong>{item.product_name}</strong>
                      <span>
                        Size: {item.size || "-"} · Color:{" "}
                        {item.color || "-"}
                      </span>
                      <span>Quantity: {item.quantity}</span>
                    </div>

                    <strong className="track-product-price">
                      ₹{Number(item.total_price || 0).toFixed(2)}
                    </strong>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="track-muted">No product details available.</p>
          )}
        </section>

        {/* DELIVERY AND PAYMENT DETAILS */}

        <div className="track-details-grid">

          <section className="track-card">
            <div className="track-section-heading">
              <div>
                <span className="track-eyebrow">SHIP TO</span>
                <h2>Delivery Details</h2>
              </div>
              <MapPin size={23} />
            </div>

            <div className="track-address-details">
              <strong>{order.full_name}</strong>
              <p>{address}</p>

              <div className="track-phone">
                <Phone size={16} />
                {order.phone_number || "Phone unavailable"}
              </div>
            </div>
          </section>

          <section className="track-card">
            <div className="track-section-heading">
              <div>
                <span className="track-eyebrow">PAYMENT</span>
                <h2>Payment Details</h2>
              </div>
              <CreditCard size={23} />
            </div>

            <div className="track-payment-details">
              <div>
                <span>Payment Method</span>
                <strong>
                  {order.payment_method === "razorpay"
                    ? "Razorpay"
                    : "Cash on Delivery"}
                </strong>
              </div>

              <div>
                <span>Payment Status</span>
                <strong className="track-payment-status">
                  {order.payment_status || "Pending"}
                </strong>
              </div>
            </div>
          </section>
        </div>

        {/* PRICE SUMMARY */}

        <section className="track-card track-price-card">
          <div className="track-section-heading">
            <div>
              <span className="track-eyebrow">ORDER BILL</span>
              <h2>Price Summary</h2>
            </div>
            <CalendarDays size={24} />
          </div>

          <div className="track-price-row">
            <span>Subtotal</span>
            <strong>
              ₹{Number(order.subtotal || 0).toFixed(2)}
            </strong>
          </div>

          <div className="track-price-row">
            <span>Shipping Charge</span>
            <strong>
              ₹{Number(order.shipping_charge || 0).toFixed(2)}
            </strong>
          </div>

          <div className="track-price-row">
            <span>Tax</span>
            <strong>
              ₹{Number(order.tax_amount || 0).toFixed(2)}
            </strong>
          </div>

          <div className="track-price-total">
            <span>Total Amount</span>
            <strong>
              ₹{Number(order.total_amount || 0).toFixed(2)}
            </strong>
          </div>
        </section>

        {/* FOOTER ACTION */}

        <div className="track-bottom-action">
          <button
            className="track-back-main"
            onClick={() => navigate("/my-orders")}
          >
            <ArrowLeft size={18} />
            Back to My Orders
          </button>
        </div>

      </div>
    </main>
  );
}

export default TrackOrder;
