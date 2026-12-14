
import uuid
import json
import hmac
import hashlib
import logging
from decimal import Decimal, ROUND_HALF_UP, InvalidOperation
from io import BytesIO
from xml.sax.saxutils import escape
from django.db.models import Q
from django.utils import timezone
import razorpay

from django.conf import settings
from django.db import transaction, IntegrityError
from django.db.models import Q, Sum
from django.http import HttpResponse
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated, BasePermission
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

from cart.models import Cart, CartItem
from products.models import ProductVariant

from .models import (
    Order,
    OrderItem,
    PaymentAttempt,
    ReturnRequest,
    OrderStatusHistory,
    Refund,
    StockMovement,
)

from .serializers import (
    OrderSerializer,
    ReturnRequestSerializer,
    OrderStatusHistorySerializer,
    RefundSerializer,
)


# ==========================================================
# LOGGING
# ==========================================================

logger = logging.getLogger(__name__)


# ==========================================================
# 1. ADMIN PERMISSION
# ==========================================================

class IsActiveAdmin(BasePermission):

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and request.user.is_active
            and request.user.is_staff
        )


# ==========================================================
# 2. PAGINATION
# ==========================================================


class OrderPagination(PageNumberPagination):

    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 50



# ==========================================================
# 3. ORDER HISTORY
# ==========================================================

def create_order_history(order, description, changed_by=None):

    return OrderStatusHistory.objects.create(
        order=order,
        status=order.status,
        description=description,
        changed_by=changed_by,
    )


# ==========================================================
# 4. RAZORPAY CLIENT
# ==========================================================


def get_razorpay_client():

    key_id = (
        getattr(settings, "RAZORPAY_KEY_ID", "") or ""
    ).strip()

    key_secret = (
        getattr(settings, "RAZORPAY_KEY_SECRET", "") or ""
    ).strip()

    if not key_id or not key_secret:
        raise ValueError(
            "Razorpay API keys are not configured."
        )

    if not key_id.startswith("rzp_test_"):
        raise ValueError(
            "Expected a Razorpay Test Mode Key ID."
        )

    return razorpay.Client(
        auth=(key_id, key_secret)
    )

# ==========================================================
# 5. COMMON HELPERS
# ==========================================================

def calculate_shipping(subtotal):

    if subtotal >= Decimal("2000.00"):
        return Decimal("0.00")

    return Decimal("99.00")


def to_paise(amount):

    return int(
        (
            Decimal(str(amount)) * Decimal("100")
        ).quantize(
            Decimal("1"),
            rounding=ROUND_HALF_UP,
        )
    )


def validate_order_variant(variant, quantity):

    product = variant.product
    category = product.category

    if (
        product.is_deleted
        or not product.is_active
        or not product.is_published
        or product.publication_status != "published"
    ):
        raise ValidationError(
            f"{product.name} is currently unavailable."
        )

    if category.is_deleted or not category.is_active:
        raise ValidationError(
            f"Category for {product.name} is unavailable."
        )

    if not variant.is_active:
        raise ValidationError(
            f"Selected variant of {product.name} is unavailable."
        )

    if (
        not variant.color.is_active
        or variant.color.is_deleted
    ):
        raise ValidationError(
            f"Selected color of {product.name} is unavailable."
        )

    if (
        not variant.size.is_active
        or variant.size.is_deleted
    ):
        raise ValidationError(
            f"Selected size of {product.name} is unavailable."
        )

    if quantity < 1:
        raise ValidationError(
            "Quantity must be at least 1."
        )

    if variant.stock < quantity:
        raise ValidationError(
            f"Only {variant.stock} items are available."
        )

    price = variant.current_price

    if price is None or price <= Decimal("0.00"):
        raise ValidationError(
            f"Invalid price for {product.name}."
        )

    return price


def update_order_refund_status(order_id):

    """
    Recalculate the order payment status using successfully
    processed refunds.

    Pending refunds are not treated as completed refunds.
    """

    with transaction.atomic():

        order = (
            Order.objects
            .select_for_update()
            .get(pk=order_id)
        )

        processed_total = (
            Refund.objects
            .filter(
                order=order,
                status="processed",
            )
            .aggregate(total=Sum("amount"))["total"]
            or Decimal("0.00")
        )

        if processed_total <= Decimal("0.00"):

            return order

        if processed_total >= order.total_amount:

            order.payment_status = "refunded"

        else:

            order.payment_status = "partially_refunded"

        order.save(
            update_fields=[
                "payment_status",
                "updated_at",
            ]
        )

        return order
def adjust_stock(
    variant,
    quantity,
    movement_type,
    reference_key,
    reason="",
    order=None,
    order_item=None,
    created_by=None,
):
    """
    Safely update stock and create a stock movement record.

    Prevents duplicate operations using reference_key.
    """

    if StockMovement.objects.filter(
        reference_key=reference_key
    ).exists():
        return False

    if quantity == 0:
        raise ValidationError("Stock quantity cannot be zero.")

    with transaction.atomic():

        variant = (
            ProductVariant.objects
            .select_for_update()
            .get(pk=variant.pk)
        )

        # Check again after acquiring the lock.
        if StockMovement.objects.filter(
            reference_key=reference_key
        ).exists():
            return False

        stock_before = variant.stock
        stock_after = stock_before + quantity

        if stock_after < 0:
            raise ValidationError(
                f"Insufficient stock for {variant.sku}."
            )

        variant.stock = stock_after

        variant.save(
            update_fields=["stock", "updated_at"]
        )

        StockMovement.objects.create(
            variant=variant,
            order=order,
            order_item=order_item,
            movement_type=movement_type,
            quantity=abs(quantity),
            stock_before=stock_before,
            stock_after=stock_after,
            reference_key=reference_key,
            reason=reason,
            created_by=created_by,
        )

        return True

# ==========================================================
# 6. CREATE RAZORPAY PAYMENT ATTEMPT
# ==========================================================

def create_razorpay_payment(order):

    attempt = None

    try:

        client = get_razorpay_client()

        # Create a local payment attempt first.
        attempt = PaymentAttempt.objects.create(
            order=order,
            amount=order.total_amount,
            currency="INR",
            status="created",
        )

        # Create Razorpay order.
        razorpay_order = client.order.create(
            data={
                "amount": to_paise(order.total_amount),
                "currency": "INR",
                "receipt": order.order_number,
                "notes": {
                    "stylo_order_id": str(order.id),
                    "order_number": order.order_number,
                },
            }
        )

        razorpay_order_id = razorpay_order.get("id")

        if not razorpay_order_id:
            raise ValueError(
                "Razorpay did not return an order ID."
            )

        attempt.razorpay_order_id = razorpay_order_id

        attempt.save(
            update_fields=[
                "razorpay_order_id",
                "updated_at",
            ]
        )

        logger.info(
            "Razorpay order created successfully. "
            "STYLO order ID: %s, Razorpay order ID: %s",
            order.id,
            razorpay_order_id,
        )

        return attempt

    except Exception as exc:

        logger.exception(
            "RAZORPAY PAYMENT CREATION FAILED. "
            "STYLO order ID: %s",
            order.id,
        )

        if attempt:

            attempt.status = "failed"
            attempt.failure_reason = str(exc)[:500]

            attempt.save(
                update_fields=[
                    "status",
                    "failure_reason",
                    "updated_at",
                ]
            )

        raise


# ==========================================================
# 7. CUSTOMER - CHECKOUT
# ==========================================================



class CreateOrderView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request):

        required_fields = [
            "full_name",
            "phone_number",
            "address",
            "city",
            "state",
            "pincode",
        ]

        shipping_data = {}

        # Validate shipping details
        for field in required_fields:

            value = request.data.get(field)

            if not isinstance(value, str) or not value.strip():

                return Response(
                    {"error": f"{field} is required."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            shipping_data[field] = value.strip()

        # Validate payment method
        payment_method = str(
            request.data.get("payment_method", "cod")
        ).lower().strip()

        if payment_method not in ["cod", "razorpay"]:

            return Response(
                {"error": "Invalid payment method."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:

            with transaction.atomic():

                # Lock user's cart
                cart = (
                    Cart.objects
                    .select_for_update()
                    .filter(user=request.user)
                    .first()
                )

                if not cart:

                    return Response(
                        {"error": "Your cart is empty."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                # Lock cart items
                cart_items = list(
                    CartItem.objects
                    .select_for_update()
                    .filter(cart=cart)
                    .select_related("variant")
                    .order_by("variant_id")
                )

                if not cart_items:

                    return Response(
                        {"error": "Your cart is empty."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                subtotal = Decimal("0.00")
                order_items_data = []

                # Validate variants and calculate subtotal
                for cart_item in cart_items:

                    variant = (
                        ProductVariant.objects
                        .select_for_update()
                        .select_related(
                            "product",
                            "product__category",
                            "color",
                            "size",
                        )
                        .get(pk=cart_item.variant_id)
                    )

                    quantity = cart_item.quantity

                    price = validate_order_variant(
                        variant,
                        quantity,
                    )

                    item_total = price * quantity

                    subtotal += item_total

                    order_items_data.append({
                        "variant": variant,
                        "product": variant.product,
                        "quantity": quantity,
                        "price": price,
                        "total_price": item_total,
                    })

                # Calculate shipping and total AFTER the loop
                shipping_charge = calculate_shipping(subtotal)

                tax_amount = Decimal("0.00")

                total_amount = (
                    subtotal + shipping_charge + tax_amount
                )

                # Create order
                order = Order.objects.create(

                    user=request.user,

                    order_number=(
                        f"STYLO-{uuid.uuid4().hex[:12].upper()}"
                    ),

                    full_name=shipping_data["full_name"],
                    phone_number=shipping_data["phone_number"],
                    address=shipping_data["address"],
                    city=shipping_data["city"],
                    state=shipping_data["state"],
                    pincode=shipping_data["pincode"],

                    subtotal=subtotal,
                    shipping_charge=shipping_charge,
                    tax_amount=tax_amount,
                    total_amount=total_amount,

                    payment_method=payment_method,
                    payment_status="pending",

                    status=(
                        "confirmed"
                        if payment_method == "cod"
                        else "pending"
                    ),
                )

                # Create order items and deduct COD stock
                for item in order_items_data:

                    variant = item["variant"]
                    product = item["product"]

                    order_item = OrderItem.objects.create(

                        order=order,
                        product=product,
                        variant=variant,

                        product_name=product.name,
                        size=variant.size.name,
                        color=variant.color.name,

                        quantity=item["quantity"],
                        price=item["price"],
                        total_price=item["total_price"],
                    )

                    # COD stock deduction is immediate.
                    # Razorpay stock deduction happens
                    # after successful payment verification.

                    if payment_method == "cod":

                        stock_deducted = adjust_stock(

                            variant=variant,

                            quantity=-item["quantity"],

                            movement_type="DEDUCT",

                            reference_key=(
                                f"order-{order.id}-"
                                f"item-{order_item.id}-deduct"
                            ),

                            reason=(
                                f"Stock deducted for COD order "
                                f"{order.order_number}"
                            ),

                            order=order,
                            order_item=order_item,
                            created_by=request.user,
                        )

                        if not stock_deducted:

                            raise ValidationError(
                                "Stock deduction was already recorded."
                            )

                # Record order history
                create_order_history(
                    order,
                    "Order placed successfully.",
                    request.user,
                )

                # COD checkout success
                if payment_method == "cod":

                    create_order_history(
                        order,
                        "COD order confirmed.",
                        request.user,
                    )

                    # Clear cart after successful COD order
                    CartItem.objects.filter(
                        cart=cart
                    ).delete()

                    return Response(
                        {
                            "message": "COD order placed successfully.",
                            "payment_method": "cod",
                            "order": OrderSerializer(order).data,
                        },
                        status=status.HTTP_201_CREATED,
                    )

            # Razorpay API call outside database transaction
            try:

                attempt = create_razorpay_payment(order)

                return Response(
                    {
                        "message": (
                            "Order created. Complete your payment."
                        ),

                        "payment_method": "razorpay",

                        "order": OrderSerializer(order).data,

                        "payment": {
                            "key_id": settings.RAZORPAY_KEY_ID,

                            "razorpay_order_id": (
                                attempt.razorpay_order_id
                            ),

                            "amount": to_paise(order.total_amount),

                            "currency": "INR",

                            "payment_attempt_id": attempt.id,
                        },
                    },
                    status=status.HTTP_201_CREATED,
                )

            except Exception:

                logger.exception(
                    "Checkout failed while creating Razorpay payment. "
                    "Order ID: %s",
                    order.id,
                )

                order.payment_status = "failed"

                order.save(
                    update_fields=[
                        "payment_status",
                        "updated_at",
                    ]
                )

                return Response(
                    {
                        "error": (
                            "Could not start Razorpay payment. "
                            "You can retry payment using this order."
                        ),
                        "order_id": order.id,
                    },
                    status=status.HTTP_502_BAD_GATEWAY,
                )

        except ProductVariant.DoesNotExist:

            return Response(
                {
                    "error": "A product variant no longer exists."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        except ValidationError as exc:

            return Response(
                {"error": exc.detail},
                status=status.HTTP_400_BAD_REQUEST,
            )

        except Exception:

            logger.exception(
                "Unexpected checkout error for user ID: %s",
                request.user.id,
            )

            return Response(
                {
                    "error": "Checkout could not be completed."
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

# ==========================================================
# 8. VERIFY RAZORPAY PAYMENT
# ==========================================================


class VerifyRazorpayPaymentView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request):

        order_id = request.data.get("order_id")
        razorpay_order_id = request.data.get("razorpay_order_id")
        razorpay_payment_id = request.data.get("razorpay_payment_id")
        razorpay_signature = request.data.get("razorpay_signature")

        if not all([
            order_id,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
        ]):

            return Response(
                {"error": "Payment verification details are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        order = get_object_or_404(
            Order,
            pk=order_id,
            user=request.user,
            payment_method="razorpay",
        )

        attempt = get_object_or_404(
            PaymentAttempt,
            order=order,
            razorpay_order_id=razorpay_order_id,
        )

        try:

            client = get_razorpay_client()

            # 1. Verify Razorpay signature.
            client.utility.verify_payment_signature({
                "razorpay_order_id": razorpay_order_id,
                "razorpay_payment_id": razorpay_payment_id,
                "razorpay_signature": razorpay_signature,
            })

            # 2. Fetch payment details directly from Razorpay.
            payment_details = client.payment.fetch(
                razorpay_payment_id
            )

            if payment_details.get("order_id") != razorpay_order_id:

                return Response(
                    {"error": "Payment does not match this order."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            expected_amount = to_paise(order.total_amount)

            if int(payment_details.get("amount", 0)) != expected_amount:

                return Response(
                    {"error": "Payment amount does not match."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if to_paise(attempt.amount) != expected_amount:

                return Response(
                    {"error": "Payment attempt amount does not match."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if (
                payment_details.get("currency") != "INR"
                or attempt.currency != "INR"
            ):

                return Response(
                    {"error": "Invalid payment currency."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            razorpay_status = payment_details.get("status")

            # 3. Payment must be captured.
            if razorpay_status != "captured":

                if razorpay_status == "authorized":

                    with transaction.atomic():

                        locked_attempt = (
                            PaymentAttempt.objects
                            .select_for_update()
                            .get(pk=attempt.pk)
                        )

                        locked_attempt.status = "authorized"
                        locked_attempt.razorpay_payment_id = (
                            razorpay_payment_id
                        )
                        locked_attempt.razorpay_signature = (
                            razorpay_signature
                        )
                        locked_attempt.payment_method = (
                            payment_details.get("method", "")
                        )

                        locked_attempt.save(
                            update_fields=[
                                "status",
                                "razorpay_payment_id",
                                "razorpay_signature",
                                "payment_method",
                                "updated_at",
                            ]
                        )

                return Response(
                    {
                        "error": "Payment is not captured yet.",
                        "razorpay_status": razorpay_status,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # 4. Process captured payment safely.
            with transaction.atomic():

                order = (
                    Order.objects
                    .select_for_update()
                    .get(
                        pk=order.pk,
                        user=request.user,
                    )
                )

                attempt = (
                    PaymentAttempt.objects
                    .select_for_update()
                    .get(
                        pk=attempt.pk,
                        order=order,
                    )
                )

                # Prevent payment ID reuse.
                duplicate_payment = (
                    PaymentAttempt.objects
                    .filter(
                        razorpay_payment_id=razorpay_payment_id
                    )
                    .exclude(pk=attempt.pk)
                    .exists()
                )

                if duplicate_payment:

                    return Response(
                        {"error": "This payment has already been used."},
                        status=status.HTTP_409_CONFLICT,
                    )

                # Already verified with this exact payment.
                if (
                    order.payment_status == "paid"
                    and attempt.status == "captured"
                    and attempt.razorpay_payment_id == razorpay_payment_id
                ):

                    return Response(
                        {
                            "message": "Payment already verified.",
                            "payment_status": "paid",
                            "order": OrderSerializer(order).data,
                        },
                        status=status.HTTP_200_OK,
                    )

                # Save captured payment details.
                attempt.razorpay_payment_id = razorpay_payment_id
                attempt.razorpay_signature = razorpay_signature
                attempt.payment_method = payment_details.get(
                    "method",
                    "",
                )
                attempt.status = "captured"
                attempt.failure_reason = ""

                attempt.save(
                    update_fields=[
                        "razorpay_payment_id",
                        "razorpay_signature",
                        "payment_method",
                        "status",
                        "failure_reason",
                        "updated_at",
                    ]
                )

                # If another attempt already paid this order,
                # do not deduct stock again.
                if order.payment_status == "paid":

                    create_order_history(
                        order,
                        (
                            "An additional Razorpay payment was captured. "
                            "Manual refund attention is required."
                        ),
                        request.user,
                    )

                    return Response(
                        {
                            "error": (
                                "Another payment was already completed "
                                "for this order. Contact support regarding "
                                "the additional captured payment."
                            ),
                            "payment_status": "paid",
                            "additional_payment_captured": True,
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                # A cancelled order must not receive a stock deduction.
                # But the captured payment must still be recorded.
                if order.status == "cancelled":

                    order.payment_status = "paid"

                    order.save(
                        update_fields=[
                            "payment_status",
                            "updated_at",
                        ]
                    )

                    create_order_history(
                        order,
                        (
                            "Payment captured after order cancellation. "
                            "Manual refund attention is required. "
                            "Stock was not deducted."
                        ),
                        request.user,
                    )

                    return Response(
                        {
                            "error": (
                                "Payment was captured after cancellation. "
                                "Contact support for a refund."
                            ),
                            "payment_status": "paid",
                            "stock_issue": True,
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                order_items = list(
                    order.items
                    .select_related("variant")
                    .order_by("variant_id", "id")
                )

                # Lock variants and calculate total required quantity.
                locked_variants = {}
                required_stock = {}

                for item in order_items:

                    variant = (
                        ProductVariant.objects
                        .select_for_update()
                        .get(pk=item.variant_id)
                    )

                    locked_variants[item.variant_id] = variant

                    required_stock[item.variant_id] = (
                        required_stock.get(item.variant_id, 0)
                        + item.quantity
                    )

                # Check total stock required for each variant.
                stock_available = True

                for variant_id, required_quantity in required_stock.items():

                    variant = locked_variants[variant_id]

                    if variant.stock < required_quantity:
                        stock_available = False
                        break

                previous_status = order.status

                # Payment is captured, so record it as paid.
                order.payment_status = "paid"

                if order.status == "pending":
                    order.status = "confirmed"

                order.save(
                    update_fields=[
                        "payment_status",
                        "status",
                        "updated_at",
                    ]
                )

                create_order_history(
                    order,
                    "Razorpay payment captured successfully.",
                    request.user,
                )

                if previous_status != order.status:

                    create_order_history(
                        order,
                        "Order confirmed after successful payment.",
                        request.user,
                    )

                # 5. Deduct stock and create StockMovement records.
                if stock_available:

                    for item in order_items:

                        variant = locked_variants[item.variant_id]

                        adjust_stock(

                            variant=variant,

                            quantity=-item.quantity,

                            movement_type="DEDUCT",

                            reference_key=(
                                f"order-{order.id}-"
                                f"item-{item.id}-deduct"
                            ),

                            reason=(
                                f"Stock deducted after Razorpay payment "
                                f"for order {order.order_number}"
                            ),

                            order=order,
                            order_item=item,
                            created_by=request.user,
                        )

                # 6. Clear the customer's cart after captured payment.
                CartItem.objects.filter(
                    cart__user=request.user
                ).delete()

                if not stock_available:

                    create_order_history(
                        order,
                        (
                            "Payment received successfully, but stock "
                            "is insufficient. Manual attention required."
                        ),
                        request.user,
                    )

                    return Response(
                        {
                            "message": (
                                "Payment received, but stock needs "
                                "manual attention. Contact support."
                            ),
                            "payment_status": "paid",
                            "stock_issue": True,
                            "order": OrderSerializer(order).data,
                        },
                        status=status.HTTP_200_OK,
                    )

                return Response(
                    {
                        "message": "Payment verified successfully.",
                        "payment_status": "paid",
                        "stock_issue": False,
                        "order": OrderSerializer(order).data,
                    },
                    status=status.HTTP_200_OK,
                )

        except ValidationError as exc:

            logger.exception(
                "Validation error during Razorpay verification. "
                "Order ID: %s",
                order.id,
            )

            return Response(
                {"error": exc.detail},
                status=status.HTTP_400_BAD_REQUEST,
            )

        except Exception:

            logger.exception(
                "Razorpay payment verification failed. "
                "Order ID: %s, Payment ID: %s",
                order.id,
                razorpay_payment_id,
            )

            return Response(
                {
                    "error": (
                        "Payment verification could not be completed. "
                        "Check your order status before retrying."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )


# ==========================================================
# 9. RAZORPAY PAYMENT FAILURE / DISMISS
# ==========================================================

class RazorpayPaymentFailureView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request):

        order_id = request.data.get("order_id")
        razorpay_order_id = request.data.get("razorpay_order_id")

        reason = str(
            request.data.get(
                "reason",
                "Payment was not completed.",
            )
        )[:500]

        order = get_object_or_404(
            Order,
            pk=order_id,
            user=request.user,
            payment_method="razorpay",
        )

        if order.payment_status == "paid":

            return Response(
                {
                    "message": "This order is already paid.",
                    "payment_status": "paid",
                },
                status=status.HTTP_200_OK,
            )

        attempts = PaymentAttempt.objects.filter(
            order=order
        )

        if razorpay_order_id:

            attempt = get_object_or_404(
                attempts,
                razorpay_order_id=razorpay_order_id,
            )

        else:

            attempt = attempts.order_by("-created_at").first()

            if not attempt:

                return Response(
                    {"error": "No payment attempt found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

        # Popup dismissal alone does not prove payment failure.
        # Record the reason without changing the payment status.

        attempt.failure_reason = reason

        attempt.save(
            update_fields=[
                "failure_reason",
                "updated_at",
            ]
        )

        return Response(
            {
                "message": "Payment attempt information recorded.",
                "order_id": order.id,
                "payment_status": order.payment_status,
            },
            status=status.HTTP_200_OK,
        )


# ==========================================================
# 10. RETRY RAZORPAY PAYMENT
# ==========================================================

class RetryRazorpayPaymentView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):

        try:

            with transaction.atomic():

                order = get_object_or_404(
                    Order.objects.select_for_update(),
                    pk=pk,
                    user=request.user,
                    payment_method="razorpay",
                )

                if order.payment_status == "paid":

                    return Response(
                        {"error": "This order is already paid."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if order.status != "pending":

                    return Response(
                        {
                            "error": (
                                "Payment cannot be retried for this order."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if order.payment_status in [
                    "refunded",
                    "partially_refunded",
                ]:

                    return Response(
                        {"error": "Refunded orders cannot be retried."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            # Create a fresh Razorpay order for retry.
            attempt = create_razorpay_payment(order)

            order.payment_status = "pending"

            order.save(
                update_fields=[
                    "payment_status",
                    "updated_at",
                ]
            )

            return Response(
                {
                    "message": "New payment attempt created.",
                    "payment": {
                        "key_id": settings.RAZORPAY_KEY_ID,
                        "razorpay_order_id": attempt.razorpay_order_id,
                        "amount": to_paise(order.total_amount),
                        "currency": "INR",
                        "payment_attempt_id": attempt.id,
                    },
                },
                status=status.HTTP_201_CREATED,
            )

        except Http404:

            return Response(
                {"error": "Order not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        except Exception:

            logger.exception(
                "Razorpay payment retry failed. Order ID: %s",
                pk,
            )

            return Response(
                {"error": "Could not start payment retry."},
                status=status.HTTP_502_BAD_GATEWAY,
            )


# ==========================================================
# 11. CUSTOMER - MY ORDERS
# ==========================================================

class MyOrdersView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        orders = (
            Order.objects
            .filter(user=request.user)
            .prefetch_related(
                "items",
                "payment_attempts",
                "return_requests",
                "status_history",
                "refunds",
            )
            .order_by("-created_at")
        )

        search_query = request.query_params.get(
            "q",
            "",
        ).strip()

        if search_query:

            orders = orders.filter(
                order_number__icontains=search_query
            )

        paginator = OrderPagination()

        page = paginator.paginate_queryset(
            orders,
            request,
            view=self,
        )

        serializer = OrderSerializer(
            page,
            many=True,
        )

        return paginator.get_paginated_response(
            serializer.data
        )


# ==========================================================
# 12. CUSTOMER - ORDER DETAILS
# ==========================================================

class OrderDetailView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):

        order = get_object_or_404(
            Order.objects.prefetch_related(
                "items",
                "payment_attempts",
                "return_requests",
                "status_history",
                "refunds",
            ),
            pk=pk,
            user=request.user,
        )

        return Response(
            OrderSerializer(order).data,
            status=status.HTTP_200_OK,
        )


# ==========================================================
# 13. RESTORE STOCK
# ==========================================================


def restore_order_stock(order, created_by=None):

    order_items = (
        order.items
        .select_related("variant")
        .order_by("variant_id")
    )

    restored_count = 0

    for item in order_items:

        restored = adjust_stock(
            variant=item.variant,
            quantity=item.quantity,
            movement_type="RESTORE",
            reference_key=f"order-{order.id}-item-{item.id}-restore",
            reason=f"Stock restored for cancelled order {order.order_number}",
            order=order,
            order_item=item,
            created_by=created_by,
        )

        if restored:
            restored_count += 1

    return restored_count


# ==========================================================
# 14. CUSTOMER - CANCEL ORDER
# ==========================================================


class CancelOrderView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):

        reason = str(
            request.data.get("reason", "")
        ).strip()

        try:

            with transaction.atomic():

                order = get_object_or_404(
                    Order.objects.select_for_update(),
                    pk=pk,
                    user=request.user,
                )

                if order.status not in ["pending", "confirmed"]:

                    return Response(
                        {
                            "error": (
                                "This order can no longer be cancelled."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if (
                    order.payment_method == "razorpay"
                    and order.payment_status in [
                        "paid",
                        "partially_refunded",
                        "refunded",
                    ]
                ):

                    return Response(
                        {
                            "error": (
                                "Paid Razorpay orders require refund "
                                "handling. Please contact support."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                # Restore COD stock and record RESTORE movements.
                if order.payment_method == "cod":

                    restore_order_stock(
                        order,
                        created_by=request.user,
                    )

                order.status = "cancelled"
                order.cancellation_reason = reason or None
                order.cancelled_at = timezone.now()

                order.save(
                    update_fields=[
                        "status",
                        "cancellation_reason",
                        "cancelled_at",
                        "updated_at",
                    ]
                )

                create_order_history(
                    order,
                    "Order cancelled by customer.",
                    request.user,
                )

                return Response(
                    {
                        "message": "Order cancelled successfully.",
                        "order_number": order.order_number,
                        "status": order.status,
                    },
                    status=status.HTTP_200_OK,
                )

        except ValidationError as exc:

            return Response(
                {"error": exc.detail},
                status=status.HTTP_400_BAD_REQUEST,
            )

        except Exception:

            logger.exception(
                "Order cancellation failed. Order ID: %s",
                pk,
            )

            return Response(
                {
                    "error": "Order cancellation could not be completed."
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

# ==========================================================
# CUSTOMER - CREATE RETURN / EXCHANGE REQUEST
# ==========================================================


class CreateReturnRequestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):

        with transaction.atomic():

            # 1. Get the order and lock it
            order = get_object_or_404(
                Order.objects.select_for_update(),
                pk=pk,
                user=request.user,
            )

            # 2. Return is allowed only after delivery
            if order.status != "delivered":
                return Response(
                    {
                        "error": (
                            "Only delivered orders can be "
                            "returned or exchanged."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not order.delivered_at:
                return Response(
                    {
                        "error": (
                            "Delivery date is not recorded. "
                            "Please contact support."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # 3. Get selected order item
            order_item_id = request.data.get("order_item")

            if not order_item_id:
                return Response(
                    {"error": "Please select an order item."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            order_item = get_object_or_404(
                OrderItem.objects.select_for_update(),
                pk=order_item_id,
                order=order,
            )

            # 4. Check existing active request
            existing = ReturnRequest.objects.filter(
                order_item=order_item,
                status__in=["requested", "approved"],
            ).exists()

            if existing:
                return Response(
                    {
                        "error": (
                            "An active return or exchange request "
                            "already exists for this item."
                        )
                    },
                    status=status.HTTP_409_CONFLICT,
                )

            # 5. Validate serializer
            serializer = ReturnRequestSerializer(
                data=request.data,
                context={"request": request},
            )

            serializer.is_valid(raise_exception=True)

            # 6. Save using a nested atomic block.
            # This creates a savepoint so IntegrityError
            # does not break the outer transaction.
            try:
                with transaction.atomic():
                    return_request = serializer.save()

            except IntegrityError:
                return Response(
                    {
                        "error": (
                            "An active request already exists "
                            "for this order item."
                        )
                    },
                    status=status.HTTP_409_CONFLICT,
                )

            # 7. Return success response
            return Response(
                {
                    "message": (
                        "Return or exchange request "
                        "submitted successfully."
                    ),
                    "return_request": ReturnRequestSerializer(
                        return_request,
                        context={"request": request},
                    ).data,
                },
                status=status.HTTP_201_CREATED,
            )

# ==========================================================
# 16. ADMIN - VIEW ALL ORDERS
# ==========================================================

class AdminOrderListView(APIView):

    permission_classes = [IsActiveAdmin]

    def get(self, request):

        orders = (
            Order.objects
            .select_related("user")
            .prefetch_related(
                "items",
                "payment_attempts",
                "return_requests",
                "status_history",
                "refunds",
            )
            .order_by("-created_at")
        )

        search_query = request.query_params.get(
            "q",
            "",
        ).strip()

        if search_query:

            orders = orders.filter(
                Q(order_number__icontains=search_query)
                | Q(user__email__icontains=search_query)
                | Q(full_name__icontains=search_query)
            )

        paginator = OrderPagination()

        page = paginator.paginate_queryset(
            orders,
            request,
            view=self,
        )

        serializer = OrderSerializer(
            page,
            many=True,
        )

        return paginator.get_paginated_response(
            serializer.data
        )


# ==========================================================
# 17. ADMIN - UPDATE ORDER STATUS
# ==========================================================



class AdminUpdateOrderStatusView(APIView):

    permission_classes = [IsActiveAdmin]

    ALLOWED_TRANSITIONS = {
        "pending": ["confirmed", "cancelled"],
        "confirmed": ["processing", "shipped", "cancelled"],
        "processing": ["shipped", "cancelled"],
        "shipped": ["out_for_delivery"],
        "out_for_delivery": ["delivered"],
        "delivered": [],
        "cancelled": [],
    }

    def patch(self, request, pk):

        new_status = request.data.get("status")

        valid_statuses = [
            choice[0] for choice in Order.STATUS_CHOICES
        ]

        if new_status not in valid_statuses:

            return Response(
                {"error": "Invalid order status."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:

            with transaction.atomic():

                order = get_object_or_404(
                    Order.objects.select_for_update(),
                    pk=pk,
                )

                current_status = order.status

                if new_status not in self.ALLOWED_TRANSITIONS.get(
                    current_status, []
                ):

                    return Response(
                        {
                            "error": (
                                f"Cannot change order from "
                                f"{current_status} to {new_status}."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                update_fields = [
                    "status",
                    "updated_at",
                ]

                # ----------------------------------
                # CANCEL ORDER
                # ----------------------------------

                if new_status == "cancelled":

                    if (
                        order.payment_method == "razorpay"
                        and order.payment_status in [
                            "paid",
                            "partially_refunded",
                            "refunded",
                        ]
                    ):

                        return Response(
                            {
                                "error": (
                                    "Paid or refunded Razorpay orders "
                                    "require refund handling before "
                                    "cancellation."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                    # Restore COD stock and record RESTORE movements.
                    if order.payment_method == "cod":

                        restore_order_stock(
                            order,
                            created_by=request.user,
                        )

                    order.cancellation_reason = (
                        str(
                            request.data.get("reason", "")
                        ).strip()
                        or None
                    )

                    order.cancelled_at = timezone.now()

                    update_fields.extend([
                        "cancellation_reason",
                        "cancelled_at",
                    ])

                # ----------------------------------
                # DELIVER ORDER
                # ----------------------------------

                if new_status == "delivered":

                    order.delivered_at = timezone.now()

                    update_fields.append("delivered_at")

                    # COD payment is marked paid after delivery,
                    # assuming cash has been collected.
                    if (
                        order.payment_method == "cod"
                        and order.payment_status == "pending"
                    ):

                        order.payment_status = "paid"

                        update_fields.append("payment_status")

                # ----------------------------------
                # SAVE STATUS
                # ----------------------------------
                # ----------------------------------
                # SAVE STATUS
                # ----------------------------------

                if new_status == "delivered":
                    if not order.delivered_at:
                        order.delivered_at = timezone.now()

                order.status = new_status
                order.save()

                create_order_history(
                    order,
                    (
                        f"Order status changed from "
                        f"{current_status} to {new_status}."
                    ),
                    request.user,
                )

            return Response(
                {
                    "message": "Order status updated successfully.",
                    "order_number": order.order_number,
                    "old_status": current_status,
                    "status": order.status,
                    "payment_status": order.payment_status,
                    "delivered_at": order.delivered_at,
                },
                status=status.HTTP_200_OK,
            )

        except ValidationError as exc:

            return Response(
                {"error": exc.detail},
                status=status.HTTP_400_BAD_REQUEST,
            )

        except Exception:

            logger.exception(
                "Admin order status update failed. Order ID: %s",
                pk,
            )

            return Response(
                {
                    "error": "Order status could not be updated."
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


# ==========================================================
# 18. CUSTOMER - DOWNLOAD PDF INVOICE
# ==========================================================

class OrderInvoiceView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):

        order = get_object_or_404(
            Order.objects.prefetch_related("items"),
            pk=pk,
            user=request.user,
        )

        # ------------------------------------------
# INVOICE ELIGIBILITY CHECK
# ------------------------------------------
                # INVOICE ELIGIBILITY CHECK

        if order.status in ["cancelled", "canceled"]:
            return Response(
                {"error": "Invoice is not available for cancelled orders."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if order.payment_status == "failed":
            return Response(
                {"error": "Invoice is not available for failed payments."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        is_cod = order.payment_method == "cod"
        is_paid = order.payment_status in ["paid", "refunded"]

        if not is_cod and not is_paid:
            return Response(
                {"error": "Invoice is not available for this payment status."},
                status=status.HTTP_400_BAD_REQUEST,
        )
        buffer = BytesIO()

        pdf = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            rightMargin=40,
            leftMargin=40,
            topMargin=40,
            bottomMargin=40,
        )

        styles = getSampleStyleSheet()
        elements = []

        elements.append(
            Paragraph(
                '<font color="#064E3B"><b>STYLO</b></font>',
                styles["Title"],
            )
        )

        elements.append(
            Paragraph(
                "ORDER INVOICE",
                styles["Heading2"],
            )
        )

        elements.append(Spacer(1, 20))

        elements.append(
            Paragraph(
                (
                    f"<b>Order Number:</b> "
                    f"{escape(str(order.order_number))}"
                ),
                styles["Normal"],
            )
        )

        elements.append(
            Paragraph(
                (
                    f"<b>Order Date:</b> "
                    f"{order.created_at.strftime('%d-%m-%Y')}"
                ),
                styles["Normal"],
            )
        )

        elements.append(Spacer(1, 15))

        elements.append(
            Paragraph(
                "<b>Shipping Address</b>",
                styles["Heading3"],
            )
        )

        address_lines = [
            escape(str(order.full_name)),
            escape(str(order.phone_number)),
            escape(str(order.address)),
            (
                f"{escape(str(order.city))}, "
                f"{escape(str(order.state))} - "
                f"{escape(str(order.pincode))}"
            ),
        ]

        elements.append(
            Paragraph(
                "<br/>".join(address_lines),
                styles["Normal"],
            )
        )

        elements.append(Spacer(1, 20))

        data = [
            ["Product", "Size", "Color", "Qty", "Price", "Total"]
        ]

        for item in order.items.all():

            data.append([
                escape(str(item.product_name)),
                escape(str(item.size or "-")),
                escape(str(item.color or "-")),
                str(item.quantity),
                f"Rs. {item.price}",
                f"Rs. {item.total_price}",
            ])

        table = Table(
            data,
            repeatRows=1,
            colWidths=[150, 45, 55, 35, 75, 75],
        )

        table.setStyle(TableStyle([

            (
                "BACKGROUND",
                (0, 0),
                (-1, 0),
                colors.HexColor("#064E3B"),
            ),

            (
                "TEXTCOLOR",
                (0, 0),
                (-1, 0),
                colors.white,
            ),

            (
                "GRID",
                (0, 0),
                (-1, -1),
                0.5,
                colors.grey,
            ),

            (
                "ALIGN",
                (3, 1),
                (-1, -1),
                "CENTER",
            ),

            (
                "PADDING",
                (0, 0),
                (-1, -1),
                8,
            ),

            (
                "VALIGN",
                (0, 0),
                (-1, -1),
                "MIDDLE",
            ),
        ]))

        elements.append(table)
        elements.append(Spacer(1, 20))

        summary = [
            ["Subtotal", f"Rs. {order.subtotal}"],
            ["Shipping", f"Rs. {order.shipping_charge}"],
            ["Tax", f"Rs. {order.tax_amount}"],
            ["Grand Total", f"Rs. {order.total_amount}"],
            ["Payment Method", order.get_payment_method_display()],
            ["Payment Status", order.get_payment_status_display()],
        ]

        summary_table = Table(
            summary,
            colWidths=[350, 150],
        )

        summary_table.setStyle(TableStyle([

            (
                "GRID",
                (0, 0),
                (-1, -1),
                0.5,
                colors.grey,
            ),

            (
                "PADDING",
                (0, 0),
                (-1, -1),
                8,
            ),

            (
                "FONTNAME",
                (0, 3),
                (-1, 3),
                "Helvetica-Bold",
            ),

            (
                "BACKGROUND",
                (0, 3),
                (-1, 3),
                colors.HexColor("#E8F1EC"),
            ),

            (
                "TEXTCOLOR",
                (0, 3),
                (-1, 3),
                colors.HexColor("#064E3B"),
            ),
        ]))

        elements.append(summary_table)
        elements.append(Spacer(1, 25))

        elements.append(
            Paragraph(
                "Thank you for shopping with STYLO!",
                styles["Normal"],
            )
        )

        pdf.build(elements)

        buffer.seek(0)

        response = HttpResponse(
            buffer.getvalue(),
            content_type="application/pdf",
        )

        response["Content-Disposition"] = (
            f'attachment; filename="STYLO_Invoice_{order.order_number}.pdf"'
        )

        return response


# ==========================================================
# 19. CUSTOMER - ORDER TRACKING
# ==========================================================

class OrderTrackingView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):

        order = get_object_or_404(
            Order,
            pk=pk,
            user=request.user,
        )

        history = (
            OrderStatusHistory.objects
            .filter(order=order)
            .select_related("changed_by")
            .order_by("created_at")
        )    
        serializer = OrderStatusHistorySerializer(
            history,
            many=True,
        )
        return Response(
            {
                "order_id": order.id,
                "order_number": order.order_number,
                "current_status": order.status,
                "tracking_history": serializer.data,
            },
            status=status.HTTP_200_OK,
        )


# ==========================================================
# 20. ADMIN - VIEW ALL RETURN REQUESTS
# ==========================================================



class AdminReturnListView(APIView):

    permission_classes = [IsActiveAdmin]

    def get(self, request):

        return_requests = (
            ReturnRequest.objects
            .select_related(
                "order",
                "user",
                "reviewed_by",
                "order_item",
                "order_item__product",
                "order_item__variant",
                "order_item__variant__color",
                "order_item__variant__size",
                "exchange_variant",
                "exchange_variant__product",
                "exchange_variant__color",
                "exchange_variant__size",
            )
            .prefetch_related("refunds")
            .order_by("-requested_at")
        )

        # 1. Filter by return status
        return_status = request.query_params.get("status")

        valid_statuses = [
            choice[0]
            for choice in ReturnRequest.STATUS_CHOICES
        ]

        if return_status:

            if return_status not in valid_statuses:
                return Response(
                    {"error": "Invalid return status."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            return_requests = return_requests.filter(
                status=return_status
            )

        # 2. Search filter
        search_query = request.query_params.get("q", "").strip()

        if search_query:
            return_requests = return_requests.filter(
                Q(order__order_number__icontains=search_query)
                | Q(user__email__icontains=search_query)
                | Q(order__full_name__icontains=search_query)
                | Q(order__phone_number__icontains=search_query)
                | Q(reason__icontains=search_query)
            )

        # 3. Pagination
        paginator = OrderPagination()

        page = paginator.paginate_queryset(
            return_requests,
            request,
            view=self,
        )

        # 4. Serialize response
        serializer = ReturnRequestSerializer(
            page,
            many=True,
            context={"request": request},
        )

        return paginator.get_paginated_response(
            serializer.data
        )
# ==========================================================
# 22. ADMIN - CREATE RAZORPAY REFUND
# ==========================================================


class AdminCreateRefundView(APIView):

    permission_classes = [IsActiveAdmin]

    def post(self, request, pk):

        return_request_id = request.data.get("return_request_id")

        reason = str(
            request.data.get("reason", "")
        ).strip()

        if not return_request_id:
            return Response(
                {"error": "Return request ID is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with transaction.atomic():

                order = get_object_or_404(
                    Order.objects.select_for_update(),
                    pk=pk,
                )

                return_request = get_object_or_404(
                    ReturnRequest.objects.select_for_update().select_related(
                        "order_item",
                        "order",
                    ),
                    pk=return_request_id,
                    order=order,
                )

                # Refund only for approved refund requests
                if return_request.status != "approved":
                    return Response(
                        {
                            "error": (
                                "Only approved return requests "
                                "can be refunded."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if return_request.request_type != "refund":
                    return Response(
                        {
                            "error": (
                                "Refund cannot be created for "
                                "an exchange request."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if not return_request.order_item_id:
                    return Response(
                        {"error": "Return order item is missing."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                # Prevent duplicate refund for this return request
                existing_refund = Refund.objects.filter(
                    return_request=return_request,
                    status__in=["pending", "processed"],
                ).exists()

                if existing_refund:
                    return Response(
                        {
                            "error": (
                                "A pending or completed refund "
                                "already exists for this request."
                            )
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                # Prevent refunding the same item again
                previous_item_refund = Refund.objects.filter(
                    return_request__order_item=return_request.order_item,
                    return_request__order=order,
                    status__in=["pending", "processed"],
                ).exists()

                if previous_item_refund:
                    return Response(
                        {
                            "error": (
                                "This order item already has "
                                "a pending or completed refund."
                            )
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                # Calculate refund amount from database.
                # Do not accept amount from frontend.
                amount = return_request.order_item.total_price

                amount = Decimal(str(amount)).quantize(
                    Decimal("0.01"),
                    rounding=ROUND_HALF_UP,
                )

                if amount <= Decimal("0.00"):
                    return Response(
                        {"error": "Invalid refund amount."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                # Check already reserved refunds for this order
                existing_refunds = Refund.objects.filter(
                    order=order,
                    status__in=["pending", "processed"],
                )

                already_reserved = sum(
                    (
                        item.amount
                        for item in existing_refunds
                    ),
                    Decimal("0.00"),
                )

                remaining_amount = (
                    order.total_amount - already_reserved
                )

                if amount > remaining_amount:
                    return Response(
                        {
                            "error": (
                                "Refund amount exceeds the "
                                "remaining refundable amount."
                            ),
                            "remaining_amount": str(
                                max(
                                    remaining_amount,
                                    Decimal("0.00"),
                                )
                            ),
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                # COD: create manual refund.
                # Actual bank transfer must be done separately.
                if order.payment_method == "cod":

                    if order.payment_status not in [
                        "paid",
                        "partially_refunded",
                    ]:
                        return Response(
                            {
                                "error": (
                                    "COD order must be marked as paid "
                                    "before refund processing."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                    if not all([
                        return_request.bank_account_holder,
                        return_request.bank_account_number,
                        return_request.bank_name,
                        return_request.bank_ifsc,
                    ]):
                        return Response(
                            {
                                "error": (
                                    "Customer bank details are "
                                    "required for COD refund."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                    refund = Refund.objects.create(
                        order=order,
                        return_request=return_request,
                        payment_attempt=None,
                        initiated_by=request.user,
                        refund_method="manual",
                        amount=amount,
                        reason=reason or return_request.reason,
                        status="pending",
                    )

                    return Response(
                        {
                            "message": (
                                "Manual refund created successfully. "
                                "Transfer the amount to the customer's "
                                "bank account and then complete the refund."
                            ),
                            "refund": RefundSerializer(refund).data,
                            "refund_amount": str(amount),
                            "refund_method": "manual",
                            "status": "pending",
                        },
                        status=status.HTTP_201_CREATED,
                    )

                # Razorpay refund
                if order.payment_method != "razorpay":
                    return Response(
                        {"error": "Unsupported payment method."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if order.payment_status not in [
                    "paid",
                    "partially_refunded",
                ]:
                    return Response(
                        {
                            "error": (
                                "This order is not eligible "
                                "for a refund."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                payment_attempt = (
                    PaymentAttempt.objects
                    .select_for_update()
                    .filter(
                        order=order,
                        status="captured",
                    )
                    .exclude(razorpay_payment_id__isnull=True)
                    .exclude(razorpay_payment_id="")
                    .order_by("-created_at")
                    .first()
                )

                if not payment_attempt:
                    return Response(
                        {
                            "error": (
                                "No captured Razorpay payment was found."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                refund = Refund.objects.create(
                    order=order,
                    return_request=return_request,
                    payment_attempt=payment_attempt,
                    initiated_by=request.user,
                    refund_method="razorpay",
                    amount=amount,
                    reason=reason or return_request.reason,
                    status="pending",
                )

                payment_id = payment_attempt.razorpay_payment_id

        except IntegrityError:
            return Response(
                {
                    "error": (
                        "A duplicate refund request was detected."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        # Send refund request to Razorpay outside the database transaction
        try:

            client = get_razorpay_client()

            razorpay_response = client.payment.refund(
                payment_id,
                {
                    "amount": to_paise(amount),
                    "speed": "normal",
                    "receipt": f"stylo_refund_{refund.id}",
                    "notes": {
                        "order_number": str(order.order_number),
                        "return_request_id": str(return_request.id),
                        "reason": reason[:200],
                    },
                },
            )

            razorpay_status = razorpay_response.get(
                "status",
                "pending",
            )

            if razorpay_status not in [
                "pending",
                "processed",
                "failed",
            ]:
                razorpay_status = "pending"

            with transaction.atomic():

                refund = Refund.objects.select_for_update().get(
                    pk=refund.pk
                )

                refund.razorpay_refund_id = (
                    razorpay_response.get("id")
                )

                refund.status = razorpay_status
                refund.failure_reason = ""

                refund.save(
                    update_fields=[
                        "razorpay_refund_id",
                        "status",
                        "failure_reason",
                        "updated_at",
                    ]
                )

                if refund.status == "processed":

                    return_request.status = "completed"

                    return_request.save(
                        update_fields=[
                            "status",
                            "updated_at",
                        ]
                    )

                    update_order_refund_status(order.id)

            return Response(
                {
                    "message": (
                        "Refund request submitted to Razorpay."
                    ),
                    "refund": RefundSerializer(refund).data,
                    "refund_amount": str(amount),
                },
                status=status.HTTP_200_OK,
            )

        except Exception as error:

            logger.exception(
                "Razorpay refund request failed. "
                "Order ID: %s, Refund ID: %s",
                order.id,
                refund.id,
            )

            # Keep pending if Razorpay response is uncertain.
            # Never automatically retry an uncertain refund.

            refund.failure_reason = (
                "Razorpay response could not be confirmed. "
                "Check Razorpay Dashboard before retrying. "
                f"Details: {str(error)[:300]}"
            )

            refund.save(
                update_fields=[
                    "failure_reason",
                    "updated_at",
                ]
            )

            return Response(
                {
                    "error": "Refund status could not be confirmed.",
                    "message": (
                        "Refund remains pending. Check Razorpay "
                        "Dashboard before taking further action."
                    ),
                    "refund": RefundSerializer(refund).data,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

# ==========================================================
# 23. RAZORPAY REFUND WEBHOOK
# ==========================================================


class RazorpayRefundWebhookView(APIView):

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):

        webhook_secret = getattr(
            settings,
            "RAZORPAY_WEBHOOK_SECRET",
            None,
        )

        if not webhook_secret:
            logger.error(
                "Razorpay webhook secret is not configured."
            )

            return Response(
                {"error": "Webhook secret is not configured."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        signature = request.headers.get(
            "X-Razorpay-Signature"
        )

        if not signature:
            return Response(
                {"error": "Missing webhook signature."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        expected_signature = hmac.new(
            webhook_secret.encode("utf-8"),
            request.body,
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(
            expected_signature,
            signature,
        ):
            logger.warning(
                "Invalid Razorpay webhook signature received."
            )

            return Response(
                {"error": "Invalid webhook signature."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = json.loads(
                request.body.decode("utf-8")
            )

        except (json.JSONDecodeError, UnicodeDecodeError):
            return Response(
                {"error": "Invalid JSON payload."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        event = payload.get("event")

        if event not in [
            "refund.processed",
            "refund.failed",
        ]:
            return Response(
                {"message": "Event ignored."},
                status=status.HTTP_200_OK,
            )

        refund_data = (
            payload.get("payload", {})
            .get("refund", {})
            .get("entity", {})
        )

        razorpay_refund_id = refund_data.get("id")
        razorpay_status = refund_data.get("status")

        if not razorpay_refund_id:
            return Response(
                {"error": "Refund ID missing."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if razorpay_status not in ["processed", "failed"]:
            return Response(
                {
                    "message": (
                        "No final refund status to update."
                    )
                },
                status=status.HTTP_200_OK,
            )

        try:

            with transaction.atomic():

                refund = (
                    Refund.objects
                    .select_for_update()
                    .select_related(
                        "order",
                        "return_request",
                    )
                    .get(
                        razorpay_refund_id=razorpay_refund_id
                    )
                )

                # Only Razorpay refunds are handled here
                if refund.refund_method != "razorpay":
                    return Response(
                        {"message": "Not a Razorpay refund."},
                        status=status.HTTP_200_OK,
                    )

                # Do not downgrade a finalized refund
                if refund.status in ["processed", "failed"]:
                    return Response(
                        {
                            "message": "Refund already finalized.",
                            "status": refund.status,
                        },
                        status=status.HTTP_200_OK,
                    )

                refund.status = razorpay_status

                refund.save(
                    update_fields=[
                        "status",
                        "updated_at",
                    ]
                )

                # Complete return request only after
                # Razorpay confirms successful processing
                if (
                    razorpay_status == "processed"
                    and refund.return_request_id
                ):

                    return_request = (
                        ReturnRequest.objects
                        .select_for_update()
                        .get(pk=refund.return_request_id)
                    )

                    if return_request.status == "approved":

                        return_request.status = "completed"

                        return_request.save(
                            update_fields=[
                                "status",
                                "updated_at",
                            ]
                        )

                order_id = refund.order_id

            # Update order payment status after successful refund
            if razorpay_status == "processed":
                update_order_refund_status(order_id)

            return Response(
                {
                    "message": "Refund status updated successfully.",
                    "refund_id": razorpay_refund_id,
                    "status": razorpay_status,
                },
                status=status.HTTP_200_OK,
            )

        except Refund.DoesNotExist:
            return Response(
                {"error": "Refund record not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        except Exception:
            logger.exception(
                "Razorpay refund webhook processing failed. "
                "Refund ID: %s",
                razorpay_refund_id,
            )

            return Response(
                {
                    "error": (
                        "Could not process refund webhook."
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

# ==========================================================
# INVENTORY MANAGEMENT
# ==========================================================


# ==========================================================
# INVENTORY MANAGEMENT
# ==========================================================

class InventoryPagination(PageNumberPagination):

    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


# ==========================================================
# ADMIN - MANUAL STOCK ADJUSTMENT
# ==========================================================

class AdminStockAdjustmentView(APIView):

    permission_classes = [IsActiveAdmin]

    def post(self, request):

        variant_id = request.data.get("variant_id")
        action = str(
            request.data.get("action", "")
        ).strip().lower()

        quantity_value = request.data.get("quantity")

        reason = str(
            request.data.get("reason", "")
        ).strip()

        reference_key = str(
            request.data.get("reference_key", "")
        ).strip()

        # --------------------------------------------------
        # 1. VALIDATE VARIANT ID
        # --------------------------------------------------

        try:

            if isinstance(variant_id, bool):
                raise ValueError

            variant_id = int(variant_id)

            if variant_id <= 0:
                raise ValueError

        except (TypeError, ValueError, OverflowError):

            return Response(
                {"error": "Invalid variant ID."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # --------------------------------------------------
        # 2. VALIDATE ACTION
        # --------------------------------------------------

        if action not in ["add", "reduce"]:

            return Response(
                {
                    "error": (
                        "Action must be either add or reduce."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # --------------------------------------------------
        # 3. VALIDATE QUANTITY
        # --------------------------------------------------

        if isinstance(quantity_value, bool):

            return Response(
                {"error": "Quantity must be a whole number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:

            quantity_string = str(quantity_value).strip()

            if not quantity_string.isdecimal():
                raise ValueError

            quantity = int(quantity_string)

            if quantity <= 0:
                raise ValueError

        except (TypeError, ValueError, OverflowError):

            return Response(
                {
                    "error": (
                        "Quantity must be a positive whole number."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # --------------------------------------------------
        # 4. VALIDATE REASON
        # --------------------------------------------------

        if not reason:

            return Response(
                {
                    "error": (
                        "Please provide a reason for the adjustment."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # --------------------------------------------------
        # 5. VALIDATE REFERENCE KEY
        # --------------------------------------------------

        if not reference_key or len(reference_key) > 150:

            return Response(
                {
                    "error": (
                        "A valid reference key is required."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # --------------------------------------------------
        # 6. FIND PRODUCT VARIANT
        # --------------------------------------------------

        variant = get_object_or_404(
            ProductVariant.objects.select_related(
                "product",
                "color",
                "size",
            ),
            pk=variant_id,
            product__is_deleted=False,
        )

        # --------------------------------------------------
        # 7. PREVENT DUPLICATE REQUEST
        # --------------------------------------------------

        if StockMovement.objects.filter(
            reference_key=reference_key
        ).exists():

            return Response(
                {
                    "error": (
                        "This stock adjustment was already processed."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        # --------------------------------------------------
        # 8. DETERMINE MOVEMENT TYPE
        # --------------------------------------------------

        if action == "add":

            signed_quantity = quantity

            movement_type = (
                StockMovement.MovementType.ADJUSTMENT_IN
            )

        else:

            signed_quantity = -quantity

            movement_type = (
                StockMovement.MovementType.ADJUSTMENT_OUT
            )

        # --------------------------------------------------
        # 9. UPDATE STOCK SAFELY
        # --------------------------------------------------

        try:

            updated = adjust_stock(
                variant=variant,
                quantity=signed_quantity,
                movement_type=movement_type,
                reference_key=reference_key,
                reason=reason,
                created_by=request.user,
            )

        except ValidationError as exc:

            return Response(
                {"error": exc.detail},
                status=status.HTTP_400_BAD_REQUEST,
            )

        except IntegrityError:

            return Response(
                {
                    "error": (
                        "This stock adjustment was already processed."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        if not updated:

            return Response(
                {
                    "error": (
                        "This stock adjustment was already processed."
                    )
                },
                status=status.HTTP_409_CONFLICT,
            )

        # --------------------------------------------------
        # 10. GET UPDATED STOCK
        # --------------------------------------------------

        variant.refresh_from_db()

        return Response(
            {
                "message": "Stock updated successfully.",
                "variant_id": variant.id,
                "product_name": variant.product.name,
                "sku": variant.sku,
                "action": action,
                "quantity_changed": quantity,
                "current_stock": variant.stock,
                "reference_key": reference_key,
            },
            status=status.HTTP_200_OK,
        )


# ==========================================================
# ADMIN - STOCK MOVEMENT HISTORY
# ==========================================================

class AdminStockMovementListView(APIView):

    permission_classes = [IsActiveAdmin]

    def get(self, request):

        # --------------------------------------------------
        # 1. BASE QUERYSET
        # --------------------------------------------------

        queryset = (
            StockMovement.objects
            .select_related(
                "variant",
                "variant__product",
                "variant__color",
                "variant__size",
                "created_by",
            )
            .all()
            .order_by("-created_at")
        )

        # --------------------------------------------------
        # 2. FILTER BY MOVEMENT TYPE
        # --------------------------------------------------

        movement_type = request.query_params.get(
            "movement_type",
            "",
        ).strip()

        if movement_type:

            valid_types = [
                choice[0]
                for choice in StockMovement.MovementType.choices
            ]

            if movement_type not in valid_types:

                return Response(
                    {"error": "Invalid movement type."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            queryset = queryset.filter(
                movement_type=movement_type
            )

        # --------------------------------------------------
        # 3. FILTER BY VARIANT ID
        # --------------------------------------------------

        variant_id = request.query_params.get(
            "variant_id",
            "",
        ).strip()

        if variant_id:

            try:

                variant_id = int(variant_id)

                if variant_id <= 0:
                    raise ValueError

            except (TypeError, ValueError, OverflowError):

                return Response(
                    {"error": "Invalid variant ID."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            queryset = queryset.filter(
                variant_id=variant_id
            )

        # --------------------------------------------------
        # 4. SEARCH
        # --------------------------------------------------

        search = request.query_params.get(
            "search",
            "",
        ).strip()

        if search:

            queryset = queryset.filter(
                Q(variant__sku__icontains=search)
                | Q(
                    variant__product__name__icontains=search
                )
                | Q(
                    variant__color__name__icontains=search
                )
                | Q(
                    variant__size__name__icontains=search
                )
                | Q(reason__icontains=search)
            )

        # --------------------------------------------------
        # 5. PAGINATION
        # --------------------------------------------------

        paginator = InventoryPagination()

        page = paginator.paginate_queryset(
            queryset,
            request,
            view=self,
        )

        # --------------------------------------------------
        # 6. SERIALIZE MOVEMENT HISTORY
        # --------------------------------------------------

        results = []

        for movement in page:

            variant = movement.variant

            results.append({

                "id": movement.id,

                "variant_id": variant.id,

                "product_name": variant.product.name,

                "sku": variant.sku,

                "color": (
                    variant.color.name
                    if variant.color else None
                ),

                "size": (
                    variant.size.name
                    if variant.size else None
                ),

                "movement_type": movement.movement_type,

                "quantity": movement.quantity,

                "stock_before": movement.stock_before,

                "stock_after": movement.stock_after,

                "reason": movement.reason,

                "reference_key": movement.reference_key,

                "created_by": (
                    movement.created_by.get_username()
                    if movement.created_by else None
                ),

                "created_at": movement.created_at,

            })

        return paginator.get_paginated_response(results)

# ==========================================================
# ADMIN - COMPLETE COD MANUAL REFUND
# ==========================================================


# ==========================================================
# ADMIN - COMPLETE COD MANUAL REFUND
# ==========================================================


class AdminCompleteManualRefundView(APIView):

    permission_classes = [IsActiveAdmin]

    def post(self, request, pk):

        reference = str(
            request.data.get("manual_reference", "")
        ).strip()

        if not reference:
            return Response(
                {
                    "error": (
                        "Bank transfer reference is required."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():

            refund = get_object_or_404(
                Refund.objects.select_for_update().select_related(
                    "order",
                    "return_request",
                ),
                pk=pk,
            )

            if refund.refund_method != "manual":
                return Response(
                    {"error": "This is not a manual refund."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if refund.status != "pending":
                return Response(
                    {
                        "error": (
                            "Only pending manual refunds "
                            "can be completed."
                        ),
                        "current_status": refund.status,
                    },
                    status=status.HTTP_409_CONFLICT,
                )

            if refund.order.payment_method != "cod":
                return Response(
                    {
                        "error": (
                            "Manual bank refund is only allowed "
                            "for COD orders."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if refund.order.payment_status not in [
                "paid",
                "partially_refunded",
            ]:
                return Response(
                    {
                        "error": (
                            "COD order must be paid before "
                            "completing a refund."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not refund.return_request_id:
                return Response(
                    {
                        "error": (
                            "Refund is not linked to a return request."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            return_request = refund.return_request

            if return_request.order_id != refund.order_id:
                return Response(
                    {
                        "error": (
                            "Refund and return request order mismatch."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if return_request.request_type != "refund":
                return Response(
                    {
                        "error": (
                            "This request is not a refund request."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if return_request.status != "approved":
                return Response(
                    {
                        "error": (
                            "Only approved return requests "
                            "can be completed."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Admin must confirm that bank transfer
            # has actually been completed.
            refund.manual_reference = reference
            refund.status = "processed"

            refund.save(
                update_fields=[
                    "manual_reference",
                    "status",
                    "updated_at",
                ]
            )

            return_request.status = "completed"

            return_request.save(
                update_fields=[
                    "status",
                    "updated_at",
                ]
            )

            order_id = refund.order_id

        update_order_refund_status(order_id)

        return Response(
            {
                "message": (
                    "Manual refund recorded as processed."
                ),
                "refund_id": refund.id,
                "status": refund.status,
                "manual_reference": refund.manual_reference,
                "refund_amount": str(refund.amount),
            },
            status=status.HTTP_200_OK,
        )



# ==========================================================
# ADMIN - VIEW COD REFUND BANK DETAILS
# ==========================================================


class AdminReturnBankDetailsView(APIView):

    permission_classes = [IsActiveAdmin]

    def get(self, request, pk):

        return_request = get_object_or_404(
            ReturnRequest.objects.select_related(
                "order",
                "order_item",
            ),
            pk=pk,
        )

        if return_request.request_type != "refund":
            return Response(
                {
                    "error": (
                        "Bank details are only available "
                        "for refund requests."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if return_request.order.payment_method != "cod":
            return Response(
                {
                    "error": (
                        "Bank details are not required "
                        "for Razorpay refunds."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        account_number = (
            return_request.bank_account_number or ""
        )

        if len(account_number) >= 4:
            masked_account = (
                "*" * (len(account_number) - 4)
                + account_number[-4:]
            )
        else:
            masked_account = "*" * len(account_number)

        return Response(
            {
                "return_request_id": return_request.id,
                "account_holder": (
                    return_request.bank_account_holder
                ),
                "account_number": masked_account,
                "bank_name": return_request.bank_name,
                "ifsc": return_request.bank_ifsc,
                "account_number_masked": True,
            },
            status=status.HTTP_200_OK,
        )



class AdminUpdateReturnView(APIView):

    permission_classes = [IsActiveAdmin]

    def patch(self, request, pk):

        new_status = request.data.get("status")
        admin_note = request.data.get("admin_note", "").strip()

        if new_status not in ["approved", "rejected"]:
            return Response(
                {"error": "Status must be approved or rejected."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if new_status == "rejected" and not admin_note:
            return Response(
                {"error": "Admin note is required when rejecting a return."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():

            try:
                # Lock only the ReturnRequest row.
                # No select_related() here because nullable
                # ForeignKey fields can create outer joins.
                return_request = (
                    ReturnRequest.objects
                    .select_for_update()
                    .get(pk=pk)
                )

            except ReturnRequest.DoesNotExist:
                return Response(
                    {"error": "Return request not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if return_request.status != "requested":
                return Response(
                    {
                        "error": (
                            "Only requested return requests "
                            "can be approved or rejected."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            order = return_request.order

            if (
                order.status != "delivered"
                or not order.delivered_at
            ):
                return Response(
                    {"error": "Only delivered orders can be processed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Validate exchange request
            if return_request.request_type == "exchange":

                if not return_request.order_item:
                    return Response(
                        {"error": "Original order item is missing."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                exchange_variant = return_request.exchange_variant

                if not exchange_variant:
                    return Response(
                        {"error": "Exchange variant is required."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                if return_request.exchange_type == "same_product":

                    if (
                        exchange_variant.product_id
                        != return_request.order_item.product_id
                    ):
                        return Response(
                            {
                                "error": (
                                    "Same-product exchange must use "
                                    "the original product."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                elif return_request.exchange_type == "different_product":

                    if (
                        exchange_variant.product_id
                        == return_request.order_item.product_id
                    ):
                        return Response(
                            {
                                "error": (
                                    "Different-product exchange must "
                                    "use another product."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                else:
                    return Response(
                        {"error": "Invalid exchange type."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            return_request.status = new_status
            return_request.admin_note = admin_note
            return_request.reviewed_by = request.user
            return_request.reviewed_at = timezone.now()

            return_request.save(
                update_fields=[
                    "status",
                    "admin_note",
                    "reviewed_by",
                    "reviewed_at",
                    "updated_at",
                ]
            )

        serializer = ReturnRequestSerializer(
            return_request,
            context={"request": request},
        )

        return Response(
            {
                "message": f"Return request {new_status} successfully.",
                "return_request": serializer.data,
            },
            status=status.HTTP_200_OK,
        )
