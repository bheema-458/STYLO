
import { memo, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "./OrderSuccess.css";

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const formatPrice = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatLabel = (value) => {
  if (!value) return "Processing";

  return String(value)
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const getPaymentMethod = (method) => {
  const value = String(method || "").toLowerCase();

  if (value.includes("razorpay")) return "Razorpay";
  if (value === "cod" || value.includes("cash")) {
    return "Cash on Delivery";
  }

  return formatLabel(method);
};

const isPaymentSuccessful = (status) => {
  const value = String(status || "").toLowerCase();

  return ["paid", "success", "successful", "captured", "completed"].includes(
    value
  );
};

// --------------------------------------------------
// MEMOIZED PRODUCT COMPONENT
// --------------------------------------------------

const OrderProduct = memo(function OrderProduct({ item }) {
  const image =
    item.image ||
    item.product_image ||
    item.image_url ||
    item.product?.image;

  return (
    <div className="os-product">
      <div className="os-product-image">
        {image ? (
          <img src={image} alt={item.product_name || "Product"} />
        ) : (
          <span>STYLO</span>
        )}
      </div>

      <div className="os-product-info">
        <h4>{item.product_name || item.product?.name || "Product"}</h4>

        <p>
          {item.size && <>Size: {item.size}</>}
          {item.size && item.color && " · "}
          {item.color && <>Color: {item.color}</>}
        </p>

        <span>Qty: {item.quantity || 1}</span>
      </div>

      <strong className="os-product-price">
        {formatPrice(
          item.total_price ??
          Number(item.price || 0) * Number(item.quantity || 1)
        )}
      </strong>
    </div>
  );
});

// --------------------------------------------------
// ORDER SUCCESS PAGE
// --------------------------------------------------

function OrderSuccess() {
  const navigate = useNavigate();
  const location = useLocation();

  const order = location.state?.order;

  const orderDate = useMemo(() => {
    if (!order?.created_at) return "-";

    return new Date(order.created_at).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  }, [order?.created_at]);

  const paymentMethod = getPaymentMethod(order?.payment_method);

  const paymentStatus = String(
    order?.payment_status || "pending"
  );

  const paid = isPaymentSuccessful(paymentStatus);

  const items = useMemo(
    () => (Array.isArray(order?.items) ? order.items : []),
    [order?.items]
  );

  // --------------------------------------------------
  // EMPTY ORDER STATE
  // --------------------------------------------------

  if (!order) {
    return (
      <main className="os-empty-page">
        <div className="os-empty-card">
          <div className="os-empty-icon">!</div>

          <h2>Order Details Not Found</h2>

          <p>
            We couldn't find your recent order details.
            Please visit your orders to view your purchases.
          </p>

          <button
            className="os-primary-btn"
            onClick={() => navigate("/my-orders")}
          >
            View My Orders
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="order-success-page">
      <div className="os-container">

        {/* SUCCESS HEADER */}

        <section className="os-hero">

          <div className="os-success-animation">
            <svg viewBox="0 0 52 52" aria-hidden="true">
              <circle
                className="os-check-circle"
                cx="26"
                cy="26"
                r="24"
              />
              <path
                className="os-check-path"
                d="M14 27l8 8 16-18"
              />
            </svg>
          </div>

          <span className="os-eyebrow">
            THANK YOU FOR CHOOSING STYLO
          </span>

          <h1>Your Order is Confirmed!</h1>

          <p>
            Your style journey starts here. We've received
            your order and we're getting it ready for you.
          </p>

          <div className="os-order-reference">
            <span>ORDER REFERENCE</span>
            <strong>{order.order_number || "N/A"}</strong>
          </div>

          <div className="os-confirmation-note">
            <span>✦</span>
            <p>
              A little more style is on its way to you!
            </p>
          </div>

        </section>

        {/* ORDER INFORMATION */}

        <section className="os-details-card">

          <div className="os-section-heading">
            <div>
              <span className="os-section-label">YOUR PURCHASE</span>
              <h2>Order Summary</h2>
            </div>

            <span className="os-order-status">
              {formatLabel(order.status)}
            </span>
          </div>

          {/* ORDER META */}

          <div className="os-meta-grid">

            <div className="os-meta-item">
              <span>Order Number</span>
              <strong>{order.order_number || "N/A"}</strong>
            </div>

            <div className="os-meta-item">
              <span>Order Date</span>
              <strong>{orderDate}</strong>
            </div>

            <div className="os-meta-item">
              <span>Payment Method</span>
              <strong>{paymentMethod}</strong>
            </div>

            <div className="os-meta-item">
              <span>Payment Status</span>
              <strong
                className={
                  paid ? "os-paid" : "os-pending"
                }
              >
                {paid
                  ? "Paid"
                  : formatLabel(paymentStatus)}
              </strong>
            </div>

          </div>

          {/* DELIVERY ADDRESS */}

          <div className="os-divider" />

          <div className="os-subsection-heading">
            <div className="os-heading-icon">⌖</div>
            <div>
              <h3>Delivery Address</h3>
              <p>Shipping information</p>
            </div>
          </div>

          <div className="os-address-box">
            <strong>{order.full_name || "Customer"}</strong>

            <p>{order.address || ""}</p>

            <p>
              {[order.city, order.state]
                .filter(Boolean)
                .join(", ")}
              {order.pincode ? ` - ${order.pincode}` : ""}
            </p>

            <p>
              {order.phone_number
                ? `Phone: ${order.phone_number}`
                : ""}
            </p>
          </div>

          {/* PRODUCTS */}

          <div className="os-divider" />

          <div className="os-subsection-heading">
            <div className="os-heading-icon">▤</div>
            <div>
              <h3>Items Ordered</h3>
              <p>{items.length} product(s) in this order</p>
            </div>
          </div>

          <div className="os-products-list">
            {items.length > 0 ? (
              items.map((item, index) => (
                <OrderProduct
                  key={item.id ?? `${item.product_name}-${index}`}
                  item={item}
                />
              ))
            ) : (
              <p className="os-no-products">
                Product details are unavailable.
              </p>
            )}
          </div>

          {/* PRICE BREAKDOWN */}

          <div className="os-divider" />

          <div className="os-price-breakdown">

            <div className="os-price-row">
              <span>Subtotal</span>
              <strong>{formatPrice(order.subtotal)}</strong>
            </div>

            <div className="os-price-row">
              <span>Shipping Charge</span>
              <strong>
                {Number(order.shipping_charge) === 0
                  ? "FREE"
                  : formatPrice(order.shipping_charge)}
              </strong>
            </div>

            {Number(order.discount_amount) > 0 && (
              <div className="os-price-row os-discount">
                <span>Discount</span>
                <strong>
                  -{formatPrice(order.discount_amount)}
                </strong>
              </div>
            )}

            <div className="os-total-row">
              <span>Total Amount</span>
              <strong>{formatPrice(order.total_amount)}</strong>
            </div>

          </div>

          {/* PAYMENT MESSAGE */}

          <div className="os-payment-note">
            <span>{paid ? "✓" : "ℹ"}</span>

            <p>
              {paid
                ? "Your payment has been successfully received. Thank you!"
                : paymentMethod === "Cash on Delivery"
                  ? "Please keep the payment ready when your order is delivered."
                  : "Your payment is currently being processed. Please check your order status before trying again."}
            </p>
          </div>

        </section>

        {/* BOTTOM ACTIONS */}

        <section className="os-bottom">

          <div className="os-bottom-message">
            <span>STYLO</span>
            <p>Wear your confidence. Define your style.</p>
          </div>

          <div className="os-actions">

            <button
              className="os-primary-btn"
              onClick={() => navigate("/my-orders")}
            >
              View My Orders <span>→</span>
            </button>

            <button
              className="os-secondary-btn"
              onClick={() => navigate("/home")}
            >
              Continue Shopping
            </button>

          </div>

        </section>

      </div>
    </main>
  );
}

export default OrderSuccess;
