from django.urls import path

from .views import (
    CreateOrderView,
    VerifyRazorpayPaymentView,
    RazorpayPaymentFailureView,
    RetryRazorpayPaymentView,
    MyOrdersView,
    OrderDetailView,
    CancelOrderView,
    CreateReturnRequestView,
    OrderInvoiceView,
    OrderTrackingView,
    AdminOrderListView,
    AdminUpdateOrderStatusView,
    AdminReturnListView,
    AdminUpdateReturnView,
    AdminCreateRefundView,
    RazorpayRefundWebhookView,
    AdminStockAdjustmentView,
    AdminStockMovementListView,
    AdminCompleteManualRefundView,
    AdminReturnBankDetailsView,
)

app_name = "orders"

urlpatterns = [
    # Checkout
    path("checkout/", CreateOrderView.as_view(), name="checkout"),

    # Razorpay payments
    path("verify-payment/", VerifyRazorpayPaymentView.as_view(), name="verify-payment"),
    path("payment-failed/", RazorpayPaymentFailureView.as_view(), name="payment-failed"),
    path("retry-payment/<int:pk>/", RetryRazorpayPaymentView.as_view(), name="retry-payment"),
    path("razorpay/webhook/", RazorpayRefundWebhookView.as_view(), name="razorpay-webhook"),

    # Customer orders
    path("my-orders/", MyOrdersView.as_view(), name="my-orders"),
    path("detail/<int:pk>/", OrderDetailView.as_view(), name="order-detail"),
    path("detail/<int:pk>/invoice/", OrderInvoiceView.as_view(), name="order-invoice"),
    path("detail/<int:pk>/tracking/", OrderTrackingView.as_view(), name="order-tracking"),
    path("cancel/<int:pk>/", CancelOrderView.as_view(), name="cancel-order"),
    path("return/<int:pk>/", CreateReturnRequestView.as_view(), name="return-request"),

    # Admin order management
    path("admin/all/", AdminOrderListView.as_view(), name="admin-orders"),
    path(
        "admin/update-status/<int:pk>/",
        AdminUpdateOrderStatusView.as_view(),
        name="admin-update-order-status",
    ),
        # Admin inventory management
    path(
        "admin/inventory/adjust/",
        AdminStockAdjustmentView.as_view(),
        name="admin-stock-adjustment",
    ),
    path(
        "admin/inventory/movements/",
        AdminStockMovementListView.as_view(),
        name="admin-stock-movements",
    ),

    # Admin return management
    path("admin/returns/", AdminReturnListView.as_view(), name="admin-return-list"),
    path(
        "admin/returns/<int:pk>/",
        AdminUpdateReturnView.as_view(),
        name="admin-update-return",
    ),

    # Admin refund management
    path("admin/refund/<int:pk>/", AdminCreateRefundView.as_view(), name="admin-create-refund"),
    # Admin refund management
    path(
        "admin/refund/<int:pk>/",
        AdminCreateRefundView.as_view(),
        name="admin-create-refund",
    ),

    path(
        "admin/refund/<int:pk>/complete-manual/",
        AdminCompleteManualRefundView.as_view(),
        name="admin-complete-manual-refund",
    ),

    path(
        "admin/returns/<int:pk>/bank-details/",
        AdminReturnBankDetailsView.as_view(),
        name="admin-return-bank-details",
    ),
]