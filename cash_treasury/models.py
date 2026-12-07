from django.db import models
from django.utils import timezone


class TreasuryDrawerState(models.Model):
    """Per-tenant, per-branch live cash drawer state & ₹500..₹1 denomination stock."""
    tenant_slug = models.CharField(max_length=100, db_index=True, default="ratan")
    branch_code = models.CharField(max_length=32, db_index=True, default="HQ-001")
    opening_balance = models.DecimalField(max_digits=14, decimal_places=2, default=20385.00)
    denominations = models.JSONField(default=dict)  # e.g. {"500": 28, "200": 20, ...}
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("tenant_slug", "branch_code")

    def __str__(self):
        return f"{self.tenant_slug} [{self.branch_code}]"


class KhataPartyAccount(models.Model):
    """Continuous multi-year customer/supplier ledger with dual-rate interest & trust score."""
    tenant_slug = models.CharField(max_length=100, db_index=True, default="ratan")
    mobile_or_code = models.CharField(max_length=64, db_index=True)
    party_name = models.CharField(max_length=160)
    principal_balance = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)  # +Credit Advance, -Udhaar Due
    accrued_interest = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)
    credit_rate_monthly = models.DecimalField(max_digits=5, decimal_places=2, default=0.75)
    debit_rate_monthly = models.DecimalField(max_digits=5, decimal_places=2, default=1.50)
    credit_limit = models.DecimalField(max_digits=14, decimal_places=2, default=15000.00)
    trust_score = models.IntegerField(default=85)
    promise_date = models.CharField(max_length=64, blank=True, default="Regular")
    emi_plan = models.CharField(max_length=120, blank=True, default="Standard Account")
    loyalty_points = models.IntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("tenant_slug", "mobile_or_code")


class KhataPassbookEntry(models.Model):
    party = models.ForeignKey(KhataPartyAccount, on_delete=models.CASCADE, related_name="entries")
    timestamp_label = models.CharField(max_length=64)
    description = models.CharField(max_length=255)
    credit_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)
    debit_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)
    running_balance = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)
    created_at = models.DateTimeField(auto_now_add=True)


class TreasuryVoucher(models.Model):
    """Immutable hash-locked cash, split-pay (Cash + UPI), and auto-khata voucher."""
    tenant_slug = models.CharField(max_length=100, db_index=True, default="ratan")
    branch_code = models.CharField(max_length=32, db_index=True, default="HQ-001")
    voucher_no = models.CharField(max_length=40, db_index=True)
    financial_year = models.CharField(max_length=16, default="2026-27")
    sub_code = models.CharField(max_length=24, default="1")
    voucher_date = models.DateField(default=timezone.localdate)
    exact_time = models.CharField(max_length=24)
    party_code = models.CharField(max_length=64, default="WALK-IN")
    party_name = models.CharField(max_length=160)
    tx_type = models.CharField(max_length=48, default="Cash Receipt")
    pay_mode = models.CharField(max_length=48, default="Physical Cash")
    pos_bill_no = models.CharField(max_length=64, blank=True, default="")
    total_amount = models.DecimalField(max_digits=14, decimal_places=2)
    cash_portion = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)
    upi_portion = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)
    utr_number = models.CharField(max_length=80, blank=True, default="")
    serial_log = models.CharField(max_length=120, blank=True, default="")
    khata_note = models.CharField(max_length=255, blank=True, default="")
    staff_actor = models.CharField(max_length=100, default="Owner")
    audit_hash = models.CharField(max_length=32)
    in_notes = models.JSONField(default=dict)
    out_notes = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)


class PdcChequeEntry(models.Model):
    tenant_slug = models.CharField(max_length=100, db_index=True, default="ratan")
    cheque_no = models.CharField(max_length=40)
    bank_name = models.CharField(max_length=100)
    party_name = models.CharField(max_length=160)
    clearing_date = models.CharField(max_length=32)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    status = models.CharField(max_length=40, default="PDC Vault")


class ShopNoticeBanner(models.Model):
    tenant_slug = models.CharField(max_length=100, db_index=True, default="ratan")
    title = models.CharField(max_length=160)
    body = models.TextField()
    image_url = models.TextField(blank=True, default="")
    sort_order = models.IntegerField(default=1)
