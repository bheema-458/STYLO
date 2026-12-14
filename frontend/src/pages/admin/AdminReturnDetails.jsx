
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  RotateCcw,
  ArrowLeftRight,
  Package,
  User,
  FileText,
  CalendarDays,
  IndianRupee,
  RefreshCw,
  AlertCircle,
} from "lucide-react";

import { adminApi } from "../../api";
import "./AdminReturnDetails.css";

function AdminReturnDetails() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [item, setItem] = useState(location.state?.returnItem || null);
  const [loading, setLoading] = useState(!location.state?.returnItem);
  const [error, setError] = useState("");

  useEffect(() => {
    if (item) return;

    const fetchDetails = async () => {
      try {
        setLoading(true);

        const response = await adminApi.get(
          `orders/admin/returns/${id}/`
        );

        setItem(response.data);
      } catch (err) {
        if ([401, 403].includes(err.response?.status)) {
          localStorage.removeItem("admin_access");
          localStorage.removeItem("admin_refresh");
          navigate("/admin/login", { replace: true });
          return;
        }

        setError(
          err.response?.data?.error ||
          "Unable to load return request details."
        );
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [id, item, navigate]);

  const formatDate = (value) => {
    if (!value) return "—";

    return new Date(value).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  const formatAmount = (value) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
    }).format(Number(value || 0));

  
  const customerName =
    item?.customer_name ||
    item?.order?.full_name ||
    item?.order?.user?.full_name ||
    [
      item?.user?.first_name,
      item?.user?.last_name,
    ].filter(Boolean).join(" ") ||
    item?.user?.username ||
    item?.order?.user?.username ||
    "Customer";

  const customerEmail =
    item?.customer_email ||
    item?.user?.email ||
    item?.order?.user?.email ||
    "—";

  const orderNumber =
    item?.order_number ||
    item?.order?.order_number ||
    `#${item?.order?.id || item?.order || "—"}`;


  const product = item.order_item_details || {};
  const exchange = item.exchange_variant_details || {};

  return (
    <div className="return-details-page">

      <Link to="/admin/returns" className="return-details-back">
        <ArrowLeft size={18} />
        Back to Return Requests
      </Link>

      <header className="return-details-header">
        <div>
          <span>STYLO ADMINISTRATION</span>
          <h1>Return Request #{item.id}</h1>
          <p>Review complete customer return or exchange information.</p>
        </div>

        <span className={`return-details-status ${item.status}`}>
          {item.status || "Unknown"}
        </span>
      </header>

      <div className="return-details-grid">

        <section className="return-details-card">
          <h2><User size={19} /> Customer Information</h2>

          <div className="return-detail-row">
            <span>Customer Name</span>
            <strong>{customerName}</strong>
          </div>

          <div className="return-detail-row">
            <span>Email</span>
            <strong>{customerEmail}</strong>
          </div>

          <div className="return-detail-row">
            <span>Order Number</span>
            <strong>{orderNumber}</strong>
          </div>
        </section>

        <section className="return-details-card">
          <h2><FileText size={19} /> Request Information</h2>

          <div className="return-detail-row">
            <span>Request Type</span>
            <strong>{item.request_type || "—"}</strong>
          </div>

          <div className="return-detail-row">
            <span>Reason</span>
            <strong>{item.reason?.replaceAll("_", " ") || "—"}</strong>
          </div>

          <div className="return-detail-row">
            <span>Requested Date</span>
            <strong>{formatDate(item.requested_at)}</strong>
          </div>

          <div className="return-detail-row">
            <span>Description</span>
            <strong>{item.description || "No description provided"}</strong>
          </div>
        </section>

        <section className="return-details-card">
          <h2><Package size={19} /> Original Order Item</h2>

          <div className="return-detail-row">
            <span>Product</span>
            <strong>{product.product_name || "—"}</strong>
          </div>

          <div className="return-detail-row">
            <span>Size</span>
            <strong>{product.size || "—"}</strong>
          </div>

          <div className="return-detail-row">
            <span>Color</span>
            <strong>{product.color || "—"}</strong>
          </div>

          <div className="return-detail-row">
            <span>Quantity</span>
            <strong>{product.quantity ?? "—"}</strong>
          </div>

          <div className="return-detail-row">
            <span>Item Price</span>
            <strong>{formatAmount(product.total_price)}</strong>
          </div>
        </section>

        {item.request_type === "exchange" && (
          <section className="return-details-card">
            <h2><ArrowLeftRight size={19} /> Exchange Information</h2>

            <div className="return-detail-row">
              <span>Exchange Type</span>
              <strong>{item.exchange_type?.replaceAll("_", " ") || "—"}</strong>
            </div>

            <div className="return-detail-row">
              <span>New Product</span>
              <strong>{exchange.product_name || "—"}</strong>
            </div>

            <div className="return-detail-row">
              <span>New Size</span>
              <strong>{exchange.size_name || "—"}</strong>
            </div>

            <div className="return-detail-row">
              <span>New Color</span>
              <strong>{exchange.color_name || "—"}</strong>
            </div>

            <div className="return-detail-row">
              <span>SKU</span>
              <strong>{exchange.sku || "—"}</strong>
            </div>
          </section>
        )}

        {item.request_type === "refund" && (
          <section className="return-details-card">
            <h2><IndianRupee size={19} /> Refund Information</h2>

            {item.refunds?.length > 0 ? (
              item.refunds.map((refund) => (
                <div key={refund.id} className="return-refund-block">
                  <div className="return-detail-row">
                    <span>Refund Amount</span>
                    <strong>{formatAmount(refund.amount)}</strong>
                  </div>

                  <div className="return-detail-row">
                    <span>Method</span>
                    <strong>{refund.refund_method || "—"}</strong>
                  </div>

                  <div className="return-detail-row">
                    <span>Status</span>
                    <strong>{refund.status || "—"}</strong>
                  </div>

                  <div className="return-detail-row">
                    <span>Transaction Reference</span>
                    <strong>{refund.manual_reference || "—"}</strong>
                  </div>
                </div>
              ))
            ) : (
              <p>No refund record has been created yet.</p>
            )}
          </section>
        )}

        <section className="return-details-card">
          <h2><CalendarDays size={19} /> Admin Review</h2>

          <div className="return-detail-row">
            <span>Reviewed By</span>
            <strong>
              {item.reviewed_by?.username ||
                item.reviewed_by?.email ||
                "Not reviewed"}
            </strong>
          </div>

          <div className="return-detail-row">
            <span>Reviewed At</span>
            <strong>{formatDate(item.reviewed_at)}</strong>
          </div>

          <div className="return-detail-row">
            <span>Admin Note</span>
            <strong>{item.admin_note || "No admin note"}</strong>
          </div>
        </section>

      </div>
    </div>
  );
}

export default AdminReturnDetails;
