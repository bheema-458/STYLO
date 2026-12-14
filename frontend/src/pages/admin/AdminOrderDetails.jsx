
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Package,
  User,
  MapPin,
  CreditCard,
  CalendarDays,
  ShoppingBag,
  Truck,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock3,
} from "lucide-react";

import { adminApi } from "../../api";
import "./AdminOrderDetails.css";

function AdminOrderDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [order, setOrder] = useState(location.state?.order || null);
  const [loading, setLoading] = useState(!location.state?.order);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!localStorage.getItem("admin_access")) {
      navigate("/admin/login", { replace: true });
      return;
    }

    // Order data is passed from the Orders page.
    // If the page is refreshed or opened directly, fetch it from the API.
    if (location.state?.order) {
      setOrder(location.state.order);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const fetchOrder = async () => {
      try {
        setLoading(true);
        setError("");

        // Confirm this URL with your backend orders/urls.py.
        const response = await adminApi.get(`orders/admin/${id}/`);

        if (!cancelled) {
          setOrder(response.data);
        }
      } catch (err) {
        console.error("ADMIN ORDER DETAILS ERROR:", err);

        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.removeItem("admin_access");
          localStorage.removeItem("admin_refresh");
          window.dispatchEvent(new Event("authChanged"));
          navigate("/admin/login", { replace: true });
          return;
        }

        if (!cancelled) {
          setError(
            err.response?.data?.detail ||
            err.response?.data?.error ||
            "Unable to load order details. Please try again."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchOrder();

    return () => {
      cancelled = true;
    };
  }, [id, location.state, navigate]);

  const formatPrice = (value) =>
    `₹${Number(value || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const formatDate = (value) => {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStatusClass = (status) =>
    String(status || "pending").toLowerCase().replace(/\s+/g, "-");

  const getStatusIcon = (status) => {
    const value = String(status || "").toLowerCase();

    if (value === "delivered") return <CheckCircle2 size={17} />;
    if (value === "shipped") return <Truck size={17} />;
    if (value === "cancelled") return <AlertCircle size={17} />;

    return <Clock3 size={17} />;
  };

  const handleRefresh = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await adminApi.get(`orders/admin/${id}/`);
      setOrder(response.data);
    } catch (err) {
      console.error("ORDER REFRESH ERROR:", err);
      setError(
        err.response?.data?.detail ||
        "Unable to refresh order details."
      );
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="order-details-loading">
        <div className="order-details-spinner" />
        <p>Loading order details...</p>
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="order-details-error-page">
        <AlertCircle size={42} />
        <h2>Unable to Load Order</h2>
        <p>{error}</p>

        <button
          type="button"
          onClick={() => navigate("/admin/orders")}
        >
          <ArrowLeft size={17} />
          Back to Orders
        </button>
      </div>
    );
  }

  if (!order) return null;

  const items = order.items || [];

  const customerName = order.full_name || order.customer_name || "-";
  const customerPhone = order.phone_number || "-";
  const customerEmail = order.email || order.customer_email || "-";

  const paymentStatus = order.payment_status || "pending";
  const orderStatus = order.status || "pending";

  const paymentMethod =
    order.payment_method || order.payment_type || "-";

  const address = [
    order.address,
    order.city,
    order.state,
    order.pincode,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="admin-order-details-page">
      <header className="order-details-topbar">
        <div className="order-details-brand">
          <span className="order-details-brand-icon">
            <ShoppingBag size={21} />
          </span>
          <div>
            <h2>STYLO</h2>
            <span>ADMINISTRATION</span>
          </div>
        </div>

        <Link to="/admin/dashboard" className="order-details-dashboard-link">
          Admin Dashboard
        </Link>
      </header>

      <main className="order-details-container">
        <div className="order-details-breadcrumb">
          <Link to="/admin/dashboard">Dashboard</Link>
          <span>/</span>
          <Link to="/admin/orders">Order Management</Link>
          <span>/</span>
          <span>Order Details</span>
        </div>

        <div className="order-details-heading">
          <div>
            <button
              type="button"
              className="order-details-back"
              onClick={() => navigate("/admin/orders")}
            >
              <ArrowLeft size={17} />
              Back to Orders
            </button>

            <h1>Order Details</h1>
            <p>View customer, payment and delivery information.</p>
          </div>

          <button
            type="button"
            className="order-details-refresh"
            onClick={handleRefresh}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="order-details-inline-error">
            <AlertCircle size={17} />
            {error}
          </div>
        )}

        <section className="order-details-overview">
          <div>
            <span className="order-details-label">ORDER NUMBER</span>
            <h2>{order.order_number || `#${order.id}`}</h2>
            <p>
              <CalendarDays size={15} />
              {formatDate(order.created_at)}
            </p>
          </div>

          <div className="order-details-status-area">
            <span className="order-details-label">ORDER STATUS</span>
            <span className={`order-status-badge ${getStatusClass(orderStatus)}`}>
              {getStatusIcon(orderStatus)}
              {orderStatus}
            </span>
          </div>
        </section>

        <section className="order-details-summary-grid">
          <div className="order-details-summary-card">
            <span className="order-details-summary-icon">
              <ShoppingBag size={20} />
            </span>
            <div>
              <span>Total Items</span>
              <strong>
                {items.reduce(
                  (total, item) => total + Number(item.quantity || 0),
                  0
                )}
              </strong>
            </div>
          </div>

          <div className="order-details-summary-card">
            <span className="order-details-summary-icon">
              <CreditCard size={20} />
            </span>
            <div>
              <span>Payment Status</span>
              <strong className="order-details-summary-text">
                {paymentStatus}
              </strong>
            </div>
          </div>

          <div className="order-details-summary-card">
            <span className="order-details-summary-icon">
              <Package size={20} />
            </span>
            <div>
              <span>Order Total</span>
              <strong>{formatPrice(order.total_amount)}</strong>
            </div>
          </div>
        </section>

        <div className="order-details-main-grid">
          <div className="order-details-left-column">
            <section className="order-details-card">
              <div className="order-details-card-heading">
                <span className="order-details-section-icon">
                  <User size={19} />
                </span>
                <div>
                  <h3>Customer Information</h3>
                  <p>Customer contact details</p>
                </div>
              </div>

              <div className="order-details-info-list">
                <div>
                  <span>Full Name</span>
                  <strong>{customerName}</strong>
                </div>
                <div>
                  <span>Phone Number</span>
                  <strong>{customerPhone}</strong>
                </div>
                <div>
                  <span>Email Address</span>
                  <strong>{customerEmail}</strong>
                </div>
              </div>
            </section>

            <section className="order-details-card">
              <div className="order-details-card-heading">
                <span className="order-details-section-icon">
                  <MapPin size={19} />
                </span>
                <div>
                  <h3>Delivery Address</h3>
                  <p>Shipping destination</p>
                </div>
              </div>

              <div className="order-details-address">
                <strong>{customerName}</strong>
                <p>{address || "Address information not available."}</p>
                <p>Phone: {customerPhone}</p>
              </div>
            </section>

            <section className="order-details-card">
              <div className="order-details-card-heading">
                <span className="order-details-section-icon">
                  <Package size={19} />
                </span>
                <div>
                  <h3>Ordered Products</h3>
                  <p>{items.length} product line(s) in this order</p>
                </div>
              </div>

              {items.length > 0 ? (
                <div className="order-details-products">
                  {items.map((item, index) => (
                    <div
                      className="order-details-product"
                      key={item.id || index}
                    >
                      <div className="order-details-product-image">
                        <Package size={25} />
                      </div>

                      <div className="order-details-product-info">
                        <strong>{item.product_name || "Product"}</strong>
                        <p>
                          Size: {item.size || "-"} | Color:{" "}
                          {item.color || "-"}
                        </p>
                        <p>Quantity: {item.quantity || 0}</p>
                      </div>

                      <strong className="order-details-product-price">
                        {formatPrice(
                          item.total_price ??
                          Number(item.unit_price || item.price || 0) *
                            Number(item.quantity || 0)
                        )}
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="order-details-no-products">
                  No product details available.
                </p>
              )}
            </section>
          </div>

          <div className="order-details-right-column">
            <section className="order-details-card">
              <div className="order-details-card-heading">
                <span className="order-details-section-icon">
                  <CreditCard size={19} />
                </span>
                <div>
                  <h3>Payment Information</h3>
                  <p>Payment method and status</p>
                </div>
              </div>

              <div className="order-details-info-list">
                <div>
                  <span>Payment Method</span>
                  <strong>{paymentMethod}</strong>
                </div>
                <div>
                  <span>Payment Status</span>
                  <strong className={`payment-status-text ${getStatusClass(paymentStatus)}`}>
                    {paymentStatus}
                  </strong>
                </div>
                {order.payment_id && (
                  <div>
                    <span>Payment ID</span>
                    <strong className="order-details-payment-id">
                      {order.payment_id}
                    </strong>
                  </div>
                )}
              </div>
            </section>

            <section className="order-details-card">
              <div className="order-details-card-heading">
                <span className="order-details-section-icon">
                  <ShoppingBag size={19} />
                </span>
                <div>
                  <h3>Order Summary</h3>
                  <p>Complete price breakdown</p>
                </div>
              </div>

              <div className="order-details-price-list">
                <div>
                  <span>Subtotal</span>
                  <strong>{formatPrice(order.subtotal)}</strong>
                </div>
                <div>
                  <span>Shipping Charge</span>
                  <strong>{formatPrice(order.shipping_charge)}</strong>
                </div>
                {Number(order.discount_amount || 0) > 0 && (
                  <div>
                    <span>Discount</span>
                    <strong className="order-details-discount">
                      -{formatPrice(order.discount_amount)}
                    </strong>
                  </div>
                )}
                <div className="order-details-grand-total">
                  <span>Total Amount</span>
                  <strong>{formatPrice(order.total_amount)}</strong>
                </div>
              </div>
            </section>

            <section className="order-details-note">
              <CheckCircle2 size={19} />
              <div>
                <strong>Order Information</strong>
                <p>
                  Review the customer, product and payment details before
                  processing this order.
                </p>
              </div>
            </section>
          </div>
        </div>

        <footer className="order-details-footer">
          <span>STYLO Admin Panel</span>
          <span>Order Management</span>
        </footer>
      </main>
    </div>
  );
}

export default AdminOrderDetails;
