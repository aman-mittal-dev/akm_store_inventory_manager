from __future__ import annotations
import logging
import uuid
from datetime import datetime, timezone
from typing import Any
import stripe
from sqlalchemy.orm import Session
from app.core.config import settings
from app.models.user import User

logger = logging.getLogger(__name__)

APP_PLANS = frozenset({"monthly", "quarterly", "six_month", "annual"})

# Catalog prices in INR (ex-GST). Checkout charges these + 18% GST via Stripe.
PLAN_PRICES_INR: dict[str, int] = {
    "monthly": 999,       # 1 month
    "quarterly": 2699,    # 3 months
    "six_month": 5199,    # 6 months
    "annual": 9999,       # 12 months
}

PLAN_INTERVAL_MONTHS: dict[str, int] = {
    "monthly": 1,
    "quarterly": 3,
    "six_month": 6,
    "annual": 12,
}


def ensure_stripe_configured() -> None:
    if not settings.STRIPE_SECRET_KEY:
        raise RuntimeError("Stripe is not configured (missing STRIPE_SECRET_KEY)")


def configure_stripe() -> None:
    stripe.api_key = settings.STRIPE_SECRET_KEY


def catalog_base_amount_inr(plan: str, custom_months: int | None = None) -> int:
    """Return catalog base INR for a plan.

    ``custom_months`` is ignored for current fixed plans. It remains only so
    legacy Stripe subscriptions with ``app_plan=custom`` can still resolve an
    approximate amount from metadata when listing billing history.
    """
    if plan in PLAN_PRICES_INR:
        return PLAN_PRICES_INR[plan]

    # Legacy custom subscriptions (no longer sold)
    if plan == "custom":
        n = max(1, min(int(custom_months or 1), 60))
        return int(PLAN_PRICES_INR["monthly"] * n)

    raise ValueError(f"Unknown plan {plan!r}")

def total_inr_with_gst(base_inr: int) -> int:
    return int(round(base_inr * 1.18))


def rupees_to_paise_inr(rupees: int) -> int:
    return int(rupees) * 100


def normalize_stripe_to_app_status(stripe_status: str) -> str:
    s = (stripe_status or "").strip()
    if s == "trialing":
        return "trial"
    if s == "active":
        return "active"
    if s in ("canceled", "cancelled"):
        return "cancelled"
    if s in ("past_due", "unpaid", "incomplete", "incomplete_expired"):
        return "expired"
    return "expired"


def _stripe_ts_to_aware_utc(ts: int | None) -> datetime | None:
    if not ts:
        return None
    return datetime.fromtimestamp(int(ts), tz=timezone.utc)


def _get(sub: Any, key: str, default: Any = None) -> Any:
    if isinstance(sub, dict):
        return sub.get(key, default)
    return getattr(sub, key, default)


def _meta_dict(sub: Any) -> dict[str, Any]:
    meta = _get(sub, "metadata") or {}
    if isinstance(meta, dict):
        return dict(meta)
    try:
        return dict(meta)
    except Exception:
        return {}


def _iter_subscription_items(sub: Any) -> list[Any]:
    items = _get(sub, "items")
    if items is None:
        return []
    data = _get(items, "data")
    if data is None and isinstance(items, dict):
        data = items.get("data")
    if not data:
        return []
    try:
        return list(data)
    except TypeError:
        return []


def _stripe_subscription_period_bounds(sub: Any) -> tuple[int | None, int | None]:
    """Return (period_start_ts, period_end_ts).

    Newer Stripe API versions removed top-level ``current_period_*`` on
    Subscription; those fields live on each SubscriptionItem instead.
    """
    start_ts = _get(sub, "current_period_start")
    end_ts = _get(sub, "current_period_end")
    if start_ts and end_ts:
        return int(start_ts), int(end_ts)

    item_starts: list[int] = []
    item_ends: list[int] = []
    for item in _iter_subscription_items(sub):
        s = _get(item, "current_period_start")
        e = _get(item, "current_period_end")
        if s:
            item_starts.append(int(s))
        if e:
            item_ends.append(int(e))

    if item_starts and not start_ts:
        start_ts = min(item_starts)
    if item_ends and not end_ts:
        # Earliest item end = when current access period finishes for single-item subs
        end_ts = min(item_ends)

    if not start_ts:
        start_ts = _get(sub, "start_date") or _get(sub, "created")
    if not end_ts:
        end_ts = _get(sub, "cancel_at") or _get(sub, "ended_at") or _get(sub, "canceled_at")

    return (int(start_ts) if start_ts else None, int(end_ts) if end_ts else None)


def _parse_custom_months(meta: dict[str, Any]) -> int | None:
    raw = meta.get("custom_months")
    if raw in (None, "", False):
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def apply_stripe_subscription_to_user(user: User, sub: Any) -> None:
    meta = _meta_dict(sub)
    plan = str(meta.get("app_plan") or user.subscription_plan or "monthly")
    # Keep legacy "custom" on the user record for history; map unknown → monthly
    if plan not in APP_PLANS and plan != "custom":
        plan = "monthly"

    custom_m = _parse_custom_months(meta) if plan == "custom" else None

    amt_raw = meta.get("amount_inr_base")
    if amt_raw not in (None, "", False):
        try:
            amount_inr = int(amt_raw)
        except (TypeError, ValueError):
            amount_inr = catalog_base_amount_inr(plan, custom_m)
    else:
        amount_inr = catalog_base_amount_inr(plan, custom_m)

    stripe_status = str(_get(sub, "status") or "")
    status = normalize_stripe_to_app_status(stripe_status)

    sub_id = _get(sub, "id")
    if sub_id:
        user.stripe_subscription_id = str(sub_id)

    cust = _get(sub, "customer")
    if cust and not user.stripe_customer_id:
        user.stripe_customer_id = str(cust)

    user.subscription_status = status
    user.subscription_plan = plan
    period_start_ts, period_end_ts = _stripe_subscription_period_bounds(sub)
    # Keep original subscription start for display; period_end drives access expiry
    start_ts = _get(sub, "start_date") or period_start_ts or _get(sub, "created")
    user.subscription_start_at = _stripe_ts_to_aware_utc(start_ts)
    user.subscription_current_period_end = _stripe_ts_to_aware_utc(period_end_ts)
    user.subscription_cancel_at_period_end = bool(_get(sub, "cancel_at_period_end") or False)
    user.subscription_amount_inr = amount_inr
    user.subscription_custom_months = custom_m


def sync_user_from_stripe_subscription_id(db: Session, user: User, subscription_id: str) -> None:
    configure_stripe()
    # Expand items so period bounds are available on newer Stripe API versions
    sub = stripe.Subscription.retrieve(subscription_id, expand=["items.data"])
    apply_stripe_subscription_to_user(user, sub)
    cid = _get(sub, "customer")
    if cid and not user.stripe_customer_id:
        user.stripe_customer_id = str(cid)
    db.add(user)


def refresh_user_subscription_from_stripe(db: Session, user: User) -> User:
    """Re-pull the current Stripe subscription onto the user row (no-op if none)."""
    if not user.stripe_subscription_id:
        return user
    try:
        ensure_stripe_configured()
        sync_user_from_stripe_subscription_id(db, user, str(user.stripe_subscription_id))
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        logger.exception(
            "Failed to refresh subscription %s for user %s",
            user.stripe_subscription_id,
            user.id,
        )
    return user


def ensure_stripe_customer(db: Session, user: User) -> str:
    configure_stripe()
    if user.stripe_customer_id:
        return user.stripe_customer_id
    c = stripe.Customer.create(
        email=user.email,
        name=user.full_name,
        metadata={"user_id": str(user.id)},
    )
    user.stripe_customer_id = c.id
    db.add(user)
    db.commit()
    db.refresh(user)
    return str(c.id)


def _env_price_id_for_plan(plan: str) -> str | None:
    if plan == "monthly" and settings.STRIPE_PRICE_MONTHLY:
        return settings.STRIPE_PRICE_MONTHLY
    if plan == "quarterly" and settings.STRIPE_PRICE_QUARTERLY:
        return settings.STRIPE_PRICE_QUARTERLY
    if plan == "six_month" and settings.STRIPE_PRICE_SIX_MONTH:
        return settings.STRIPE_PRICE_SIX_MONTH
    if plan == "annual" and settings.STRIPE_PRICE_ANNUAL:
        return settings.STRIPE_PRICE_ANNUAL
    return None


def _line_item_for_plan(plan: str) -> dict[str, Any]:
    env_price = _env_price_id_for_plan(plan)
    if env_price:
        return {"price": env_price, "quantity": 1}

    if plan not in PLAN_PRICES_INR:
        raise ValueError(f"Unknown plan {plan!r}")

    base = catalog_base_amount_inr(plan)
    inclusive = total_inr_with_gst(base)
    paise = rupees_to_paise_inr(inclusive)
    months = PLAN_INTERVAL_MONTHS[plan]
    name = _plan_label(plan)

    return {
        "price_data": {
            "currency": "inr",
            "product_data": {"name": name},
            "unit_amount": paise,
            "recurring": {"interval": "month", "interval_count": months},
        },
        "quantity": 1,
    }


def create_checkout_session_url(db: Session, user: User, plan: str) -> str:
    ensure_stripe_configured()
    configure_stripe()

    if plan not in APP_PLANS:
        raise ValueError(f"Invalid plan {plan!r}")

    base = catalog_base_amount_inr(plan)
    cust_id = ensure_stripe_customer(db, user)

    meta = {
        "user_id": str(user.id),
        "app_plan": plan,
        "amount_inr_base": str(base),
    }

    base_fe = settings.FRONTEND_BASE_URL.rstrip("/")
    success_url = f"{base_fe}/checkout/success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{base_fe}/checkout?canceled=1"

    session = stripe.checkout.Session.create(
        mode="subscription",
        customer=cust_id,
        client_reference_id=str(user.id),
        line_items=[_line_item_for_plan(plan)],
        success_url=success_url,
        cancel_url=cancel_url,
        subscription_data={"metadata": dict(meta)},
        metadata=dict(meta),
        allow_promotion_codes=True,
    )
    url = getattr(session, "url", None)
    if not url:
        raise RuntimeError("Stripe did not return a checkout URL")
    return str(url)


def create_billing_portal_url(db: Session, user: User) -> str:
    ensure_stripe_configured()
    configure_stripe()
    if not user.stripe_customer_id:
        ensure_stripe_customer(db, user)
    session = stripe.billing_portal.Session.create(
        customer=str(user.stripe_customer_id),
        return_url=f"{settings.FRONTEND_BASE_URL.rstrip('/')}/account",
    )
    u = getattr(session, "url", None)
    if not u:
        raise RuntimeError("Stripe did not return a portal URL")
    return str(u)


def verify_checkout_session_for_user(db: Session, user: User, session_id: str) -> None:
    configure_stripe()
    sess = stripe.checkout.Session.retrieve(session_id, expand=["subscription"])
    if getattr(sess, "payment_status", None) != "paid":
        raise ValueError("Checkout session is not paid yet")

    ref = getattr(sess, "client_reference_id", None) or _meta_dict(sess).get("user_id")
    if not ref or str(ref) != str(user.id):
        raise PermissionError("This checkout session does not belong to your account")

    sub = getattr(sess, "subscription", None)
    sub_id: str | None
    if isinstance(sub, dict):
        sub_id = sub.get("id")
    elif sub is not None:
        sub_id = getattr(sub, "id", None)
    else:
        sub_id = None
    if not sub_id:
        raise ValueError("No subscription is attached to this checkout session")

    sync_user_from_stripe_subscription_id(db, user, str(sub_id))


def _resolve_user_for_subscription_event(db: Session, obj: dict[str, Any]) -> User | None:
    cust_id = obj.get("customer")
    if cust_id:
        u = db.query(User).filter(User.stripe_customer_id == str(cust_id)).first()
        if u:
            return u
    meta = obj.get("metadata") or {}
    uid = meta.get("user_id")
    if uid:
        try:
            uu = uuid.UUID(str(uid))
        except ValueError:
            uu = None
        if uu:
            u = db.query(User).filter(User.id == uu).first()
            if u:
                return u
    sub_id = obj.get("id")
    if sub_id:
        return db.query(User).filter(User.stripe_subscription_id == str(sub_id)).first()
    return None


def _as_dict(obj: Any) -> dict[str, Any]:
    if obj is None:
        return {}
    if isinstance(obj, dict):
        return obj
    to = getattr(obj, "to_dict", None)
    if callable(to):
        return to()
    try:
        return dict(obj)
    except Exception:
        return {}


def _plan_label(plan: str, custom_months: int | None = None) -> str:
    if plan == "monthly":
        return "Monthly Plan"
    if plan == "quarterly":
        return "Quarterly Plan"
    if plan == "six_month":
        return "6-Month Plan"
    if plan == "annual":
        return "Annual Plan"
    if plan == "custom":
        n = custom_months or 1
        return f"Custom {n}-Month Plan (legacy)"
    return "Subscription"


def _serialize_subscription_history_item(sub: Any) -> dict[str, Any]:
    meta = _meta_dict(sub)
    plan = str(meta.get("app_plan") or "monthly")
    if plan not in APP_PLANS and plan != "custom":
        plan = "monthly"
    custom_m = _parse_custom_months(meta) if plan == "custom" else None

    amt_raw = meta.get("amount_inr_base")
    if amt_raw not in (None, "", False):
        try:
            amount_inr = int(amt_raw)
        except (TypeError, ValueError):
            amount_inr = catalog_base_amount_inr(plan, custom_m)
    else:
        amount_inr = catalog_base_amount_inr(plan, custom_m)

    stripe_status = str(_get(sub, "status") or "")
    status = normalize_stripe_to_app_status(stripe_status)

    ended_ts = _get(sub, "ended_at") or _get(sub, "canceled_at")
    period_start_ts, period_end_ts = _stripe_subscription_period_bounds(sub)
    start_ts = period_start_ts or _get(sub, "start_date") or _get(sub, "created")
    period_end_ts = period_end_ts or ended_ts

    start_at = _stripe_ts_to_aware_utc(start_ts)
    end_at = _stripe_ts_to_aware_utc(period_end_ts)
    ended_at = _stripe_ts_to_aware_utc(ended_ts)

    return {
        "id": str(_get(sub, "id") or ""),
        "status": status,
        "stripe_status": stripe_status,
        "plan": plan,
        "plan_label": _plan_label(plan, custom_m),
        "custom_months": custom_m,
        "amount_inr": amount_inr,
        "start_at": start_at.isoformat() if start_at else None,
        "current_period_end": end_at.isoformat() if end_at else None,
        "ended_at": ended_at.isoformat() if ended_at else None,
        "cancel_at_period_end": bool(_get(sub, "cancel_at_period_end") or False),
    }


def _serialize_invoice_history_item(inv: Any) -> dict[str, Any]:
    amount_paid_paise = int(_get(inv, "amount_paid") or 0)
    amount_due_paise = int(_get(inv, "amount_due") or 0)
    total_paise = int(_get(inv, "total") or amount_paid_paise or amount_due_paise)
    currency = str(_get(inv, "currency") or "inr").upper()

    created = _stripe_ts_to_aware_utc(_get(inv, "created"))
    period_start = _stripe_ts_to_aware_utc(_get(inv, "period_start"))
    period_end = _stripe_ts_to_aware_utc(_get(inv, "period_end"))

    sub_ref = _get(inv, "subscription")
    if isinstance(sub_ref, dict):
        subscription_id = sub_ref.get("id")
    else:
        subscription_id = str(sub_ref) if sub_ref else None

    status = str(_get(inv, "status") or "unknown")
    number = _get(inv, "number")
    description = _get(inv, "description") or _get(inv, "billing_reason") or "Subscription payment"

    return {
        "id": str(_get(inv, "id") or ""),
        "number": str(number) if number else None,
        "status": status,
        "description": str(description),
        "amount_inr": int(round(total_paise / 100)) if currency == "INR" else int(round(total_paise / 100)),
        "currency": currency,
        "created_at": created.isoformat() if created else None,
        "period_start": period_start.isoformat() if period_start else None,
        "period_end": period_end.isoformat() if period_end else None,
        "hosted_invoice_url": _get(inv, "hosted_invoice_url") or None,
        "invoice_pdf": _get(inv, "invoice_pdf") or None,
        "subscription_id": subscription_id,
    }


def list_billing_history(user: User, *, limit: int = 50) -> dict[str, list[dict[str, Any]]]:
    """Return past Stripe subscriptions and invoices for the user's customer.

    Does not create a Stripe customer if one is missing — returns empty lists.
    """
    ensure_stripe_configured()
    configure_stripe()

    if not user.stripe_customer_id:
        return {"subscriptions": [], "invoices": []}

    lim = max(1, min(int(limit or 50), 100))
    customer_id = str(user.stripe_customer_id)

    subs_raw = stripe.Subscription.list(
        customer=customer_id,
        status="all",
        limit=lim,
    )
    invoices_raw = stripe.Invoice.list(
        customer=customer_id,
        limit=lim,
    )

    subscriptions = [_serialize_subscription_history_item(s) for s in (subs_raw.data or [])]
    invoices = [_serialize_invoice_history_item(i) for i in (invoices_raw.data or [])]

    return {"subscriptions": subscriptions, "invoices": invoices}


def handle_webhook_event(db: Session, event: Any) -> None:
    configure_stripe()
    if hasattr(event, "to_dict"):
        event = event.to_dict()
    elif not isinstance(event, dict):
        try:
            event = dict(event)
        except Exception:
            event = {}

    etype = event.get("type")
    raw_obj = (event.get("data") or {}).get("object")
    obj = _as_dict(raw_obj)

    if etype == "checkout.session.completed":
        if obj.get("mode") != "subscription":
            return
        sub_id = obj.get("subscription")
        if not sub_id:
            return
        uid = obj.get("client_reference_id") or (obj.get("metadata") or {}).get("user_id")
        if not uid:
            logger.warning("checkout.session.completed missing user reference")
            return
        try:
            uu = uuid.UUID(str(uid))
        except ValueError:
            logger.warning("checkout.session.completed invalid user id %s", uid)
            return
        user = db.query(User).filter(User.id == uu).first()
        if not user:
            logger.warning("checkout.session.completed unknown user %s", uid)
            return
        sync_user_from_stripe_subscription_id(db, user, str(sub_id))
        return

    if etype in ("customer.subscription.updated", "customer.subscription.deleted"):
        user = _resolve_user_for_subscription_event(db, obj)
        if not user:
            logger.warning("subscription event: user not found type=%s", etype)
            return
        sub_id = obj.get("id")
        if not sub_id:
            return
        if etype == "customer.subscription.deleted":
            apply_stripe_subscription_to_user(user, obj)
            user.subscription_status = "cancelled"
            ended = obj.get("ended_at") or obj.get("canceled_at")
            if ended:
                user.subscription_current_period_end = _stripe_ts_to_aware_utc(int(ended))
            db.add(user)
            return
        sync_user_from_stripe_subscription_id(db, user, str(sub_id))
        return

    if etype == "invoice.payment_failed":
        sub_id = obj.get("subscription")
        if not sub_id:
            return
        user = db.query(User).filter(User.stripe_subscription_id == str(sub_id)).first()
        if user:
            user.subscription_status = "expired"
            db.add(user)
