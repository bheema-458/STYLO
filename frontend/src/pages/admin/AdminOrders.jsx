
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Tags,
  Palette,
  Ruler,
  Package,
  Layers,
  ShoppingBag,
  Warehouse,
  LogOut,
  Menu,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";

import { adminApi } from "../../api";
import "./AdminOrders.css";

const PAGE_SIZE = 50;

const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

const STATUS_LABELS = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const PAYMENT_STATUS_LABELS = {
  pending: "Pending",
  paid: "Paid",
  failed: "Failed",
  partially_refunded: "Partially Refunded",
  refunded: "Refunded",
};

const NAVIGATION_ITEMS = [
  { name: "Dashboard", path: "/admin/dashboard", icon: LayoutDashboard },
  { name: "Customers", path: "/admin/customers", icon: Users },
  { name: "Categories", path: "/admin/categories", icon: Tags },
  { name: "Colors", path: "/admin/colors", icon: Palette },
  { name: "Sizes", path: "/admin/sizes", icon: Ruler },
  { name: "Product Management", path: "/admin/products", icon: Package },
  { name: "Product Variants", path: "/admin/product-variants", icon: Layers },
  {name: "Inventory Management", path: "/admin/inventory", icon: Warehouse, },
  { name: "Order Management", path: "/admin/orders", icon: ShoppingBag },
  { name: "Return & Exchange", path: "/admin/returns", icon: Package },
];

function AdminOrders() {
  const navigate = useNavigate();
  const location = useLocation();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);

  const formatPrice = (value) =>
    Number(value || 0).toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const formatDate = (value) => {
    if (!value) return "-";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const handleUnauthorized = useCallback(() => {
    localStorage.removeItem("admin_access");
    localStorage.removeItem("admin_refresh");
    window.dispatchEvent(new Event("authChanged"));
    navigate("/admin/login", { replace: true });
  }, [navigate]);

  const fetchOrders = useCallback(
    async (page = 1, searchValue = "") => {
      try {
        setLoading(true);
        setError("");

        const response = await adminApi.get("orders/admin/all/", {
          params: {
            page,
            page_size: PAGE_SIZE,
            q: searchValue.trim(),
          },
        });

        const data = response.data;
        const orderList = Array.isArray(data)
          ? data
          : Array.isArray(data?.results)
            ? data.results
            : [];

        const count = Array.isArray(data) ? data.length : Number(data?.count || 0);

        setOrders(orderList);
        setTotalOrders(count);
        setTotalPages(Math.max(1, Math.ceil(count / PAGE_SIZE)));
        setCurrentPage(page);
      } catch (err) {
        console.error("ADMIN ORDERS FETCH ERROR:", err);

        if ([401, 403].includes(err.response?.status)) {
          handleUnauthorized();
          return;
        }

        setError(
          err.response?.data?.detail ||
            err.response?.data?.error ||
            "Unable to load orders. Please try again."
        );
      } finally {
        setLoading(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (!localStorage.getItem("admin_access")) {
      navigate("/admin/login", { replace: true });
      return;
    }

    const timer = setTimeout(() => {
      fetchOrders(1, search);
    }, search.trim() ? 400 : 0);

    return () => clearTimeout(timer);
  }, [fetchOrders, navigate, search]);

  const handleStatusChange = async (order, newStatus) => {
    if (!newStatus || newStatus === order.status) return;

    const statusLabel = STATUS_LABELS[newStatus] || newStatus;
    const confirmed = window.confirm(
      `Change order ${order.order_number} to "${statusLabel}"?`
    );

    if (!confirmed) return;

    try {
      setUpdatingOrderId(order.id);
      setError("");

      await adminApi.patch(
        `orders/admin/update-status/${order.id}/`,
        { status: newStatus }
      );

      await fetchOrders(currentPage, search);

      window.alert("Order status updated successfully.");
    } catch (err) {
      console.error("ORDER STATUS UPDATE ERROR:", err);

      if ([401, 403].includes(err.response?.status)) {
        handleUnauthorized();
        return;
      }

      setError(
        err.response?.data?.detail ||
          err.response?.data?.error ||
          "Unable to update order status."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleLogout = () => {
    if (!window.confirm("Are you sure you want to logout?")) return;

    localStorage.removeItem("admin_access");
    localStorage.removeItem("admin_refresh");
    window.dispatchEvent(new Event("authChanged"));
    navigate("/admin/login", { replace: true });
  };

  const handlePrevious = () => {
    if (currentPage > 1) {
      fetchOrders(currentPage - 1, search);
    }
  };

  const handleNext = () => {
    if (currentPage < totalPages) {
      fetchOrders(currentPage + 1, search);
    }
  };

  return (
    <div className="admin-dashboard admin-orders-layout">
      <button
        type="button"
        className="admin-mobile-menu"
        onClick={() => setSidebarOpen((prev) => !prev)}
        aria-label={sidebarOpen ? "Close navigation" : "Open navigation"}
      >
        {sidebarOpen ? <X /> : <Menu />}
      </button>

      <aside className={`admin-sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="admin-logo">
          <h2>STYLO</h2>
          <span>ADMIN PANEL</span>
        </div>

        <nav className="admin-navigation">
          {NAVIGATION_ITEMS.map((item) => {
            const Icon = item.icon;

            return (
              <Link
                key={item.path}
                to={item.path}
                className={`admin-nav-link ${
                  location.pathname === item.path ? "active" : ""
                }`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          className="admin-logout-button"
          onClick={handleLogout}
        >
          <LogOut size={19} />
          <span>Logout</span>
        </button>
      </aside>

      <main className="admin-main-content">
        {/* Back to Dashboard */}
        <Link to="/admin/dashboard" className="orders-back-link">
          <ChevronLeft size={18} />
          Back to Dashboard
        </Link>
        <header className="admin-topbar">
          <div>
            <h2>Order Management</h2>
            <p>View and manage customer orders</p>
          </div>

          <div className="admin-profile">
            <span className="admin-profile-icon">A</span>
            <span>Administrator</span>
          </div>
        </header>

        <section className="admin-orders-content">
          <div className="admin-orders-heading">
            <div>
              <h2>All Orders</h2>
              <p>Monitor purchases and update order status.</p>
            </div>

            <button
              type="button"
              className="admin-refresh-button"
              onClick={() => fetchOrders(currentPage, search)}
              disabled={loading}
            >
              {loading ? "Refreshing..." : "Refresh Orders"}
            </button>
          </div>

          <div className="admin-order-stats">
            <div className="admin-order-stat">
              <span>Total Orders</span>
              <strong>{totalOrders}</strong>
            </div>

            <div className="admin-order-stat">
              <span>Orders on This Page</span>
              <strong>{orders.length}</strong>
            </div>

            <div className="admin-order-stat">
              <span>Current Page</span>
              <strong>{currentPage} / {totalPages}</strong>
            </div>
          </div>

          <div className="admin-orders-panel">
            <div className="admin-orders-panel-heading">
              <div>
                <h3>Customer Orders</h3>
                <p>Search by order number, customer name, email or phone.</p>
              </div>
            </div>

            <form
              className="admin-orders-search"
              onSubmit={(event) => event.preventDefault()}
            >
              <Search size={18} />

              <input
                type="search"
                placeholder="Search orders..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Search customer orders"
              />

              {search && (
                <button type="button" onClick={() => setSearch("")}>
                  Clear
                </button>
              )}
            </form>

            {error && (
              <div className="admin-orders-error" role="alert">
                {error}
              </div>
            )}

            <div className="admin-orders-table-wrapper">
              {loading ? (
                <div className="admin-orders-message">Loading orders...</div>
              ) : orders.length === 0 ? (
                <div className="admin-orders-message">
                  {search.trim() ? "No matching orders found." : "No orders found."}
                </div>
              ) : (
                <table className="admin-orders-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>Payment</th>
                      <th>Status</th>
                      <th>Details</th>
                    </tr>
                  </thead>

                  <tbody>
                    {orders.map((order) => {
                      const paymentStatus = String(
                        order.payment_status || "pending"
                      ).toLowerCase();

                      const orderStatus = String(
                        order.status || "pending"
                      ).toLowerCase();

                      const isTerminal = ["cancelled", "delivered"].includes(
                        orderStatus
                      );

                      return (
                        <tr key={order.id}>
                          <td>
                            <strong className="admin-order-number">
                              {order.order_number || `#${order.id}`}
                            </strong>
                          </td>

                          <td>
                            <div className="admin-order-customer">
                              <strong>{order.full_name || "-"}</strong>
                              <span>{order.phone_number || "-"}</span>
                            </div>
                          </td>

                          <td>{formatDate(order.created_at)}</td>

                          <td className="admin-order-amount">
                            {formatPrice(order.total_amount)}
                          </td>

                          <td>
                            <span className={`admin-payment-badge ${paymentStatus}`}>
                              {PAYMENT_STATUS_LABELS[paymentStatus] ||
                                order.payment_status ||
                                "Pending"}
                            </span>
                          </td>

                          <td>
                            <select
                              className={`admin-order-status-select ${orderStatus}`}
                              value={orderStatus}
                              disabled={updatingOrderId === order.id || isTerminal}
                              onChange={(event) =>
                                handleStatusChange(order, event.target.value)
                              }
                              aria-label={`Update status for order ${order.order_number || order.id}`}
                            >
                              {ORDER_STATUSES.map((status) => (
                                <option key={status} value={status}>
                                  {STATUS_LABELS[status]}
                                </option>
                              ))}
                            </select>

                            {updatingOrderId === order.id && (
                              <small className="admin-updating-text">
                                Updating...
                              </small>
                            )}
                          </td>

                          <td>
                            <button
                              type="button"
                              className="admin-view-order-button"
                              onClick={() =>
                                navigate(`/admin/orders/${order.id}`, {
                                  state: { order },
                                })
                              }
                            >
                              <Eye size={15} />
                              View Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {!loading && totalOrders > 0 && (
              <div className="admin-orders-pagination">
                <button
                  type="button"
                  onClick={handlePrevious}
                  disabled={currentPage <= 1}
                >
                  <ChevronLeft size={17} />
                  Previous
                </button>

                <span>
                  Page {currentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  onClick={handleNext}
                  disabled={currentPage >= totalPages}
                >
                  Next
                  <ChevronRight size={17} />
                </button>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default AdminOrders;
