
import re

from rest_framework import serializers
from products.models import ProductVariant
from .models import (
    Order,
    OrderItem,
    PaymentAttempt,
    ReturnRequest,
    OrderStatusHistory,
    Refund,
)


# ==========================================
# 1. ORDER ITEM SERIALIZER
# ==========================================

class OrderItemSerializer(serializers.ModelSerializer):

    class Meta:
        model = OrderItem

        fields = [
            "id",
            "product",
            "variant",
            "product_name",
            "size",
            "color",
            "quantity",
            "price",
            "total_price",
        ]

        read_only_fields = fields


# ==========================================
# 2. PAYMENT ATTEMPT SERIALIZER
# ==========================================

class PaymentAttemptSerializer(serializers.ModelSerializer):

    class Meta:
        model = PaymentAttempt

        fields = [
            "id",
            "order",
            "amount",
            "currency",
            "razorpay_order_id",
            "razorpay_payment_id",
            "status",
            "failure_reason",
            "created_at",
            "updated_at",
        ]

        read_only_fields = fields


class ReturnOrderItemDetailsSerializer(serializers.ModelSerializer):

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "product_name",
            "size",
            "color",
            "quantity",
            "price",
            "total_price",
        ]


class ReturnExchangeVariantDetailsSerializer(serializers.ModelSerializer):

    product_name = serializers.CharField(
        source="product.name",
        read_only=True,
    )

    color_name = serializers.CharField(
        source="color.name",
        read_only=True,
    )

    size_name = serializers.CharField(
        source="size.name",
        read_only=True,
    )

    current_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )

    class Meta:
        model = ProductVariant
        fields = [
            "id",
            "product",
            "product_name",
            "color_name",
            "size_name",
            "sku",
            "regular_price",
            "sale_price",
            "current_price",
            "stock",
        ]

# ==========================================
# 3. RETURN / EXCHANGE REQUEST SERIALIZER
# ==========================================


class ReturnOrderItemDetailsSerializer(serializers.ModelSerializer):

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "product_name",
            "size",
            "color",
            "quantity",
            "price",
            "total_price",
        ]


class ReturnExchangeVariantDetailsSerializer(serializers.ModelSerializer):

    product_name = serializers.CharField(
        source="product.name",
        read_only=True,
    )

    color_name = serializers.CharField(
        source="color.name",
        read_only=True,
    )

    size_name = serializers.CharField(
        source="size.name",
        read_only=True,
    )

    current_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )

    class Meta:
        model = ProductVariant
        fields = [
            "id",
            "product",
            "product_name",
            "color_name",
            "size_name",
            "sku",
            "regular_price",
            "sale_price",
            "current_price",
            "stock",
        ]


class ReturnRequestSerializer(serializers.ModelSerializer):

    # Nested order item details
    order_item_details = ReturnOrderItemDetailsSerializer(
        source="order_item",
        read_only=True,
    )

    # Exchange variant details
    exchange_variant_details = ReturnExchangeVariantDetailsSerializer(
        source="exchange_variant",
        read_only=True,
    )

    # Refund details
    refunds = serializers.SerializerMethodField()

    # Bank confirmation field - never stored
    confirm_account_number = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
    )

    # Bank account number - never exposed in response
    bank_account_number = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
    )

    reviewed_by_email = serializers.EmailField(
        source="reviewed_by.email",
        read_only=True,
        allow_null=True,
    )

    order_number = serializers.CharField(
        source="order.order_number",
        read_only=True,
    )

    order_status = serializers.CharField(
        source="order.status",
        read_only=True,
    )

    order_total = serializers.DecimalField(
        source="order.total_amount",
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )

    payment_method = serializers.CharField(
        source="order.payment_method",
        read_only=True,
    )

    customer_name = serializers.CharField(
        source="order.full_name",
        read_only=True,
    )

    customer_email = serializers.EmailField(
        source="user.email",
        read_only=True,
        allow_null=True,
    )

    customer_phone = serializers.CharField(
        source="order.phone_number",
        read_only=True,
    )

    class Meta:
        model = ReturnRequest

        fields = [
            "id",

            # Order information
            "order",
            "order_item",
            "order_item_details",
            "order_number",
            "order_status",
            "order_total",
            "payment_method",

            # Customer information
            "user",
            "customer_name",
            "customer_email",
            "customer_phone",

            # Refund / Exchange
            "request_type",
            "exchange_type",
            "exchange_variant",
            "exchange_variant_details",
            "refunds",

            # COD bank details
            "bank_account_holder",
            "bank_account_number",
            "confirm_account_number",
            "bank_name",
            "bank_ifsc",

            # Reason
            "reason",
            "description",

            # Admin information
            "status",
            "admin_note",
            "reviewed_by",
            "reviewed_by_email",
            "reviewed_at",

            # Timestamps
            "requested_at",
            "updated_at",
        ]

        read_only_fields = [
            "id",
            "order",
            "order_number",
            "order_status",
            "order_total",
            "payment_method",
            "user",
            "customer_name",
            "customer_email",
            "customer_phone",
            "status",
            "admin_note",
            "reviewed_by",
            "reviewed_by_email",
            "reviewed_at",
            "requested_at",
            "updated_at",
            "order_item_details",
            "exchange_variant_details",
            "refunds",
        ]

    # --------------------------------------
    # REFUND DETAILS
    # --------------------------------------

    def get_refunds(self, obj):

        return [
            {
                "id": refund.id,
                "amount": str(refund.amount),
                "refund_method": refund.refund_method,
                "status": refund.status,
                "manual_reference": refund.manual_reference,
                "created_at": refund.created_at,
                "updated_at": refund.updated_at,
            }
            for refund in obj.refunds.all()
        ]

    # --------------------------------------
    # REASON VALIDATION
    # --------------------------------------

    def validate_reason(self, value):

        valid_reasons = [
            choice[0]
            for choice in ReturnRequest.REASON_CHOICES
        ]

        if value not in valid_reasons:
            raise serializers.ValidationError(
                "Please select a valid return reason."
            )

        return value

    # --------------------------------------
    # MAIN VALIDATION
    # --------------------------------------

    def validate(self, attrs):

        request = self.context.get("request")
        user = request.user if request else None

        order_item = attrs.get(
            "order_item",
            getattr(self.instance, "order_item", None),
        )

        request_type = attrs.get(
            "request_type",
            getattr(self.instance, "request_type", None),
        )

        exchange_type = attrs.get(
            "exchange_type",
            getattr(self.instance, "exchange_type", None),
        )

        exchange_variant = attrs.get(
            "exchange_variant",
            getattr(self.instance, "exchange_variant", None),
        )

        reason = attrs.get(
            "reason",
            getattr(self.instance, "reason", None),
        )

        description = attrs.get(
            "description",
            getattr(self.instance, "description", "") or "",
        )

        # ORDER ITEM VALIDATION

        if not order_item:
            raise serializers.ValidationError({
                "order_item": "Please select an order item."
            })

        order = order_item.order

        if user and order.user_id != user.id:
            raise serializers.ValidationError({
                "order_item": (
                    "You cannot request a return for another customer's item."
                )
            })

        if order.status != "delivered":
            raise serializers.ValidationError({
                "order_item": (
                    "Return or exchange is available only for delivered orders."
                )
            })

        if not order.delivered_at:
            raise serializers.ValidationError({
                "order_item": (
                    "Delivery date is not recorded. Please contact support."
                )
            })

        # REQUEST TYPE VALIDATION

        if request_type not in ["refund", "exchange"]:
            raise serializers.ValidationError({
                "request_type": "Select either Refund or Exchange."
            })

        # REASON VALIDATION

        if not reason:
            raise serializers.ValidationError({
                "reason": "Please select a return reason."
            })

        if reason == "other" and not description.strip():
            raise serializers.ValidationError({
                "description": (
                    "Please describe the reason for selecting Other."
                )
            })

        # EXCHANGE VALIDATION

        if request_type == "exchange":

            if not exchange_type:
                raise serializers.ValidationError({
                    "exchange_type": "Please select an exchange type."
                })

            if exchange_type not in [
                "same_product",
                "different_product",
            ]:
                raise serializers.ValidationError({
                    "exchange_type": "Invalid exchange type."
                })

            if not exchange_variant:
                raise serializers.ValidationError({
                    "exchange_variant": (
                        "Please select the exchange product variant."
                    )
                })

            original_product_id = order_item.product_id
            selected_product_id = exchange_variant.product_id

            if (
                exchange_type == "same_product"
                and selected_product_id != original_product_id
            ):
                raise serializers.ValidationError({
                    "exchange_variant": (
                        "For same-product exchange, select a variant "
                        "of the original product."
                    )
                })

            if (
                exchange_type == "different_product"
                and selected_product_id == original_product_id
            ):
                raise serializers.ValidationError({
                    "exchange_variant": (
                        "For different-product exchange, "
                        "select a different product."
                    )
                })

            bank_fields = [
                "bank_account_holder",
                "bank_account_number",
                "bank_name",
                "bank_ifsc",
                "confirm_account_number",
            ]

            for field in bank_fields:

                value = attrs.get(field, "")

                if value:
                    raise serializers.ValidationError({
                        field: (
                            "Bank details are not required for exchange requests."
                        )
                    })

            attrs.pop("confirm_account_number", None)

        # REFUND VALIDATION

        if request_type == "refund":

            if exchange_type or exchange_variant:
                raise serializers.ValidationError({
                    "exchange_type": (
                        "Exchange details are not allowed for refund requests."
                    )
                })

            payment_method = order.payment_method

            if payment_method == "cod":

                holder = attrs.get(
                    "bank_account_holder", ""
                ).strip()

                account_number = attrs.get(
                    "bank_account_number", ""
                ).strip()

                confirm_number = attrs.get(
                    "confirm_account_number", ""
                ).strip()

                bank_name = attrs.get(
                    "bank_name", ""
                ).strip()

                ifsc = attrs.get(
                    "bank_ifsc", ""
                ).strip().upper()

                required_fields = {
                    "bank_account_holder": holder,
                    "bank_account_number": account_number,
                    "confirm_account_number": confirm_number,
                    "bank_name": bank_name,
                    "bank_ifsc": ifsc,
                }

                errors = {}

                for field, value in required_fields.items():

                    if not value:
                        errors[field] = (
                            "This field is required for COD refunds."
                        )

                if errors:
                    raise serializers.ValidationError(errors)

                if not account_number.isdigit():
                    raise serializers.ValidationError({
                        "bank_account_number": (
                            "Account number must contain digits only."
                        )
                    })

                if not 9 <= len(account_number) <= 18:
                    raise serializers.ValidationError({
                        "bank_account_number": (
                            "Enter a valid account number."
                        )
                    })

                if account_number != confirm_number:
                    raise serializers.ValidationError({
                        "confirm_account_number": (
                            "Account numbers do not match."
                        )
                    })

                if not re.fullmatch(
                    r"[A-Z]{4}0[A-Z0-9]{6}",
                    ifsc,
                ):
                    raise serializers.ValidationError({
                        "bank_ifsc": "Enter a valid IFSC code."
                    })

                attrs["bank_account_holder"] = holder
                attrs["bank_account_number"] = account_number
                attrs["bank_name"] = bank_name
                attrs["bank_ifsc"] = ifsc

            elif payment_method == "razorpay":

                bank_fields = [
                    "bank_account_holder",
                    "bank_account_number",
                    "bank_name",
                    "bank_ifsc",
                    "confirm_account_number",
                ]

                for field in bank_fields:

                    value = attrs.get(field, "")

                    if value:
                        raise serializers.ValidationError({
                            field: (
                                "Bank details are not required for Razorpay refunds."
                            )
                        })

            else:
                raise serializers.ValidationError({
                    "request_type": "Unsupported payment method."
                })

            # Confirmation must never be saved
            attrs.pop("confirm_account_number", None)

        return attrs

    # --------------------------------------
    # CREATE RETURN REQUEST
    # --------------------------------------

    def create(self, validated_data):

        request = self.context.get("request")

        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError(
                "Authenticated user is required."
            )

        order_item = validated_data.pop("order_item")

        validated_data.pop(
            "confirm_account_number",
            None,
        )

        validated_data.pop("order", None)
        validated_data.pop("user", None)

        return ReturnRequest.objects.create(
            order=order_item.order,
            order_item=order_item,
            user=request.user,
            **validated_data,
        )

    # --------------------------------------
    # REASON VALIDATION
    # --------------------------------------

    def validate_reason(self, value):

        valid_reasons = [
            choice[0]
            for choice in ReturnRequest.REASON_CHOICES
        ]

        if value not in valid_reasons:
            raise serializers.ValidationError(
                "Please select a valid return reason."
            )

        return value

    # --------------------------------------
    # MAIN VALIDATION
    # --------------------------------------

    def validate(self, attrs):

        request = self.context.get("request")
        user = request.user if request else None

        order_item = attrs.get(
            "order_item",
            getattr(self.instance, "order_item", None),
        )

        request_type = attrs.get(
            "request_type",
            getattr(self.instance, "request_type", None),
        )

        exchange_type = attrs.get(
            "exchange_type",
            getattr(self.instance, "exchange_type", None),
        )

        exchange_variant = attrs.get(
            "exchange_variant",
            getattr(self.instance, "exchange_variant", None),
        )

        reason = attrs.get(
            "reason",
            getattr(self.instance, "reason", None),
        )

        description = attrs.get(
            "description",
            getattr(self.instance, "description", "") or "",
        )

        # ----------------------------------
        # ORDER ITEM VALIDATION
        # ----------------------------------

        if not order_item:
            raise serializers.ValidationError({
                "order_item": "Please select an order item."
            })

        order = order_item.order

        if user and order.user_id != user.id:
            raise serializers.ValidationError({
                "order_item": "You cannot request a return for another customer's item."
            })

        if order.status != "delivered":
            raise serializers.ValidationError({
                "order_item": "Return or exchange is available only for delivered orders."
            })

        if not order.delivered_at:
            raise serializers.ValidationError({
                "order_item": "Delivery date is not recorded. Please contact support."
            })

        # ----------------------------------
        # REQUEST TYPE VALIDATION
        # ----------------------------------

        if request_type not in ["refund", "exchange"]:
            raise serializers.ValidationError({
                "request_type": "Select either Refund or Exchange."
            })

        # ----------------------------------
        # REASON VALIDATION
        # ----------------------------------

        if not reason:
            raise serializers.ValidationError({
                "reason": "Please select a return reason."
            })

        if reason == "other" and not description.strip():
            raise serializers.ValidationError({
                "description": "Please describe the reason for selecting Other."
            })

        # ----------------------------------
        # EXCHANGE VALIDATION
        # ----------------------------------

        if request_type == "exchange":

            if not exchange_type:
                raise serializers.ValidationError({
                    "exchange_type": "Please select an exchange type."
                })

            if exchange_type not in [
                "same_product",
                "different_product",
            ]:
                raise serializers.ValidationError({
                    "exchange_type": "Invalid exchange type."
                })

            if not exchange_variant:
                raise serializers.ValidationError({
                    "exchange_variant": "Please select the exchange product variant."
                })

            original_product_id = order_item.product_id
            selected_product_id = exchange_variant.product_id

            if (
                exchange_type == "same_product"
                and selected_product_id != original_product_id
            ):
                raise serializers.ValidationError({
                    "exchange_variant": "For same-product exchange, select a variant of the original product."
                })

            if (
                exchange_type == "different_product"
                and selected_product_id == original_product_id
            ):
                raise serializers.ValidationError({
                    "exchange_variant": "For different-product exchange, select a different product."
                })

            bank_fields = [
                "bank_account_holder",
                "bank_account_number",
                "bank_name",
                "bank_ifsc",
                "confirm_account_number",
            ]

            for field in bank_fields:
                value = attrs.get(field, "")

                if value:
                    raise serializers.ValidationError({
                        field: "Bank details are not required for exchange requests."
                    })

            # Do not allow unused exchange fields in refund requests.
            attrs.pop("confirm_account_number", None)

        # ----------------------------------
        # REFUND VALIDATION
        # ----------------------------------

        if request_type == "refund":

            if exchange_type or exchange_variant:
                raise serializers.ValidationError({
                    "exchange_type": "Exchange details are not allowed for refund requests."
                })

            payment_method = order.payment_method

            if payment_method == "cod":

                holder = attrs.get(
                    "bank_account_holder", ""
                ).strip()

                account_number = attrs.get(
                    "bank_account_number", ""
                ).strip()

                confirm_number = attrs.get(
                    "confirm_account_number", ""
                ).strip()

                bank_name = attrs.get(
                    "bank_name", ""
                ).strip()

                ifsc = attrs.get(
                    "bank_ifsc", ""
                ).strip().upper()

                required_fields = {
                    "bank_account_holder": holder,
                    "bank_account_number": account_number,
                    "confirm_account_number": confirm_number,
                    "bank_name": bank_name,
                    "bank_ifsc": ifsc,
                }

                errors = {}

                for field, value in required_fields.items():

                    if not value:
                        errors[field] = (
                            "This field is required for COD refunds."
                        )

                if errors:
                    raise serializers.ValidationError(errors)

                if not account_number.isdigit():
                    raise serializers.ValidationError({
                        "bank_account_number": "Account number must contain digits only."
                    })

                if not 9 <= len(account_number) <= 18:
                    raise serializers.ValidationError({
                        "bank_account_number": "Enter a valid account number."
                    })

                if account_number != confirm_number:
                    raise serializers.ValidationError({
                        "confirm_account_number": "Account numbers do not match."
                    })

                if not re.fullmatch(
                    r"[A-Z]{4}0[A-Z0-9]{6}",
                    ifsc,
                ):
                    raise serializers.ValidationError({
                        "bank_ifsc": "Enter a valid IFSC code."
                    })

                attrs["bank_account_holder"] = holder
                attrs["bank_account_number"] = account_number
                attrs["bank_name"] = bank_name
                attrs["bank_ifsc"] = ifsc

            elif payment_method == "razorpay":

                bank_fields = [
                    "bank_account_holder",
                    "bank_account_number",
                    "bank_name",
                    "bank_ifsc",
                    "confirm_account_number",
                ]

                for field in bank_fields:

                    value = attrs.get(field, "")

                    if value:
                        raise serializers.ValidationError({
                            field: "Bank details are not required for Razorpay refunds."
                        })

            else:
                raise serializers.ValidationError({
                    "request_type": "Unsupported payment method."
                })

            # Confirmation must never be saved.
            attrs.pop("confirm_account_number", None)

        return attrs

    # --------------------------------------
    # CREATE RETURN REQUEST
    # --------------------------------------

    def create(self, validated_data):

        request = self.context.get("request")

        if not request or not request.user.is_authenticated:
            raise serializers.ValidationError(
                "Authenticated user is required."
            )

        order_item = validated_data.pop("order_item")

        validated_data.pop(
            "confirm_account_number",
            None,
        )

        validated_data.pop("order", None)
        validated_data.pop("user", None)

        return ReturnRequest.objects.create(
            order=order_item.order,
            order_item=order_item,
            user=request.user,
            **validated_data,
        )


# ==========================================
# 4. ORDER STATUS HISTORY SERIALIZER
# ==========================================

class OrderStatusHistorySerializer(serializers.ModelSerializer):

    changed_by_email = serializers.EmailField(
        source="changed_by.email",
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = OrderStatusHistory

        fields = [
            "id",
            "order",
            "status",
            "description",
            "changed_by",
            "changed_by_email",
            "created_at",
        ]

        read_only_fields = fields


# ==========================================
# 5. REFUND SERIALIZER
# ==========================================

class RefundSerializer(serializers.ModelSerializer):

    class Meta:
        model = Refund

        fields = [
            "id",
            "order",
            "return_request",
            "payment_attempt",
            "initiated_by",
            "refund_method",
            "manual_reference",
            "amount",
            "razorpay_refund_id",
            "status",
            "reason",
            "failure_reason",
            "created_at",
            "updated_at",
        ]

        read_only_fields = fields


# ==========================================
# 6. MAIN ORDER SERIALIZER
# ==========================================

class OrderSerializer(serializers.ModelSerializer):

    items = OrderItemSerializer(
        many=True,
        read_only=True,
    )

    payment_attempts = PaymentAttemptSerializer(
        many=True,
        read_only=True,
    )

    return_requests = ReturnRequestSerializer(
        many=True,
        read_only=True,
    )

    status_history = OrderStatusHistorySerializer(
        many=True,
        read_only=True,
    )

    refunds = RefundSerializer(
        many=True,
        read_only=True,
    )

    class Meta:
        model = Order

        fields = [
            "id",
            "user",
            "order_number",

            # Shipping details
            "full_name",
            "phone_number",
            "address",
            "city",
            "state",
            "pincode",

            # Price details
            "subtotal",
            "shipping_charge",
            "tax_amount",
            "total_amount",

            # Payment details
            "payment_method",
            "payment_status",

            # Order status
            "status",
            "cancellation_reason",
            "cancelled_at",
            "delivered_at",
            "expected_delivery_date",

            # Related information
            "items",
            "payment_attempts",
            "return_requests",
            "status_history",
            "refunds",

            # Timestamps
            "created_at",
            "updated_at",
        ]

        read_only_fields = fields
