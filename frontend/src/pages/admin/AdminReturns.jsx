
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
    Search,
    RefreshCw,
    Eye,
    CheckCircle,
    XCircle,
    Clock,
    Package,
    RotateCcw,
    ArrowLeftRight,
    IndianRupee,
    ChevronLeft,
    ChevronRight,
    X,
    CalendarDays,
    User,
    ShoppingBag,
    FileText,
    AlertCircle,
} from "lucide-react";

import { adminApi } from "../../api";
import "./AdminReturns.css";


const RETURN_STATUSES = [
    "all",
    "requested",
    "approved",
    "rejected",
    "completed",
];

const getStatusLabel = (status) => {
    const labels = {
        requested: "Requested",
        approved: "Approved",
        rejected: "Rejected",
        completed: "Completed",
    };

    return labels[status] || status || "Unknown";
};

const formatDate = (date) => {
    if (!date) return "—";

    return new Date(date).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
};

const formatAmount = (amount) => {
    const value = Number(amount || 0);

    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(value);
};

const getCustomerName = (item) => {
    return (
        item.order?.full_name ||
        item.user?.full_name ||
        item.user?.username ||
        item.user?.email ||
        "Customer"
    );
};

const getOrderNumber = (item) => {
    return item.order?.order_number || `#${item.order || item.id}`;
};


function AdminReturns() {

    const navigate = useNavigate();

    const [returns, setReturns] = useState([]);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);

    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");

    const [statusFilter, setStatusFilter] = useState("all");

    const [page, setPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);

    const [expandedId, setExpandedId] = useState(null);

    const [selectedReturn, setSelectedReturn] = useState(null);
    const [modalStatus, setModalStatus] = useState("");
    const [adminNote, setAdminNote] = useState("");

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const pageSize = 50;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));


    // --------------------------------------------------
    // SEARCH DEBOUNCE
    // --------------------------------------------------

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search.trim());
            setPage(1);
        }, 400);

        return () => clearTimeout(timer);
    }, [search]);


    // --------------------------------------------------
    // AUTH ERROR HANDLING
    // --------------------------------------------------

    const handleAuthError = (err) => {

        const statusCode = err?.response?.status;

        if (statusCode === 401 || statusCode === 403) {

            localStorage.removeItem("admin_access");
            localStorage.removeItem("admin_refresh");

            navigate("/admin/login");

            return true;
        }

        return false;
    };


    // --------------------------------------------------
    // FETCH RETURNS
    // --------------------------------------------------

    const fetchReturns = async () => {

        try {

            setLoading(true);
            setError("");

            const params = {
                page,
            };

            if (statusFilter !== "all") {
                params.status = statusFilter;
            }

            if (debouncedSearch) {
                params.q = debouncedSearch;
            }

            const response = await adminApi.get(
                "orders/admin/returns/",
                { params }
            );

            const responseData = response.data;

            const results = Array.isArray(responseData)
                ? responseData
                : responseData.results || [];

            setReturns(results);

            setTotalCount(
                Array.isArray(responseData)
                    ? results.length
                    : responseData.count || 0
            );

        } catch (err) {

            if (handleAuthError(err)) return;

            setError(
                err.response?.data?.error ||
                "Unable to load return requests. Please try again."
            );

        } finally {

            setLoading(false);
        }
    };


    useEffect(() => {
        fetchReturns();
    }, [page, statusFilter, debouncedSearch]);


    // --------------------------------------------------
    // APPROVE / REJECT MODAL
    // --------------------------------------------------

    const openActionModal = (returnItem, action) => {

        setSelectedReturn(returnItem);
        setModalStatus(action);
        setAdminNote("");
        setError("");
        setSuccess("");
    };


    const closeActionModal = () => {

        if (actionLoading) return;

        setSelectedReturn(null);
        setModalStatus("");
        setAdminNote("");
    };


    // --------------------------------------------------
    // UPDATE RETURN STATUS
    // --------------------------------------------------

    const handleUpdateReturn = async () => {

        if (!selectedReturn) return;

        if (modalStatus === "rejected" && !adminNote.trim()) {
            setError("Please enter a reason before rejecting this request.");
            return;
        }

        try {

            setActionLoading(true);
            setError("");

            await adminApi.patch(
                `orders/admin/returns/${selectedReturn.id}/`,
                {
                    status: modalStatus,
                    admin_note: adminNote.trim(),
                }
            );

            setSuccess(
                `Return request ${modalStatus} successfully.`
            );

            closeActionModal();

            await fetchReturns();

        } catch (err) {

            if (handleAuthError(err)) return;

            setError(
                err.response?.data?.error ||
                "Unable to update return request."
            );

        } finally {

            setActionLoading(false);
        }
    };


    // --------------------------------------------------
    // STATS
    // --------------------------------------------------

    const requestedCount = returns.filter(
        (item) => item.status === "requested"
    ).length;

    const approvedCount = returns.filter(
        (item) => item.status === "approved"
    ).length;

    const rejectedCount = returns.filter(
        (item) => item.status === "rejected"
    ).length;


    // --------------------------------------------------
    // RENDER
    // --------------------------------------------------

    return (

    <div className="admin-returns-page">

        <Link to="/admin/dashboard" className="admin-returns-back-link">
            <ChevronLeft size={18} />
            Back to Dashboard
        </Link>

        {/* HEADER */}

            <div className="admin-returns-header">

                <div>
                    <span className="admin-returns-eyebrow">
                        STYLO ADMINISTRATION
                    </span>

                    <h1>Returns & Exchanges</h1>

                    <p>
                        Manage customer return and exchange requests.
                    </p>
                </div>

                <button
                    className="admin-returns-refresh"
                    onClick={fetchReturns}
                    disabled={loading}
                >
                    <RefreshCw
                        size={17}
                        className={loading ? "admin-spin" : ""}
                    />
                    Refresh
                </button>

            </div>


            {/* SUCCESS / ERROR */}

            {success && (
                <div className="admin-returns-alert success">
                    <CheckCircle size={18} />
                    {success}
                    <button onClick={() => setSuccess("")}>
                        <X size={16} />
                    </button>
                </div>
            )}

            {error && (
                <div className="admin-returns-alert error">
                    <AlertCircle size={18} />
                    {error}
                    <button onClick={() => setError("")}>
                        <X size={16} />
                    </button>
                </div>
            )}


            {/* SUMMARY CARDS */}

            <div className="admin-returns-stats">

                <div className="admin-return-stat-card">

                    <div className="admin-return-stat-icon total">
                        <RotateCcw size={21} />
                    </div>

                    <div>
                        <span>Total Requests</span>
                        <h3>{totalCount}</h3>
                    </div>

                </div>


                <div className="admin-return-stat-card">

                    <div className="admin-return-stat-icon requested">
                        <Clock size={21} />
                    </div>

                    <div>
                        <span>Requested on This Page</span>
                        <h3>{requestedCount}</h3>
                    </div>

                </div>


                <div className="admin-return-stat-card">

                    <div className="admin-return-stat-icon approved">
                        <CheckCircle size={21} />
                    </div>

                    <div>
                        <span>Approved on This Page</span>
                        <h3>{approvedCount}</h3>
                    </div>

                </div>


                <div className="admin-return-stat-card">

                    <div className="admin-return-stat-icon rejected">
                        <XCircle size={21} />
                    </div>

                    <div>
                        <span>Rejected on This Page</span>
                        <h3>{rejectedCount}</h3>
                    </div>

                </div>

            </div>


            {/* FILTERS */}

            <div className="admin-returns-toolbar">

                <div className="admin-returns-search">

                    <Search size={19} />

                    <input
                        type="text"
                        placeholder="Search order, customer, email, phone..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />

                    {search && (
                        <button
                            onClick={() => setSearch("")}
                            aria-label="Clear search"
                        >
                            <X size={16} />
                        </button>
                    )}

                </div>


                <div className="admin-returns-filter">

                    <label htmlFor="return-status-filter">
                        Status
                    </label>

                    <select
                        id="return-status-filter"
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setPage(1);
                        }}
                    >
                        {RETURN_STATUSES.map((status) => (
                            <option key={status} value={status}>
                                {status === "all"
                                    ? "All Requests"
                                    : getStatusLabel(status)}
                            </option>
                        ))}
                    </select>

                </div>

            </div>


            {/* TABLE */}

            <div className="admin-returns-table-card">

                <div className="admin-returns-table-heading">

                    <div>
                        <h2>Return Requests</h2>
                        <p>
                            Review and manage customer requests
                        </p>
                    </div>

                    <span className="admin-returns-count">
                        {totalCount} Requests
                    </span>

                </div>


                {loading ? (

                    <div className="admin-returns-loading">
                        <RefreshCw size={28} className="admin-spin" />
                        <p>Loading return requests...</p>
                    </div>

                ) : returns.length === 0 ? (

                    <div className="admin-returns-empty">
                        <Package size={42} />
                        <h3>No return requests found</h3>
                        <p>
                            Return requests will appear here when customers submit them.
                        </p>
                    </div>

                ) : (

                    <div className="admin-returns-table-wrapper">

                        <table className="admin-returns-table">

                            <thead>
                                <tr>
                                    <th>Request</th>
                                    <th>Customer</th>
                                    <th>Order</th>
                                    <th>Request Type</th>
                                    <th>Requested Date</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>

                                {returns.map((item) => (

                                    <React.Fragment key={item.id}>

                                        <tr>

                                            <td>
                                                <div className="admin-return-id">
                                                    <span>#{item.id}</span>
                                                    <small>
                                                        {item.reason?.replaceAll("_", " ") || "—"}
                                                    </small>
                                                </div>
                                            </td>


                                            <td>
                                                <div className="admin-return-customer">
                                                    <div className="admin-return-avatar">
                                                        <User size={17} />
                                                    </div>

                                                    <div>
                                                        <strong>
                                                            {getCustomerName(item)}
                                                        </strong>

                                                        <small>
                                                            {item.user?.email || "—"}
                                                        </small>
                                                    </div>
                                                </div>
                                            </td>


                                            <td>
                                                <span className="admin-return-order-number">
                                                    {getOrderNumber(item)}
                                                </span>
                                            </td>


                                            <td>
                                                <span className={`admin-return-type ${item.request_type}`}>
                                                    {item.request_type === "exchange" ? (
                                                        <ArrowLeftRight size={14} />
                                                    ) : (
                                                        <RotateCcw size={14} />
                                                    )}

                                                    {item.request_type || "—"}
                                                </span>
                                            </td>


                                            <td>
                                                <span className="admin-return-date">
                                                    {formatDate(item.requested_at)}
                                                </span>
                                            </td>


                                            <td>
                                                <span className={`admin-return-status ${item.status}`}>
                                                    {getStatusLabel(item.status)}
                                                </span>
                                            </td>


                                            <td>
                                                <div className="admin-return-actions">
                                                     <button
    className="admin-return-view-btn"
    onClick={() =>
        navigate(`/admin/returns/${item.id}`, {
            state: { returnItem: item },
        })
    }
    title="View details"
>
    <Eye size={16} />
</button>

                                                    {item.status === "requested" && (
                                                        <>
                                                            <button
                                                                className="admin-return-approve-btn"
                                                                onClick={() => openActionModal(item, "approved")}
                                                                title="Approve"
                                                            >
                                                                <CheckCircle size={16} />
                                                            </button>

                                                            <button
                                                                className="admin-return-reject-btn"
                                                                onClick={() => openActionModal(item, "rejected")}
                                                                title="Reject"
                                                            >
                                                                <XCircle size={16} />
                                                            </button>
                                                        </>
                                                    )}

                                                </div>
                                            </td>

                                        </tr>


                                        {/* EXPANDED DETAILS */}

                                        {expandedId === item.id && (

                                            <tr className="admin-return-expanded-row">

                                                <td colSpan="7">

                                                    <div className="admin-return-expanded">

                                                        <div className="admin-return-detail-section">

                                                            <h3>
                                                                <ShoppingBag size={17} />
                                                                Original Order Item
                                                            </h3>

                                                            {item.order_item_details ? (
                                                                <div className="admin-return-detail-grid">

                                                                    <div>
                                                                        <span>Product</span>
                                                                        <strong>
                                                                            {item.order_item_details.product_name || "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>Size</span>
                                                                        <strong>
                                                                            {item.order_item_details.size || "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>Color</span>
                                                                        <strong>
                                                                            {item.order_item_details.color || "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>Quantity</span>
                                                                        <strong>
                                                                            {item.order_item_details.quantity ?? "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>Item Price</span>
                                                                        <strong>
                                                                            {formatAmount(item.order_item_details.total_price)}
                                                                        </strong>
                                                                    </div>

                                                                </div>
                                                            ) : (
                                                                <p className="admin-return-muted">
                                                                    Order item details are unavailable.
                                                                </p>
                                                            )}

                                                        </div>


                                                        {/* EXCHANGE DETAILS */}

                                                        {item.request_type === "exchange" && (

                                                            <div className="admin-return-detail-section">

                                                                <h3>
                                                                    <ArrowLeftRight size={17} />
                                                                    Exchange Details
                                                                </h3>

                                                                <div className="admin-return-detail-grid">

                                                                    <div>
                                                                        <span>Exchange Type</span>
                                                                        <strong>
                                                                            {item.exchange_type?.replaceAll("_", " ") || "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>New Product</span>
                                                                        <strong>
                                                                            {item.exchange_variant_details?.product_name || "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>New Size</span>
                                                                        <strong>
                                                                            {item.exchange_variant_details?.size_name || "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>New Color</span>
                                                                        <strong>
                                                                            {item.exchange_variant_details?.color_name || "—"}
                                                                        </strong>
                                                                    </div>

                                                                    <div>
                                                                        <span>SKU</span>
                                                                        <strong>
                                                                            {item.exchange_variant_details?.sku || "—"}
                                                                        </strong>
                                                                    </div>

                                                                </div>

                                                            </div>

                                                        )}


                                                        {/* REQUEST DETAILS */}

                                                        <div className="admin-return-detail-section">

                                                            <h3>
                                                                <FileText size={17} />
                                                                Request Details
                                                            </h3>

                                                            <div className="admin-return-detail-grid">

                                                                <div>
                                                                    <span>Reason</span>
                                                                    <strong>
                                                                        {item.reason?.replaceAll("_", " ") || "—"}
                                                                    </strong>
                                                                </div>

                                                                <div>
                                                                    <span>Requested At</span>
                                                                    <strong>
                                                                        {formatDate(item.requested_at)}
                                                                    </strong>
                                                                </div>

                                                                <div className="admin-return-description">
                                                                    <span>Customer Description</span>
                                                                    <strong>
                                                                        {item.description || "No additional description"}
                                                                    </strong>
                                                                </div>

                                                            </div>

                                                        </div>


                                                        {/* REFUND DETAILS */}

                                                        {item.request_type === "refund" && (

                                                            <div className="admin-return-detail-section">

                                                                <h3>
                                                                    <IndianRupee size={17} />
                                                                    Refund Information
                                                                </h3>

                                                                {item.refunds?.length > 0 ? (

                                                                    <div className="admin-return-refund-list">

                                                                        {item.refunds.map((refund) => (

                                                                            <div
                                                                                className="admin-return-refund-item"
                                                                                key={refund.id}
                                                                            >

                                                                                <div>
                                                                                    <span>Refund Amount</span>
                                                                                    <strong>
                                                                                        {formatAmount(refund.amount)}
                                                                                    </strong>
                                                                                </div>

                                                                                <div>
                                                                                    <span>Method</span>
                                                                                    <strong>
                                                                                        {refund.refund_method || "—"}
                                                                                    </strong>
                                                                                </div>

                                                                                <div>
                                                                                    <span>Refund Status</span>
                                                                                    <strong className={`admin-refund-status ${refund.status}`}>
                                                                                        {refund.status || "—"}
                                                                                    </strong>
                                                                                </div>

                                                                                <div>
                                                                                    <span>Transaction Reference</span>
                                                                                    <strong>
                                                                                        {refund.manual_reference || "Not recorded"}
                                                                                    </strong>
                                                                                </div>

                                                                            </div>

                                                                        ))}

                                                                    </div>

                                                                ) : (
                                                                    <p className="admin-return-muted">
                                                                        No refund record has been created yet.
                                                                    </p>
                                                                )}

                                                            </div>

                                                        )}


                                                        {/* ADMIN REVIEW */}

                                                        <div className="admin-return-detail-section">

                                                            <h3>
                                                                <CalendarDays size={17} />
                                                                Admin Review
                                                            </h3>

                                                            <div className="admin-return-detail-grid">

                                                                <div>
                                                                    <span>Reviewed By</span>
                                                                    <strong>
                                                                        {item.reviewed_by?.username || item.reviewed_by?.email || "Not reviewed"}
                                                                    </strong>
                                                                </div>

                                                                <div>
                                                                    <span>Reviewed At</span>
                                                                    <strong>
                                                                        {formatDate(item.reviewed_at)}
                                                                    </strong>
                                                                </div>

                                                                <div className="admin-return-description">
                                                                    <span>Admin Note</span>
                                                                    <strong>
                                                                        {item.admin_note || "No admin note"}
                                                                    </strong>
                                                                </div>

                                                            </div>

                                                        </div>

                                                    </div>

                                                </td>

                                            </tr>

                                        )}

                                    </React.Fragment>

                                ))}

                            </tbody>

                        </table>

                    </div>

                )}


                {/* PAGINATION */}

                {!loading && totalCount > 0 && (

                    <div className="admin-returns-pagination">

                        <span>
                            Page {page} of {totalPages}
                            <small>
                                {" "}({totalCount} total requests)
                            </small>
                        </span>

                        <div>

                            <button
                                disabled={page <= 1}
                                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                            >
                                <ChevronLeft size={17} />
                                Previous
                            </button>

                            <button
                                disabled={page >= totalPages}
                                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                            >
                                Next
                                <ChevronRight size={17} />
                            </button>

                        </div>

                    </div>

                )}

            </div>


            {/* APPROVE / REJECT MODAL */}

            {selectedReturn && (

                <div
                    className="admin-return-modal-overlay"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) {
                            closeActionModal();
                        }
                    }}
                >

                    <div className="admin-return-modal">

                        <div className="admin-return-modal-header">

                            <div>
                                <span>RETURN REQUEST #{selectedReturn.id}</span>

                                <h2>
                                    {modalStatus === "approved"
                                        ? "Approve Request"
                                        : "Reject Request"}
                                </h2>
                            </div>

                            <button
                                onClick={closeActionModal}
                                disabled={actionLoading}
                            >
                                <X size={20} />
                            </button>

                        </div>


                        <div className="admin-return-modal-body">

                            <p>
                                You are about to{" "}
                                <strong>{modalStatus}</strong>{" "}
                                the return request for order{" "}
                                <strong>{getOrderNumber(selectedReturn)}</strong>.
                            </p>

                            <label htmlFor="admin-return-note">
                                Admin Note
                                {modalStatus === "rejected" && (
                                    <span className="required">*</span>
                                )}
                            </label>

                            <textarea
                                id="admin-return-note"
                                rows="4"
                                value={adminNote}
                                onChange={(e) => setAdminNote(e.target.value)}
                                placeholder={
                                    modalStatus === "approved"
                                        ? "Add an optional note..."
                                        : "Explain why this request is rejected..."
                                }
                            />

                            {modalStatus === "rejected" && (
                                <small>
                                    A rejection reason is required.
                                </small>
                            )}

                        </div>


                        <div className="admin-return-modal-footer">

                            <button
                                className="admin-return-cancel-btn"
                                onClick={closeActionModal}
                                disabled={actionLoading}
                            >
                                Cancel
                            </button>

                            <button
                                className={
                                    modalStatus === "approved"
                                        ? "admin-return-confirm-approve"
                                        : "admin-return-confirm-reject"
                                }
                                onClick={handleUpdateReturn}
                                disabled={actionLoading}
                            >
                                {actionLoading ? (
                                    <>
                                        <RefreshCw size={16} className="admin-spin" />
                                        Processing...
                                    </>
                                ) : (
                                    <>
                                        {modalStatus === "approved"
                                            ? <CheckCircle size={16} />
                                            : <XCircle size={16} />
                                        }

                                        {modalStatus === "approved"
                                            ? "Confirm Approval"
                                            : "Confirm Rejection"
                                        }
                                    </>
                                )}
                            </button>

                        </div>

                    </div>

                </div>

            )}

        </div>
    );
}

export default AdminReturns;
