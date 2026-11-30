
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Package,
  RefreshCw,
  Search,
  TrendingDown,
  Warehouse,
  XCircle,
} from "lucide-react";

import { adminApi } from "../../api";
import "./InventoryManagement.css";

const LOW_STOCK_LIMIT = 5;

const getStockStatus = (stock) => {
  if (stock === 0) {
    return {
      label: "Out of Stock",
      className: "out-of-stock",
    };
  }

  if (stock <= LOW_STOCK_LIMIT) {
    return {
      label: "Low Stock",
      className: "low-stock",
    };
  }

  return {
    label: "In Stock",
    className: "in-stock",
  };
};

const getErrorMessage = (error) => {
  return (
    error.response?.data?.detail ||
    error.response?.data?.message ||
    "Unable to load inventory. Please try again."
  );
};

function InventoryManagement() {
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [nextPage, setNextPage] = useState(null);
  const [previousPage, setPreviousPage] = useState(null);

  const fetchInventory = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      
const response = await adminApi.get(
  "product-variants/",
  {
    params: {
      page,
      search: search.trim() || undefined,
      ordering: "-created_at",
    },
  }
);


      const data = response.data;

      // Supports both paginated and non-paginated responses.
      const results = Array.isArray(data)
        ? data
        : data.results || [];

      setVariants(results);
      setTotalCount(
        Array.isArray(data) ? results.length : data.count || 0
      );
      setNextPage(
        Array.isArray(data) ? null : data.next
      );
      setPreviousPage(
        Array.isArray(data) ? null : data.previous
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setVariants([]);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchInventory();
    }, 350);

    return () => clearTimeout(timer);
  }, [fetchInventory]);

  const stockSummary = useMemo(() => {
    return variants.reduce(
      (summary, variant) => {
        const stock = Number(variant.stock) || 0;

        summary.totalVariants += 1;
        summary.totalStock += stock;

        if (stock === 0) {
          summary.outOfStock += 1;
        } else if (stock <= LOW_STOCK_LIMIT) {
          summary.lowStock += 1;
        } else {
          summary.inStock += 1;
        }

        return summary;
      },
      {
        totalVariants: 0,
        totalStock: 0,
        inStock: 0,
        lowStock: 0,
        outOfStock: 0,
      }
    );
  }, [variants]);

  const filteredVariants = useMemo(() => {
    if (statusFilter === "all") {
      return variants;
    }

    return variants.filter((variant) => {
      const stock = Number(variant.stock) || 0;

      if (statusFilter === "in-stock") {
        return stock > LOW_STOCK_LIMIT;
      }

      if (statusFilter === "low-stock") {
        return stock > 0 && stock <= LOW_STOCK_LIMIT;
      }

      if (statusFilter === "out-of-stock") {
        return stock === 0;
      }

      return true;
    });
  }, [variants, statusFilter]);

  const handleSearchChange = (event) => {
    setSearch(event.target.value);
    setPage(1);
  };

  const handleRefresh = () => {
    fetchInventory();
  };

  const handlePreviousPage = () => {
    if (previousPage) {
      setPage((current) => Math.max(1, current - 1));
    }
  };

  const handleNextPage = () => {
    if (nextPage) {
      setPage((current) => current + 1);
    }
  };

  return (
    <div className="inventory-page">
      <Link to="/admin/dashboard" className="inventory-back-link">
      ← Back to Dashboard
    </Link>

      {/* PAGE HEADER */}
      <div className="inventory-header">
        <div>
          <div className="inventory-heading">
            <Warehouse size={27} />
            <h1>Inventory Management</h1>
          </div>

          <p>
            Monitor product stock levels and inventory availability.
          </p>
        </div>

        <button
          type="button"
          className="inventory-refresh-btn"
          onClick={handleRefresh}
          disabled={loading}
        >
          <RefreshCw
            size={17}
            className={loading ? "inventory-spinning" : ""}
          />
          Refresh
        </button>
      </div>

      {/* SUMMARY CARDS */}
      <div className="inventory-summary-grid">

        <div className="inventory-summary-card">
          <div className="inventory-card-icon total">
            <Package size={23} />
          </div>

          <div>
            <span>Total Variants</span>
            <h2>{stockSummary.totalVariants}</h2>
          </div>
        </div>

        <div className="inventory-summary-card">
          <div className="inventory-card-icon available">
            <Boxes size={23} />
          </div>

          <div>
            <span>Total Units</span>
            <h2>{stockSummary.totalStock}</h2>
          </div>
        </div>

        <div className="inventory-summary-card">
          <div className="inventory-card-icon success">
            <CheckCircle2 size={23} />
          </div>

          <div>
            <span>In Stock</span>
            <h2>{stockSummary.inStock}</h2>
          </div>
        </div>

        <div className="inventory-summary-card">
          <div className="inventory-card-icon warning">
            <AlertTriangle size={23} />
          </div>

          <div>
            <span>Low Stock</span>
            <h2>{stockSummary.lowStock}</h2>
          </div>
        </div>

        <div className="inventory-summary-card">
          <div className="inventory-card-icon danger">
            <XCircle size={23} />
          </div>

          <div>
            <span>Out of Stock</span>
            <h2>{stockSummary.outOfStock}</h2>
          </div>
        </div>

      </div>

      {/* INVENTORY TABLE SECTION */}
      <div className="inventory-content-card">

        <div className="inventory-section-header">
          <div>
            <h2>Stock Overview</h2>
            <p>
              View stock availability for each product variant.
            </p>
          </div>

          <span className="inventory-total-count">
            {totalCount} Variants
          </span>
        </div>

        {/* SEARCH AND FILTERS */}
        <div className="inventory-toolbar">

          <div className="inventory-search">
            <Search size={19} />

            <input
              type="text"
              placeholder="Search product, SKU, color or size..."
              value={search}
              onChange={handleSearchChange}
            />
          </div>

          <select
            className="inventory-status-filter"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value)
            }
          >
            <option value="all">All Stock</option>
            <option value="in-stock">In Stock</option>
            <option value="low-stock">Low Stock</option>
            <option value="out-of-stock">Out of Stock</option>
          </select>

        </div>

        {/* ERROR */}
        {error && (
          <div className="inventory-error">
            <AlertTriangle size={18} />
            <span>{error}</span>

            <button
              type="button"
              onClick={handleRefresh}
            >
              Retry
            </button>
          </div>
        )}

        {/* TABLE */}
        <div className="inventory-table-wrapper">
          <table className="inventory-table">

            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Color</th>
                <th>Size</th>
                <th>Available Stock</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>

              {loading ? (
                <tr>
                  <td colSpan="6" className="inventory-empty">
                    Loading inventory...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="6" className="inventory-empty">
                    Inventory could not be loaded.
                  </td>
                </tr>
              ) : filteredVariants.length === 0 ? (
                <tr>
                  <td colSpan="6" className="inventory-empty">
                    No inventory records found.
                  </td>
                </tr>
              ) : (
                filteredVariants.map((variant) => {
                  const stock = Number(variant.stock) || 0;
                  const status = getStockStatus(stock);

                  return (
                    <tr key={variant.id}>

                      <td>
                        <div className="inventory-product-cell">
                          <div className="inventory-product-icon">
                            <Package size={19} />
                          </div>

                          <div>
                            <strong>
                              Product #{variant.product}
                            </strong>

                            <small>
                              Variant ID: {variant.id}
                            </small>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="inventory-sku">
                          {variant.sku || "N/A"}
                        </span>
                      </td>

                      <td>
                        <div className="inventory-color-cell">
                          {variant.color_hex && (
                            <span
                              className="inventory-color-dot"
                              style={{
                                backgroundColor: variant.color_hex,
                              }}
                            />
                          )}

                          {variant.color_name || "N/A"}
                        </div>
                      </td>

                      <td>
                        {variant.size_name || "N/A"}
                      </td>

                      <td>
                        <strong className="inventory-stock-number">
                          {stock}
                        </strong>
                        <span className="inventory-unit-label">
                          {" "}units
                        </span>
                      </td>

                      <td>
                        <span
                          className={`inventory-status-badge ${status.className}`}
                        >
                          {status.label}
                        </span>
                      </td>

                    </tr>
                  );
                })
              )}

            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        <div className="inventory-pagination">

          <span>
            Showing {filteredVariants.length} records on this page
          </span>

          <div className="inventory-pagination-actions">

            <button
              type="button"
              onClick={handlePreviousPage}
              disabled={!previousPage || loading}
            >
              Previous
            </button>

            <span>Page {page}</span>

            <button
              type="button"
              onClick={handleNextPage}
              disabled={!nextPage || loading}
            >
              Next
            </button>

          </div>
        </div>

      </div>

      {/* STOCK MANAGEMENT NOTICE */}
      <div className="inventory-notice">
        <TrendingDown size={20} />

        <div>
          <strong>Stock Adjustment</strong>
          <p>
            Manual stock addition and reduction will be enabled
            after connecting the secure stock adjustment API.
            This ensures every stock change is recorded in
            inventory movement history.
          </p>
        </div>
      </div>

    </div>
  );
}

export default InventoryManagement;
