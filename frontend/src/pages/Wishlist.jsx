
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";
import "./Wishlist.css";

// ========================================
// HELPERS
// ========================================

const formatPrice = (price) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(price) || 0);

// ========================================
// ICONS
// ========================================

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 5 5" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 3h2l2.2 12.1a2 2 0 0 0 2 1.7h8.9a2 2 0 0 0 1.9-1.5L22 8H6" />
      <circle cx="10" cy="21" r="1" />
      <circle cx="18" cy="21" r="1" />
    </svg>
  );
}

function HeartIcon({ filled = false }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={filled ? "heart-filled" : ""}
    >
      <path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.3 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

// ========================================
// WISHLIST ITEM NORMALIZER
// ========================================

const normalizeWishlistItem = (item) => {
  const details =
    item.product_details ||
    (typeof item.product === "object" ? item.product : null) ||
    item;

  const variants = Array.isArray(details.variants)
    ? details.variants
    : [];

  const activeVariants = variants.filter(
    (variant) => variant.is_active !== false
  );

  const prices = activeVariants
    .map((variant) => Number(variant.current_price))
    .filter((price) => Number.isFinite(price) && price > 0);

  const regularPrices = activeVariants
    .map((variant) => Number(variant.regular_price))
    .filter((price) => Number.isFinite(price) && price > 0);

  const images = Array.isArray(details.images)
    ? details.images
    : [];

  const primaryImage =
    images.find((image) => image.is_primary) || images[0];

  const imageUrl =
    primaryImage?.image_url ||
    (typeof primaryImage?.image === "string"
      ? primaryImage.image
      : "") ||
    details.image ||
    item.image ||
    "";

  const price =
    prices.length > 0
      ? Math.min(...prices)
      : Number(details.price ?? item.price ?? 0) || 0;

  const oldPrice =
    regularPrices.length > 0
      ? Math.min(...regularPrices)
      : Number(
          details.old_price ??
          details.regular_price ??
          item.old_price ??
          0
        ) || 0;

  const stock = activeVariants.reduce(
    (sum, variant) => sum + Number(variant.stock || 0),
    0
  );

  return {
    wishlistItemId: item.id,
    productId:
      details.id ??
      (typeof item.product === "number" ? item.product : null) ??
      item.id,
    name:
      details.name ||
      item.product_name ||
      item.name ||
      "Untitled Product",
    category:
      details.category_name ||
      details.category?.name ||
      item.category_name ||
      "Collection",
    image: imageUrl,
    price,
    oldPrice,
    stock,
    variants: activeVariants,
    raw: item,
  };
};

// ========================================
// WISHLIST COMPONENT
// ========================================

export default function Wishlist() {
  const navigate = useNavigate();

  // NAVBAR & SEARCH STATES
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [profileMenu, setProfileMenu] = useState(false);

  // AUTH & PROFILE
  const [authChecked, setAuthChecked] = useState(false);
  const [profile, setProfile] = useState(null);

  // WISHLIST & CART
  const [wishlistItems, setWishlistItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removingId, setRemovingId] = useState(null);
  const [cart, setCart] = useState([]);
  const [addingCartId, setAddingCartId] = useState(null);

  // ========================================
  // CHECK AUTHENTICATION
  // ========================================

  useEffect(() => {
    let active = true;

    const checkUserAuth = async () => {
      const accessToken = localStorage.getItem("user_access");

      if (!accessToken) {
        if (active) {
          setProfile(null);
          setAuthChecked(true);
          setProfileMenu(false);
        }
        return;
      }

      setAuthChecked(false);

      try {
        const response = await api.get("auth/profile/");

        if (active) {
          setProfile(response.data);
        }
      } catch (err) {
        if (active) {
          setProfile(null);
          setProfileMenu(false);

          if (err.response?.status === 401) {
            localStorage.removeItem("user_access");
            localStorage.removeItem("user_refresh");
          }
        }
      } finally {
        if (active) {
          setAuthChecked(true);
        }
      }
    };

    checkUserAuth();

    window.addEventListener("authChanged", checkUserAuth);
    window.addEventListener("profileUpdated", checkUserAuth);

    return () => {
      active = false;
      window.removeEventListener("authChanged", checkUserAuth);
      window.removeEventListener("profileUpdated", checkUserAuth);
    };
  }, []);

  // ========================================
  // FETCH CART FROM BACKEND
  // ========================================

  const fetchCart = useCallback(async () => {
    if (!localStorage.getItem("user_access")) {
      setCart([]);
      return;
    }

    try {
      const response = await api.get("cart/");

      const cartItems = Array.isArray(response.data?.items)
        ? response.data.items
        : [];

      setCart(cartItems);
    } catch (err) {
      console.error(
        "FETCH CART ERROR:",
        err.response?.data || err.message
      );
    }
  }, []);

  useEffect(() => {
    if (!authChecked) return;

    if (profile) {
      fetchCart();
    } else {
      setCart([]);
    }
  }, [authChecked, profile, fetchCart]);

  const cartCount = cart.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  );

  // ========================================
  // FETCH WISHLIST FROM BACKEND
  // ========================================

  const fetchWishlist = useCallback(async () => {
    const token = localStorage.getItem("user_access");

    if (!token) {
      setWishlistItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await api.get("wishlist/");

      const data = response.data;

      const items = Array.isArray(data)
        ? data
        : data?.items || data?.results || [];

      setWishlistItems(items.map(normalizeWishlistItem));
    } catch (err) {
      console.error(
        "WISHLIST FETCH ERROR:",
        err.response?.data || err.message
      );

      if (err.response?.status === 401) {
        navigate("/login", {
          state: { from: { pathname: "/wishlist" } },
        });
      } else {
        setError(
          "Unable to load your wishlist right now. Please try again."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (!authChecked) return;

    if (!profile) {
      setLoading(false);
      setWishlistItems([]);
      return;
    }

    fetchWishlist();
  }, [authChecked, profile, fetchWishlist]);

  // ========================================
  // REMOVE FROM WISHLIST
  // ========================================

  const handleRemoveItem = async (wishlistItemId) => {
    setRemovingId(wishlistItemId);

    try {
      await api.delete(`wishlist/items/${wishlistItemId}/`);

      setWishlistItems((previous) =>
        previous.filter(
          (item) => item.wishlistItemId !== wishlistItemId
        )
      );
    } catch (err) {
      console.error(
        "REMOVE WISHLIST ERROR:",
        err.response?.data || err.message
      );

      const message =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        "Could not remove item from wishlist.";

      alert(message);
    } finally {
      setRemovingId(null);
    }
  };

  // ========================================
  // ADD TO CART / MOVE TO CART
  // ========================================

  const handleAddToCart = async (
    item,
    moveFromWishlist = false
  ) => {
    if (!profile) {
      navigate("/login", {
        state: { from: { pathname: "/cart" } },
      });
      return;
    }

    if (addingCartId !== null) return;

    // Find an active variant with available stock
    const selectedVariant = (item.variants || []).find(
      (variant) =>
        variant.is_active !== false &&
        Number(variant.stock || 0) > 0
    );

    if (!selectedVariant) {
      console.error("NO AVAILABLE VARIANT:", item);

      alert(
        "No available size or variant for this product. Please check the product details."
      );
      return;
    }

    if (!selectedVariant.id) {
      console.error("VARIANT ID MISSING:", item);

      alert(
        "Product variant information is missing. Please try again."
      );
      return;
    }

    setAddingCartId(item.wishlistItemId);

    // First add product to backend cart
    try {
      const response = await api.post("cart/items/", {
        variant: selectedVariant.id,
        quantity: 1,
      });

      console.log("CART ADD SUCCESS:", response.data);

      // Refresh cart from backend
      await fetchCart();

      // Notify other components such as navbar
      window.dispatchEvent(new Event("cartUpdated"));

    } catch (err) {
      console.error(
        "WISHLIST ADD TO CART ERROR:",
        err.response?.data || err.message
      );

      const errorData = err.response?.data;

      const message =
        errorData?.error ||
        errorData?.detail ||
        errorData?.message ||
        errorData?.variant?.[0] ||
        "Unable to add this product to cart.";

      alert(
        Array.isArray(message)
          ? message.join(", ")
          : message
      );

      setAddingCartId(null);
      return;
    }

    // Only remove wishlist item after cart addition succeeds
    if (moveFromWishlist) {
      try {
        await api.delete(
          `wishlist/items/${item.wishlistItemId}/`
        );

        setWishlistItems((previous) =>
          previous.filter(
            (wishlistItem) =>
              wishlistItem.wishlistItemId !== item.wishlistItemId
          )
        );

        alert(`${item.name} moved to your cart!`);

      } catch (err) {
        console.error(
          "REMOVE AFTER CART ADD ERROR:",
          err.response?.data || err.message
        );

        alert(
          `${item.name} was added to your cart, but could not be removed from your wishlist.`
        );
      }
    } else {
      alert(`${item.name} added to your cart!`);
    }

    setAddingCartId(null);
  };

  const handleMoveToCart = async (item) => {
    await handleAddToCart(item, true);
  };

  // ========================================
  // LOGOUT
  // ========================================

  const handleLogout = () => {
    localStorage.removeItem("user_access");
    localStorage.removeItem("user_refresh");

    setProfile(null);
    setAuthChecked(true);
    setProfileMenu(false);
    setCart([]);
    setWishlistItems([]);

    window.dispatchEvent(new Event("authChanged"));

    navigate("/", { replace: true });
  };

  // ========================================
  // SEARCH
  // ========================================

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setMobileMenu(false);

    const query = search.trim();

    navigate(
      query
        ? `/?search=${encodeURIComponent(query)}#trending`
        : "/#trending"
    );
  };

  // ========================================
  // FILTER & SORT WISHLIST
  // ========================================

  const visibleItems = useMemo(() => {
    let list = [...wishlistItems];

    if (search.trim()) {
      const query = search.toLowerCase().trim();

      list = list.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          item.category.toLowerCase().includes(query)
      );
    }

    if (sortBy === "low") {
      list.sort((a, b) => a.price - b.price);
    } else if (sortBy === "high") {
      list.sort((a, b) => b.price - a.price);
    } else if (sortBy === "az") {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }, [wishlistItems, search, sortBy]);

  // ========================================
  // TOTAL SAVED VALUE
  // ========================================

  const totalSavedValue = useMemo(
    () =>
      wishlistItems.reduce(
        (sum, item) => sum + Number(item.price || 0),
        0
      ),
    [wishlistItems]
  );

  // ========================================
  // UI
  // ========================================

  return (
    <main className="stylo-wishlist-page">
      {/* ANNOUNCEMENT BAR */}
      <div className="announcement-bar">
        <p>
          ✦ FREE SHIPPING ON ORDERS ABOVE ₹1,999 ✦
          <span> Discover your style with STYLO</span>
        </p>
      </div>

      {/* NAVBAR */}
      <header className="stylo-navbar">
        <div className="navbar-inner">
          <Link to="/" className="stylo-logo">
            <span className="logo-wordmark">
              STYLO<span className="logo-dot">.</span>
            </span>
            <small>THE ART OF DRESSING</small>
          </Link>

          <nav className={`desktop-nav ${mobileMenu ? "nav-open" : ""}`}>
            <Link to="/" onClick={() => setMobileMenu(false)}>
              Home
            </Link>
            <Link to="/#categories" onClick={() => setMobileMenu(false)}>
              Categories
            </Link>
            <Link to="/#trending" onClick={() => setMobileMenu(false)}>
              New Arrivals
            </Link>
            <Link to="/#smart-outfit" onClick={() => setMobileMenu(false)}>
              Smart Outfit
            </Link>
            <Link to="/#about" onClick={() => setMobileMenu(false)}>
              About
            </Link>
          </nav>

          <form className="navbar-search" onSubmit={handleSearchSubmit}>
            <SearchIcon />
            <input
              type="search"
              placeholder="Search saved or collection..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="submit">Search</button>
          </form>

          <div className="navbar-actions">
            <Link
              to="/wishlist"
              className="icon-button wishlist-active-icon"
              aria-label="Wishlist"
              title="Wishlist"
            >
              <HeartIcon
                filled={Boolean(profile && wishlistItems.length > 0)}
              />
              {profile && wishlistItems.length > 0 && (
                <span className="icon-count">
                  {wishlistItems.length}
                </span>
              )}
            </Link>

            <Link
              to={profile ? "/cart" : "/login"}
              state={
                profile
                  ? undefined
                  : { from: { pathname: "/cart" } }
              }
              className="icon-button"
              aria-label="Shopping cart"
              title="Shopping cart"
            >
              <CartIcon />
              {profile && cartCount > 0 && (
                <span className="icon-count">{cartCount}</span>
              )}
            </Link>

            {!authChecked ? (
              <span className="signin-button">
                <UserIcon />
                <span>Loading...</span>
              </span>
            ) : profile ? (
              <div className="profile-wrapper">
                <button
                  className="profile-button"
                  type="button"
                  onClick={() =>
                    setProfileMenu((previous) => !previous)
                  }
                  aria-expanded={profileMenu}
                >
                  <UserIcon />
                  <span>Account</span>
                </button>

                {profileMenu && (
                  <div className="profile-dropdown">
                    <p>
                      Hello,{" "}
                      {profile.first_name ||
                        profile.username ||
                        profile.email ||
                        "Customer"}
                    </p>

                    <Link
                      to="/profile"
                      onClick={() => setProfileMenu(false)}
                    >
                      My Profile
                    </Link>

                    <Link
                      to="/addresses"
                      onClick={() => setProfileMenu(false)}
                    >
                      My Addresses
                    </Link>

                    <Link
                      to="/my-orders"
                      onClick={() => setProfileMenu(false)}
                    >
                      My Orders
                    </Link>

                    <Link
                      to="/wishlist"
                      onClick={() => setProfileMenu(false)}
                    >
                      My Wishlist
                    </Link>

                    <Link
                      to="/cart"
                      onClick={() => setProfileMenu(false)}
                    >
                      My Cart
                    </Link>

                    <button type="button" onClick={handleLogout}>
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to="/login"
                state={{ from: { pathname: "/wishlist" } }}
                className="signin-button"
              >
                <UserIcon />
                <span>Sign In</span>
              </Link>
            )}

            <button
              type="button"
              className="mobile-menu-button"
              onClick={() =>
                setMobileMenu((previous) => !previous)
              }
              aria-label="Toggle navigation"
            >
              {mobileMenu ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>

        <form className="mobile-search" onSubmit={handleSearchSubmit}>
          <SearchIcon />
          <input
            type="search"
            placeholder="Search saved pieces..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="submit">Search</button>
        </form>
      </header>

      {/* BREADCRUMB & PAGE HEADER */}
      <section className="wishlist-header-banner">
        <div className="wishlist-container">
          <div className="breadcrumb-row">
            <Link to="/">Home</Link>
            <span>/</span>
            <strong>Wishlist</strong>
          </div>

          <div className="wishlist-title-row">
            <div>
              <span className="eyebrow">CURATED FOR YOU</span>

              <h1>
                My <em>Wishlist</em>
              </h1>

              <p>
                Keep track of your favorite silhouettes, festive picks,
                and everyday essentials.
              </p>
            </div>

            {profile && wishlistItems.length > 0 && (
              <div className="wishlist-summary-card">
                <div>
                  <small>SAVED PIECES</small>
                  <strong>{wishlistItems.length} Items</strong>
                </div>

                <div className="summary-divider" />

                <div>
                  <small>ESTIMATED VALUE</small>
                  <strong>{formatPrice(totalSavedValue)}</strong>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* MAIN WISHLIST CONTENT */}
      <section className="wishlist-main-section">
        <div className="wishlist-container">
          {!authChecked || loading ? (
            <div className="wishlist-state-box">
              <span className="state-glyph">✧</span>
              <h3>Loading your wishlist...</h3>
              <p>Fetching your saved STYLO pieces.</p>
            </div>
          ) : !profile ? (
            <div className="wishlist-state-box">
              <span className="state-glyph">♡</span>
              <h3>Sign in to view your Wishlist</h3>
              <p>
                Save your favorite styles across sessions and access
                them anytime.
              </p>

              <Link
                to="/login"
                state={{ from: { pathname: "/wishlist" } }}
                className="primary-button"
              >
                SIGN IN TO ACCOUNT <span>→</span>
              </Link>
            </div>
          ) : error ? (
            <div className="wishlist-state-box">
              <span className="state-glyph">✦</span>
              <h3>{error}</h3>

              <button
                type="button"
                className="primary-button"
                onClick={fetchWishlist}
              >
                TRY AGAIN
              </button>
            </div>
          ) : wishlistItems.length === 0 ? (
            <div className="wishlist-state-box">
              <span className="state-glyph">♡</span>
              <h3>Your wishlist is currently empty</h3>
              <p>
                Tap the heart icon on any piece you love while browsing
                STYLO to save it here.
              </p>

              <Link to="/#trending" className="primary-button">
                EXPLORE COLLECTION <span>→</span>
              </Link>
            </div>
          ) : (
            <>
              {/* TOOLBAR */}
              <div className="wishlist-toolbar">
                <p className="wishlist-count-text">
                  Showing <strong>{visibleItems.length}</strong> of{" "}
                  <strong>{wishlistItems.length}</strong> saved items
                </p>

                <div className="wishlist-toolbar-actions">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort wishlist items"
                  >
                    <option value="recent">Sort: Recently Added</option>
                    <option value="low">Price: Low to High</option>
                    <option value="high">Price: High to Low</option>
                    <option value="az">Name: A to Z</option>
                  </select>

                  <Link
                    to="/#trending"
                    className="secondary-link-btn"
                  >
                    + Continue Shopping
                  </Link>
                </div>
              </div>

              {/* GRID */}
              {visibleItems.length === 0 ? (
                <div className="wishlist-state-box">
                  <span className="state-glyph">✦</span>
                  <h3>No matching items found</h3>
                  <p>
                    Try clearing your search filter to see all saved
                    items.
                  </p>

                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setSearch("")}
                  >
                    CLEAR SEARCH
                  </button>
                </div>
              ) : (
                <div className="wishlist-grid">
                  {visibleItems.map((item) => {
                    const hasDiscount =
                      item.oldPrice > 0 &&
                      item.oldPrice > item.price;

                    const discountPct = hasDiscount
                      ? Math.round(
                          ((item.oldPrice - item.price) /
                            item.oldPrice) *
                            100
                        )
                      : 0;

                    const isOutOfStock =
                      Number(item.stock) <= 0;

                    const isAdding =
                      addingCartId === item.wishlistItemId;

                    return (
                      <article
                        className="wishlist-card"
                        key={item.wishlistItemId}
                      >
                        <div className="wishlist-card-image">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                            />
                          ) : (
                            <div className="wishlist-img-placeholder">
                              Image unavailable
                            </div>
                          )}

                          {hasDiscount && (
                            <span className="wishlist-badge">
                              {discountPct}% OFF
                            </span>
                          )}

                          <button
                            type="button"
                            className="remove-wishlist-btn"
                            onClick={() =>
                              handleRemoveItem(item.wishlistItemId)
                            }
                            disabled={
                              removingId === item.wishlistItemId ||
                              isAdding
                            }
                            aria-label={`Remove ${item.name} from wishlist`}
                            title="Remove from wishlist"
                          >
                            {removingId === item.wishlistItemId
                              ? "…"
                              : "×"}
                          </button>
                        </div>

                        <div className="wishlist-card-body">
                          <span className="wishlist-item-category">
                            {item.category}
                          </span>

                          <h3>{item.name}</h3>

                          <div className="wishlist-item-price">
                            <strong>
                              {formatPrice(item.price)}
                            </strong>

                            {hasDiscount && (
                              <del>
                                {formatPrice(item.oldPrice)}
                              </del>
                            )}
                          </div>

                          <p
                            className={`stock-status ${
                              isOutOfStock
                                ? "out-of-stock"
                                : "in-stock"
                            }`}
                          >
                            {isOutOfStock
                              ? "Currently Out of Stock"
                              : item.stock <= 5
                              ? `Only ${item.stock} left in stock`
                              : "In Stock"}
                          </p>

                          <div className="wishlist-card-actions">
                            <button
                              type="button"
                              className="move-cart-btn"
                              disabled={
                                isOutOfStock ||
                                isAdding ||
                                addingCartId !== null ||
                                removingId !== null
                              }
                              onClick={() =>
                                handleMoveToCart(item)
                              }
                            >
                              {isAdding
                                ? "ADDING..."
                                : isOutOfStock
                                ? "OUT OF STOCK"
                                : "MOVE TO CART"}

                              {!isOutOfStock && !isAdding && (
                                <span>→</span>
                              )}
                            </button>

                            <button
                              type="button"
                              className="keep-cart-btn"
                              disabled={
                                isOutOfStock ||
                                isAdding ||
                                addingCartId !== null ||
                                removingId !== null
                              }
                              onClick={() =>
                                handleAddToCart(item, false)
                              }
                            >
                              {isAdding
                                ? "ADDING..."
                                : "Add to Cart (Keep Saved)"}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="stylo-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Link to="/" className="stylo-logo footer-logo">
              <span className="logo-wordmark">
                STYLO<span className="logo-dot">.</span>
              </span>
              <small>THE ART OF DRESSING</small>
            </Link>

            <p>
              Thoughtfully curated women's fashion and lifestyle pieces
              crafted for everyday confidence and timeless elegance.
            </p>
          </div>

          <div className="footer-column">
            <h4>DISCOVER</h4>
            <Link to="/">Home</Link>
            <Link to="/#categories">Categories</Link>
            <Link to="/#trending">New Arrivals</Link>
            <Link to="/#smart-outfit">Smart Outfit</Link>
          </div>

          <div className="footer-column">
            <h4>YOUR ACCOUNT</h4>
            <Link to="/profile">My Profile</Link>
            <Link to="/wishlist">My Wishlist</Link>
            <Link to="/cart">My Cart</Link>
            <Link to="/my-orders">My Orders</Link>
          </div>

          <div className="footer-column">
            <h4>SUPPORT</h4>
            <Link to="/addresses">Saved Addresses</Link>
            <Link to="/#about">About STYLO</Link>
          </div>
        </div>

        <div className="footer-bottom">
          <p>
            © {new Date().getFullYear()} STYLO. All rights reserved.
          </p>
          <p>The Art of Dressing</p>
        </div>
      </footer>
    </main>
  );
}
