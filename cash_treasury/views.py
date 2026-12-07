import hashlib
import json
from decimal import Decimal
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.utils import timezone
try:
    from tenants.models import Tenant
except Exception:
    Tenant = None
from .models import (
    TreasuryDrawerState,
    KhataPartyAccount,
    KhataPassbookEntry,
    TreasuryVoucher,
    PdcChequeEntry,
    ShopNoticeBanner,
)

DEFAULT_DENOMS = {"500": 28, "200": 20, "100": 9, "50": 24, "20": 4, "10": 5, "5": 1, "2": 43, "1": 64}


def _sanitize_slug(raw):
    s = (raw or "").strip().lower().replace("https://", "").replace("http://", "")
    s = s.split(".kosisko.com")[0].split("/")[0].split(":")[0].strip()
    if not s or s in {"www", "api", "admin", "mail", "app", "kosisko", "kosisko.com", "workspace", "__none__", "localhost", "127.0.0.1"}:
        return ""
    if not re.match(r"^[a-z0-9-]+$", s):
        return ""
    return s


def _resolve_tenant(request):
    host = request.get_host().split(":")[0].lower()
    candidate = ""
    if "." in host and not host.startswith("www.") and not host.startswith("kosisko."):
        candidate = _sanitize_slug(host.split(".")[0])
    if not candidate:
        candidate = _sanitize_slug(request.headers.get("X-Tenant-Subdomain", ""))
    if not candidate:
        candidate = _sanitize_slug(request.COOKIES.get("kosisko_active_tenant", ""))
    if not candidate:
        candidate = _sanitize_slug(request.GET.get("tenant", ""))
    return candidate or "isolated_root"




def _check_tenant_access(request, tenant_slug):
    if Tenant is None or not tenant_slug or tenant_slug == "isolated_root":
        return None
    t_obj = Tenant.objects.filter(subdomain=tenant_slug).first()
    if t_obj and t_obj.owner_id:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return JsonResponse({"error": "Authentication required for tenant workspace."}, status=401)
        if not (user.is_superuser or t_obj.owner_id == user.id):
            return JsonResponse({"error": "Tenant access denied: cross-tenant isolation enforced."}, status=403)
    return None

def _seed_defaults_if_empty(tenant_slug, branch_code):
    drawer, created = TreasuryDrawerState.objects.get_or_create(
        tenant_slug=tenant_slug,
        branch_code=branch_code,
        defaults={"opening_balance": Decimal("20385.00"), "denominations": dict(DEFAULT_DENOMS)},
    )
    if not KhataPartyAccount.objects.filter(tenant_slug=tenant_slug).exists():
        p1 = KhataPartyAccount.objects.create(
            tenant_slug=tenant_slug, mobile_or_code="9826044120", party_name="Arpit Chandrol",
            principal_balance=Decimal("10050.00"), accrued_interest=Decimal("150.00"),
            credit_rate_monthly=Decimal("0.75"), debit_rate_monthly=Decimal("1.50"),
            credit_limit=Decimal("25000.00"), trust_score=98,
            promise_date="No Due (VIP Depositor)", emi_plan="Advance Depositor", loyalty_points=240
        )
        KhataPassbookEntry.objects.create(
            party=p1, timestamp_label="15-Nov-2026 • 11:10:05 AM",
            description="Advance Deposit for Future Goods",
            credit_amount=Decimal("10000.00"), debit_amount=Decimal("0.00"), running_balance=Decimal("10000.00")
        )
        KhataPartyAccount.objects.create(
            tenant_slug=tenant_slug, mobile_or_code="9425118822", party_name="Suresh Kumar (Wholesale)",
            principal_balance=Decimal("-4200.00"), accrued_interest=Decimal("-140.00"),
            credit_rate_monthly=Decimal("0.50"), debit_rate_monthly=Decimal("1.50"),
            credit_limit=Decimal("10000.00"), trust_score=76,
            promise_date="Today Scheduled", emi_plan="₹ 1,400 / week", loyalty_points=145
        )
    if not ShopNoticeBanner.objects.filter(tenant_slug=tenant_slug).exists():
        ShopNoticeBanner.objects.create(
            tenant_slug=tenant_slug, sort_order=1,
            title='"Your Service, Our Commitment"',
            body="1. All valued customers are requested to collect a computerized GST invoice at the counter. Any remaining balance is safely credited with monthly interest to your registered mobile number."
        )
        ShopNoticeBanner.objects.create(
            tenant_slug=tenant_slug, sort_order=2,
            title="Advance Deposit Bonus Interest & Split UPI QR",
            body="2. Earn monthly bonus interest on Advance Deposits and enjoy instant Cash + UPI QR Split Payment on every bill."
        )
    return drawer


@csrf_exempt
def treasury_state_api(request):
    tenant = _resolve_tenant(request)
    denied = _check_tenant_access(request, tenant)
    if denied:
        return denied
    branch = request.GET.get("branch", "HQ-001")
    drawer = _seed_defaults_if_empty(tenant, branch)

    if request.method == "GET":
        vouchers = [
            {
                "id": v.voucher_no,
                "db_id": v.id,
                "fy": v.financial_year,
                "subCode": v.sub_code,
                "date": str(v.voucher_date),
                "time": v.exact_time,
                "code": v.party_code,
                "name": v.party_name,
                "type": v.tx_type,
                "payMode": v.pay_mode,
                "posBill": v.pos_bill_no,
                "amount": float(v.total_amount),
                "cashPart": float(v.cash_portion),
                "upiPart": float(v.upi_portion),
                "utr": v.utr_number,
                "serialNote": v.serial_log,
                "khataNote": v.khata_note,
                "staff": v.staff_actor,
                "hash": v.audit_hash,
                "inNotes": v.in_notes,
                "outNotes": v.out_notes,
            }
            for v in TreasuryVoucher.objects.filter(tenant_slug=tenant, branch_code=branch).order_by("-id")[:250]
        ]
        parties = [
            {
                "mobile": p.mobile_or_code,
                "name": p.party_name,
                "principal": float(p.principal_balance),
                "accruedInterest": float(p.accrued_interest),
                "creditRateMonthly": float(p.credit_rate_monthly),
                "debitRateMonthly": float(p.debit_rate_monthly),
                "creditLimit": float(p.credit_limit),
                "trustScore": p.trust_score,
                "publicSig": _compute_passbook_token(tenant, p.mobile_or_code),
                "promiseDate": p.promise_date,
                "emiPlan": p.emi_plan,
                "loyaltyPoints": p.loyalty_points,
                "passbook": [
                    {
                        "date": e.timestamp_label,
                        "desc": e.description,
                        "cr": float(e.credit_amount),
                        "dr": float(e.debit_amount),
                        "bal": float(e.running_balance),
                    }
                    for e in p.entries.all().order_by("-id")[:30]
                ],
            }
            for p in KhataPartyAccount.objects.filter(tenant_slug=tenant)
        ]
        cheques = [
            {
                "db_id": c.id,
                "id": c.cheque_no,
                "bank": c.bank_name,
                "party": c.party_name,
                "dueDate": c.clearing_date,
                "amount": float(c.amount),
                "status": c.status,
            }
            for c in PdcChequeEntry.objects.filter(tenant_slug=tenant).order_by("-id")
        ]
        notices = [
            {"id": n.id, "title": n.title, "body": n.body, "image": n.image_url}
            for n in ShopNoticeBanner.objects.filter(tenant_slug=tenant).order_by("sort_order", "id")
        ]
        return JsonResponse({
            "ok": True,
            "tenant": tenant,
            "branch": branch,
            "opening": float(drawer.opening_balance),
            "drawerNotes": drawer.denominations,
            "vouchers": vouchers,
            "parties": parties,
            "cheques": cheques,
            "notices": notices,
        })

    if request.method == "POST":
        data = json.loads(request.body.decode("utf-8") or "{}")
        action = data.get("action", "create_voucher")

        if action == "create_voucher":
            v_no = data.get("voucher_no") or f"FY26-27/{TreasuryVoucher.objects.filter(tenant_slug=tenant, branch_code=branch).count() + 1:04d}"
            raw_sig = f"{tenant}:{branch}:{v_no}:{data.get('amount', 0)}:{timezone.now().isoformat()}"
            audit_hash = "SHA#" + hashlib.sha256(raw_sig.encode()).hexdigest()[:6].upper()
            in_notes = data.get("inNotes") or {}
            out_notes = data.get("outNotes") or {}

            v = TreasuryVoucher.objects.create(
                tenant_slug=tenant,
                branch_code=branch,
                voucher_no=v_no,
                financial_year=data.get("fy", "2026-27"),
                sub_code=str(data.get("subCode", "1")),
                voucher_date=data.get("date") or timezone.localdate(),
                exact_time=data.get("time") or timezone.localtime().strftime("%I:%M:%S %p"),
                party_code=data.get("code", "WALK-IN"),
                party_name=data.get("name", "Walk-In Customer"),
                tx_type=data.get("type", "Cash Receipt"),
                pay_mode=data.get("payMode", "Physical Cash"),
                pos_bill_no=data.get("posBill", ""),
                total_amount=Decimal(str(data.get("amount", 0))),
                cash_portion=Decimal(str(data.get("cashPart", 0))),
                upi_portion=Decimal(str(data.get("upiPart", 0))),
                utr_number=data.get("utr", ""),
                serial_log=data.get("serialNote", ""),
                khata_note=data.get("khataNote", ""),
                staff_actor=data.get("staff", "Owner"),
                audit_hash=audit_hash,
                in_notes=in_notes,
                out_notes=out_notes,
            )

            # Update live physical drawer denominations
            denoms = dict(drawer.denominations or DEFAULT_DENOMS)
            for k in ["500", "200", "100", "50", "20", "10", "5", "2", "1"]:
                cur = int(denoms.get(k, 0))
                add_n = int(in_notes.get(k, 0) or 0)
                sub_n = int(out_notes.get(k, 0) or 0)
                denoms[k] = max(0, cur + add_n - sub_n)
            drawer.denominations = denoms
            drawer.save()

            # Update Customer Khata if applicable
            khata_delta = Decimal(str(data.get("khataDelta", 0)))
            code = data.get("code", "WALK-IN")
            if code and code != "WALK-IN":
                party_obj, _ = KhataPartyAccount.objects.get_or_create(
                    tenant_slug=tenant,
                    mobile_or_code=code,
                    defaults={"party_name": data.get("name", code)},
                )
                if khata_delta != 0:
                    party_obj.principal_balance += khata_delta
                    # Auto Trust Score Engine: reward timely deposits, adjust if credit limit breached
                    if khata_delta > 0:
                        party_obj.trust_score = min(100, int(party_obj.trust_score or 80) + 2)
                    elif party_obj.principal_balance < 0 and party_obj.credit_limit > 0:
                        if abs(party_obj.principal_balance) > party_obj.credit_limit:
                            party_obj.trust_score = max(25, int(party_obj.trust_score or 80) - 5)
                    party_obj.save()
                    KhataPassbookEntry.objects.create(
                        party=party_obj,
                        timestamp_label=f"{v.voucher_date} • {v.exact_time}",
                        description=data.get("khataNote") or f"Voucher {v_no}",
                        credit_amount=khata_delta if khata_delta > 0 else Decimal("0.00"),
                        debit_amount=abs(khata_delta) if khata_delta < 0 else Decimal("0.00"),
                        running_balance=party_obj.principal_balance + party_obj.accrued_interest,
                    )

            return JsonResponse({"ok": True, "voucher_no": v.voucher_no, "audit_hash": audit_hash})

        if action == "post_interest_cycle":
            for p in KhataPartyAccount.objects.filter(tenant_slug=tenant):
                if p.principal_balance > 0 and p.credit_rate_monthly > 0:
                    amt = (p.principal_balance * p.credit_rate_monthly / Decimal("100")).quantize(Decimal("0.01"))
                    p.accrued_interest += amt
                    p.save()
                    KhataPassbookEntry.objects.create(
                        party=p,
                        timestamp_label=timezone.localtime().strftime("%d-%b-%Y • %I:%M:%S %p"),
                        description=f"Monthly Credit Interest @ {p.credit_rate_monthly}%",
                        credit_amount=amt, debit_amount=Decimal("0.00"),
                        running_balance=p.principal_balance + p.accrued_interest,
                    )
                elif p.principal_balance < 0 and p.debit_rate_monthly > 0:
                    amt = (abs(p.principal_balance) * p.debit_rate_monthly / Decimal("100")).quantize(Decimal("0.01"))
                    p.accrued_interest -= amt
                    p.save()
                    KhataPassbookEntry.objects.create(
                        party=p,
                        timestamp_label=timezone.localtime().strftime("%d-%b-%Y • %I:%M:%S %p"),
                        description=f"Monthly Overdue Udhaar Interest @ {p.debit_rate_monthly}%",
                        credit_amount=Decimal("0.00"), debit_amount=amt,
                        running_balance=p.principal_balance + p.accrued_interest,
                    )
            return JsonResponse({"ok": True})

        if action == "save_notice":
            nid = data.get("id")
            if nid:
                ShopNoticeBanner.objects.filter(id=nid, tenant_slug=tenant).update(
                    title=data.get("title", "Notice"),
                    body=data.get("body", ""),
                    image_url=data.get("image", ""),
                )
            else:
                ShopNoticeBanner.objects.create(
                    tenant_slug=tenant,
                    title=data.get("title", "Notice"),
                    body=data.get("body", ""),
                    image_url=data.get("image", ""),
                )
            return JsonResponse({"ok": True})

        if action == "post_party_interest":
            code_or_mob = (data.get("mobile") or "").strip()
            days = max(1, int(data.get("days") or 30))
            p = KhataPartyAccount.objects.filter(tenant_slug=tenant, mobile_or_code=code_or_mob).first()
            if not p:
                return JsonResponse({"ok": False, "error": "Party not found"}, status=404)
            custom_amt = data.get("amount")
            if custom_amt is not None and Decimal(str(custom_amt)) > 0:
                amt = Decimal(str(custom_amt)).quantize(Decimal("0.01"))
            else:
                rate = p.credit_rate_monthly if p.principal_balance >= 0 else p.debit_rate_monthly
                amt = (abs(p.principal_balance) * rate * Decimal(str(days)) / Decimal("3000")).quantize(Decimal("0.01"))
            if amt <= 0:
                return JsonResponse({"ok": False, "error": "Zero interest calculated"}, status=400)
            if p.principal_balance >= 0:
                p.accrued_interest += amt
                p.save()
                KhataPassbookEntry.objects.create(
                    party=p,
                    timestamp_label=timezone.localtime().strftime("%d-%b-%Y • %I:%M:%S %p"),
                    description=f"Credit Interest ({days} Days @ {p.credit_rate_monthly}%/mo)",
                    credit_amount=amt,
                    debit_amount=Decimal("0.00"),
                    running_balance=p.principal_balance + p.accrued_interest,
                )
            else:
                p.accrued_interest -= amt
                p.save()
                KhataPassbookEntry.objects.create(
                    party=p,
                    timestamp_label=timezone.localtime().strftime("%d-%b-%Y • %I:%M:%S %p"),
                    description=f"Udhaar Interest ({days} Days @ {p.debit_rate_monthly}%/mo)",
                    credit_amount=Decimal("0.00"),
                    debit_amount=amt,
                    running_balance=p.principal_balance + p.accrued_interest,
                )
            return JsonResponse({"ok": True, "posted_amount": float(amt)})

        if action == "update_promise_date":
            code_or_mob = (data.get("mobile") or "").strip()
            new_promise = (data.get("promiseDate") or "Regular").strip()
            KhataPartyAccount.objects.filter(tenant_slug=tenant, mobile_or_code=code_or_mob).update(promise_date=new_promise)
            return JsonResponse({"ok": True})

        if action == "close_day_zreport":
            if data.get("role") not in ("OWNER", "MANAGER"):
                return JsonResponse({"ok": False, "error": "Only Owner or Manager can close the daily cash drawer."}, status=403)
            closing_cash = Decimal(str(data.get("actualDrawerCash", 0))).quantize(Decimal("0.01"))
            notes_snap = data.get("drawerNotes") or drawer.denominations
            drawer.opening_balance = closing_cash
            drawer.denominations = notes_snap
            drawer.save()
            z_sig = hashlib.sha256(f"ZREPORT:{tenant}:{branch}:{closing_cash}:{timezone.now().isoformat()}".encode()).hexdigest()[:10].upper()
            return JsonResponse({
                "ok": True,
                "z_hash": f"Z-{z_sig}",
                "new_opening": float(drawer.opening_balance),
                "closed_at": timezone.localtime().strftime("%d-%b-%Y %I:%M %p"),
            })

        if action == "add_pdc_cheque":
            chq = PdcChequeEntry.objects.create(
                tenant_slug=tenant,
                cheque_no=(data.get("cheque_no") or "").strip(),
                bank_name=(data.get("bank_name") or "").strip(),
                party_name=(data.get("party_name") or "").strip(),
                clearing_date=(data.get("clearing_date") or "").strip(),
                amount=Decimal(str(data.get("amount") or 0)).quantize(Decimal("0.01")),
                status=data.get("status") or "PDC Vault",
            )
            return JsonResponse({"ok": True, "id": chq.id})

        if action == "update_pdc_status":
            cid = data.get("db_id")
            new_st = (data.get("status") or "Cleared").strip()
            PdcChequeEntry.objects.filter(tenant_slug=tenant, id=cid).update(status=new_st)
            return JsonResponse({"ok": True})

        if action == "update_party_terms":
            code_or_mob = (data.get("mobile") or "").strip()
            p = KhataPartyAccount.objects.filter(tenant_slug=tenant, mobile_or_code=code_or_mob).first()
            if not p:
                return JsonResponse({"ok": False, "error": "Party account not found."}, status=404)
            if data.get("creditLimit") is not None:
                p.credit_limit = Decimal(str(data.get("creditLimit"))).quantize(Decimal("0.01"))
            if data.get("creditRateMonthly") is not None:
                p.credit_rate_monthly = Decimal(str(data.get("creditRateMonthly"))).quantize(Decimal("0.01"))
            if data.get("debitRateMonthly") is not None:
                p.debit_rate_monthly = Decimal(str(data.get("debitRateMonthly"))).quantize(Decimal("0.01"))
            if data.get("promiseDate") is not None:
                p.promise_date = str(data.get("promiseDate")).strip() or "Regular"
            p.save()
            return JsonResponse({"ok": True})

        if action == "delete_voucher":
            if data.get("role") != "OWNER":
                return JsonResponse({"ok": False, "error": "Only Owner can delete vouchers"}, status=403)
            TreasuryVoucher.objects.filter(tenant_slug=tenant, branch_code=branch, voucher_no=data.get("voucher_no")).delete()
            return JsonResponse({"ok": True})

    return JsonResponse({"ok": False, "error": "Unsupported method"}, status=405)


def _compute_passbook_token(tenant_slug, mobile_or_code):
    raw = f"KOSISKO_PB_V1::{tenant_slug}::{mobile_or_code}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:16]


def public_live_passbook_api(request):
    """Read-only customer self-service passbook & shop notices endpoint."""
    tenant = _sanitize_slug(request.GET.get("t", "")) or "isolated_root"
    code = (request.GET.get("c") or "").strip()
    sig = (request.GET.get("sig") or "").strip()
    if not code or not sig:
        return JsonResponse({"ok": False, "error": "Invalid or incomplete passbook link."}, status=400)
    expected_sig = _compute_passbook_token(tenant, code)
    if sig != expected_sig:
        return JsonResponse({"ok": False, "error": "Unauthorized or tampered passbook link."}, status=403)

    party = KhataPartyAccount.objects.filter(tenant_slug=tenant, mobile_or_code=code).first()
    if not party:
        return JsonResponse({"ok": False, "error": "Customer ledger account not found."}, status=404)

    firm_name = tenant.capitalize() + " Enterprises" if tenant != "isolated_root" else "Kosisko Enterprise"
    if Tenant is not None and tenant != "isolated_root":
        t_obj = Tenant.objects.filter(subdomain=tenant).first()
        if t_obj and getattr(t_obj, "name", ""):
            firm_name = t_obj.name

    notices = [
        {"title": n.title, "body": n.body, "image": n.image_url}
        for n in ShopNoticeBanner.objects.filter(tenant_slug=tenant).order_by("sort_order", "id")
    ]
    entries = [
        {
            "date": e.timestamp_label,
            "desc": e.description,
            "cr": float(e.credit_amount),
            "dr": float(e.debit_amount),
            "bal": float(e.running_balance),
        }
        for e in party.entries.all().order_by("-id")[:50]
    ]
    return JsonResponse({
        "ok": True,
        "firmName": firm_name,
        "party": {
            "name": party.party_name,
            "mobile": party.mobile_or_code,
            "principal": float(party.principal_balance),
            "accruedInterest": float(party.accrued_interest),
            "netBalance": float(party.principal_balance + party.accrued_interest),
            "creditRateMonthly": float(party.credit_rate_monthly),
            "debitRateMonthly": float(party.debit_rate_monthly),
            "trustScore": party.trust_score,
            "promiseDate": party.promise_date,
            "loyaltyPoints": party.loyalty_points,
        },
        "entries": entries,
        "notices": notices,
    })
