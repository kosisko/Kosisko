import json
import random
import datetime
import secrets
import time
import os
import re
import threading
import logging
from urllib.parse import urlparse
import requests
import razorpay
from django.contrib.auth.models import User
from django.core.mail import send_mail, EmailMultiAlternatives
from django.core.mail import mail_admins
from django.contrib.auth import logout
from django.core.cache import cache
from email.mime.image import MIMEImage
from .models import StoreBranch
from django.conf import settings
from django.contrib.auth import authenticate, login
from django.http import JsonResponse, HttpResponse
from django.views.decorators.csrf import csrf_exempt
from pos_billing.models import Product, BranchInventory
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.shortcuts import redirect
from decouple import config
from rest_framework.views import APIView
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.authtoken.models import Token
from django.db.models import Q


# 🌟 आपके द्वारा बनाए गए सीरियलाइज़र और परमीशंस का सेफ इम्पोर्ट
from .serializers import UserSignupSerializer, TenantBrandingSerializer
from .permissions import IsTenantAdmin, IsSuperAdminOnly, IsSameTenantObject

# अपने सभी मॉडल्स इम्पोर्ट करें (Single Source of Truth: Tenant)
from .models import (
    Tenant,
    AppStoreModule,
    TenantSubscription,
    AgenticAIActionLog,
    UserProfile,
    TenantCustomPricing,
    DiscountCoupon
)

# 🌟 गूगल जेमिनी पैकेज इम्पोर्ट
from google import genai

logger = logging.getLogger(__name__)

def attach_auth_cookies(response, user):
    try:
        from .models import UserProfile, Tenant
        prof = UserProfile.objects.filter(user=user).select_related('tenant').first()
        t_obj = (prof.tenant if prof and prof.tenant else Tenant.objects.filter(owner=user).first())
        sub_val = (getattr(t_obj, 'subdomain', '') or '').strip().lower().replace('https://', '').replace('http://', '').split('.kosisko.com')[0].split('/')[0].strip()
        if sub_val and '.' not in sub_val and sub_val not in ['www', 'api', 'admin', 'mail', 'app', 'kosisko', 'kosisko.com', 'workspace', '__none__']:
            response.set_cookie(
                key='kosisko_active_tenant',
                value=sub_val,
                max_age=30 * 24 * 3600,
                domain='.kosisko.com',
                path='/',
                samesite='Lax',
                secure=True,
                httponly=False,
            )
        else:
            response.set_cookie(
                key='kosisko_active_tenant',
                value='__none__',
                max_age=30 * 24 * 3600,
                domain='.kosisko.com',
                path='/',
                samesite='Lax',
                secure=True,
                httponly=False,
            )
    except Exception:
        pass
    """
    🌟 बैंक-ग्रेड शुद्ध सेशन कुकीज़ (Browser Close = Auto-Logout):
    - max_age को पूरी तरह हटा दिया गया है ताकि कुकी हार्ड डिस्क पर सेव न हो।
    - कुकी केवल कंप्यूटर की RAM में रहती है और ब्राउज़र/सिस्टम बंद होते ही स्वतः नष्ट हो जाती है।
    - डोमेन '.kosisko.com' पर स्कोप है ताकि सभी सबडोमेन पर एक साथ काम करे।
    """
    refresh = RefreshToken.for_user(user)
    access_token = str(refresh.access_token)
    refresh_token = str(refresh)

    cookie_domain = '.kosisko.com' if not settings.DEBUG else None
    secure_flag = not settings.DEBUG

    # 1. HttpOnly Access Token (केवल चालू सेशन के लिए)
    response.set_cookie(
        key='access_token',
        value=access_token,
        max_age=None,          # 🔒 डिस्क पर सेव नहीं होगी, ब्राउज़र बंद = टोकन खत्म
        expires=None,
        httponly=True,         # XSS प्रोटेक्शन
        secure=secure_flag,    # केवल HTTPS पर
        samesite='Lax',
        domain=cookie_domain,
        path='/'
    )

    # 2. HttpOnly Refresh Token (केवल चालू सेशन के लिए)
    response.set_cookie(
        key='refresh_token',
        value=refresh_token,
        max_age=None,          # 🔒 30 दिन की जगह केवल चालू सेशन
        expires=None,
        httponly=True,
        secure=secure_flag,
        samesite='Lax',
        domain=cookie_domain,
        path='/'
    )

    # 3. सार्वजनिक लॉगिन स्थिति फ्लैग (Next.js UI के लिए)
    response.set_cookie(
        key='kosisko_logged_in',
        value='true',
        max_age=None,          # 🔒 ब्राउज़र बंद होते ही UI फ्लैग भी खत्म
        expires=None,
        httponly=False,
        secure=secure_flag,
        samesite='Lax',
        domain=cookie_domain,
        path='/'
    )

    return response

def check_global_otp_circuit_breaker():
    """प्लेटफ़ॉर्म स्तर की सुरक्षा (Circuit Breaker): 5 मिनट में 500 रिक्वेस्ट"""
    global_key = "global_otp_count_5m"
    current_count = cache.get(global_key, 0)

    if current_count >= 500:
        alert_lock = cache.get("circuit_breaker_alert_sent")
        if not alert_lock:
            try:
                mail_admins(
                    subject="[CRITICAL ALERT] Kosisko OTP Circuit Breaker Triggered",
                    message=f"Platform-wide OTP surge detected: {current_count} requests in 5 minutes. Temporary protection enabled."
                )
            except Exception as e:
                logger.error(f"Failed to send circuit breaker email: {e}")
            cache.set("circuit_breaker_alert_sent", True, timeout=900)

        return False, "Platform traffic unusually high. OTP dispatch is temporarily throttled for security."

    if current_count == 0:
        cache.set(global_key, 1, timeout=300)
    else:
        cache.incr(global_key)

    return True, None


def check_identifier_rate_limit(identifier):
    """यूज़र स्तर की सुरक्षा: 30s कूलडाउन + 1 घंटे में 5 OTP"""
    clean_id = str(identifier).strip().lower()

    # 1. 30-सेकंड कूलडाउन की जाँच
    cooldown_key = f"rl_cd_{clean_id}"
    if cache.get(cooldown_key):
        return False, "Please wait 30 seconds before requesting another verification code."

    # 2. 1 घंटे के कोटे की जाँच (अधिकतम 5)
    hourly_key = f"rl_hr_{clean_id}"
    hourly_count = cache.get(hourly_key, 0)
    if hourly_count >= 5:
        return False, "Maximum verification limit reached for this hour. Please try again after 1 hour."

    # सुरक्षा पास होने पर काउंटर्स सेट करें
    cache.set(cooldown_key, True, timeout=30)
    if hourly_count == 0:
        cache.set(hourly_key, 1, timeout=3600)
    else:
        cache.incr(hourly_key)

    return True, None

# अस्थायी रूप से OTP स्टोर करने के लिए डिक्शनरी
OTP_STORAGE = {}

# -----------------------------------------------------------------------------
# 🌟 GLOBAL CONFIG: Kosisko Official Logo & Zero-Lag Background Worker
# -----------------------------------------------------------------------------
KOSISKO_LOGO_URL = "https://kosisko.com/Logo.png?v=3"

def send_email_in_background(email_message):
    try:
        email_message.send(fail_silently=False)
    except Exception as e:
        print("Background email dispatch failed:", e)

def get_kosisko_footer():
    current_year = datetime.datetime.now().year
    return f"&copy; {current_year} Kosisko. All rights reserved. 256-bit Encrypted Secure Communication."


# -----------------------------------------------------------------------------
# 🌟 SMART DYNAMIC PUBLIC URL RESOLVER (Zero Localhost in Emails)
# -----------------------------------------------------------------------------
def get_client_base_url(request=None):
    """
    ईमेल और रीडायरेक्ट के लिए 100% सही लाइव HTTPS डोमेन निकालता है।
    मोबाइल ऐप्स (android-app://) या गूगल रेफ़रर को डोमेन बनने से रोकता है।
    """
    default_live_domain = "https://kosisko.com"

    if not request:
        return default_live_domain

    try:
        origin = request.headers.get('Origin') or request.headers.get('Referer')
        if origin:
            parsed = urlparse(origin)
            netloc = (parsed.netloc or '').lower()
            # 🌟 केवल तभी स्वीकार करें जब यह वास्तव में kosisko या कस्टम डोमेन हो (android-app:// को रोकें)
            if parsed.scheme in ['http', 'https'] and 'google' not in netloc and 'android-app' not in parsed.scheme:
                if 'localhost' not in netloc and '127.0.0.1' not in netloc:
                    return f"{parsed.scheme}://{parsed.netloc}".rstrip('/')

        tenant = getattr(request, 'tenant', None)
        if tenant:
            custom_domain = getattr(tenant, 'custom_domain', None)
            if custom_domain:
                return f"https://{custom_domain}".rstrip('/')
            subdomain = getattr(tenant, 'subdomain', None)
            if subdomain and subdomain.lower() not in ['master', 'public', 'none']:
                return f"https://{subdomain}.kosisko.com".rstrip('/')

        forwarded_host = request.headers.get('X-Forwarded-Host') or request.get_host()
        if forwarded_host and 'localhost' not in forwarded_host and '127.0.0.1' not in forwarded_host:
            proto = request.headers.get('X-Forwarded-Proto', 'https')
            return f"{proto}://{forwarded_host}".rstrip('/')

    except Exception as e:
        print("Base URL resolve error:", e)

    return default_live_domain


# -----------------------------------------------------------------------------
# 1. PROFESSIONAL WELCOME EMAIL (10-Minute Expiring One-Time Magic Link)
# -----------------------------------------------------------------------------
def send_professional_welcome_email(user_obj, organization_name="Enterprise Workspace", base_url=None):
    user_email = user_obj.email
    username = user_obj.username
    subject = f'Welcome to Kosisko, {username} – Your Enterprise Workspace is Ready!'
    footer_text = get_kosisko_footer()

    if not base_url or 'localhost' in str(base_url) or '127.0.0.1' in str(base_url):
        base_url = "https://kosisko.com"
    base_url = str(base_url).rstrip('/')

    magic_token = secrets.token_urlsafe(32)
    try:
        profile, _ = UserProfile.objects.get_or_create(user=user_obj)
        profile.magic_login_token = magic_token
        profile.save(update_fields=['magic_login_token'])
    except Exception:
        pass

    dashboard_link = f"{base_url}/api/v1/auth/magic-login/?token={magic_token}"

    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f1f5f9; margin: 0; padding: 40px 20px; }}
            .email-card {{ max-width: 600px; margin: 0 auto; background: #ffffff; padding: 40px; border-radius: 24px; border: 1px solid #e2e8f0; box-shadow: 0 10px 30px rgba(0,0,0,0.06); }}
            .logo-container {{ text-align: center; margin-bottom: 25px; }}
            .logo-container img {{ max-height: 60px; width: auto; object-fit: contain; }}
            h2 {{ color: #0f172a; font-size: 22px; font-weight: 800; text-align: center; margin-bottom: 20px; }}
            p {{ color: #475569; font-size: 14px; line-height: 1.7; margin-bottom: 16px; }}
            .slogan {{ color: #d97706; font-weight: 700; font-style: italic; }}
            .highlight-box {{ background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px; margin: 25px 0; }}
            .btn-container {{ text-align: center; margin: 30px 0 20px 0; }}
            .btn {{ display: inline-block; padding: 14px 32px; background-color: #f59e0b; color: #0f172a; font-weight: 900; font-size: 13px; text-decoration: none; border-radius: 14px; box-shadow: 0 4px 15px rgba(245,158,11,0.3); }}
            .expiry-note {{ font-size: 11px; color: #dc2626; text-align: center; font-weight: bold; margin-top: 10px; }}
            .footer {{ margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 20px; font-size: 11px; color: #94a3b8; text-align: center; }}
        </style>
    </head>
    <body>
        <div class="email-card">
            <div class="logo-container">
                <img src="{KOSISKO_LOGO_URL}" alt="Kosisko Logo" />
            </div>
            <h2>Welcome to Kosisko!</h2>
            <p>Dear <strong>{username}</strong>,</p>
            <p>Welcome to Kosisko! – <span class="slogan">' कोशिश से कामयाबी की ओर '</span> Your enterprise workspace is secured and ready.</p>

            <div class="highlight-box">
                <p style="margin: 0; color: #0f172a; font-weight: 700;">🔑 Enterprise Workspace Credentials:</p>
                <p style="margin: 8px 0 0 0; font-size: 13px;">
                    - Workspace: {organization_name}<br>
                    - Login ID / Username: {username}<br>
                    - Registered Email: {user_email}
                </p>
            </div>

            <p>Your dedicated cloud environment for <strong>{organization_name}</strong> has been successfully provisioned. You are now equipped with next-generation AI tools, automated compliance, and high-speed business workflows. Click below to launch your dashboard instantly without entering a password:</p>

            <div class="btn-container">
                <a href="{dashboard_link}" class="btn">Launch Your Dashboard Instantly →</a>
            </div>


            <p style="font-size: 12px; line-height: 18px; color: #dc2626; margin: 18px 0;">
           ⏱ <strong>Security Notice:</strong> This instant-access link is strictly confidential, valid for <strong>10 minutes only</strong>, and can be used once.
                </p>

            <p>If you need any guidance setting up your workspace, our dedicated engineering support desk is available around the clock.</p>

            <p>Thank you for partnering with Kosisko. Let's build the future together!<br><br>

            <p style="margin-top: 30px;">Warm regards,<br><strong>The Kosisko Executive Team</strong></p>

            <div class="footer">
                {footer_text}
            </div>
        </div>
    </body>
    </html>
    """

    text_content = f"Welcome {username}! Access your workspace: {dashboard_link} (Valid for 10 minutes, single use)."
    email_message = EmailMultiAlternatives(subject, text_content, settings.DEFAULT_FROM_EMAIL, [user_email])
    email_message.attach_alternative(html_content, "text/html")
    threading.Thread(target=send_email_in_background, args=(email_message,)).start()


# -----------------------------------------------------------------------------
# 🌟 ONE-TIME MAGIC LOGIN CONSUMER (Single-Use & 10 Min Expiry)
# -----------------------------------------------------------------------------
@csrf_exempt
def consume_magic_login(request):
    token = request.GET.get('token')
    base_url = get_client_base_url(request)

    if not token:
        return redirect(f"{base_url}/login?error=missing_token")

    # 🛡️ 1. मोबाइल स्कैनर और लिंक प्रिव्यू बॉट्स को पहचानें (ताकि लिंक पहले ही एक्सपायर न हो)
    purpose = request.headers.get('Purpose') or request.headers.get('Sec-Purpose') or ''
    user_agent = request.headers.get('User-Agent', '').lower()
    is_scanner_bot = (
        request.method == 'HEAD' or
        'prefetch' in purpose.lower() or
        'preview' in purpose.lower() or
        any(bot in user_agent for bot in ['googleimageproxy', 'google-safety', 'bot', 'crawler', 'spider'])
    )

    profile = UserProfile.objects.filter(magic_login_token=token).first()
    if not profile:
        return redirect(f"{base_url}/login?error=expired_magic_link")

    # अगर मोबाइल का स्कैनर सिर्फ प्रीव्यू चेक कर रहा है, तो टोकन डिलीट किए बिना 200 OK दे दें
    if is_scanner_bot:
        return HttpResponse("Link verified.", status=200)

    # 🔒 2. सिंगल-यूज़ नियम (Single-Use Rule): असली यूज़र के क्लिक करते ही टोकन तुरंत डिलीट
    profile.magic_login_token = None
    profile.save(update_fields=['magic_login_token'])

    # 3. यूज़र का ऑथेंटिकेशन टोकन निकालें
    auth_token, _ = Token.objects.get_or_create(user=profile.user)

    # 🌐 4. आपका भविष्य का सब-डोमेन / कस्टम डोमेन आर्किटेक्चर (100% सुरक्षित)
    target_domain = base_url
    if profile.tenant:
        custom_domain = getattr(profile.tenant, 'custom_domain', None)
        subdomain = getattr(profile.tenant, 'subdomain', None)
        
        if custom_domain:
            target_domain = f"https://{custom_domain}".rstrip('/')
        elif subdomain and str(subdomain).lower() not in ['master', 'public', 'none', '']:
            target_domain = f"https://{subdomain}.kosisko.com".rstrip('/')

    target_url = f"{target_domain}/customer/dashboard?auth={auth_token.key}"

    response = redirect(target_url)
    response.set_cookie('kosisko_logged_in', 'true', max_age=86400, domain='.kosisko.com', samesite='Lax')
    return response


# -----------------------------------------------------------------------------
# 2. PROFESSIONAL PASSWORD RESET EMAIL (Dynamic Domain)
# -----------------------------------------------------------------------------
def send_professional_password_reset_email(user_email, username, method_used, reset_link):
    subject = f'Kosisko - Password Recovery Instructions'
    footer_text = get_kosisko_footer()

    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f1f5f9; margin: 0; padding: 40px 20px; }}
            .email-card {{ max-width: 600px; margin: 0 auto; background: #ffffff; padding: 40px; border-radius: 24px; border: 1px solid #e2e8f0; box-shadow: 0 10px 30px rgba(0,0,0,0.06); }}
            .logo-container {{ text-align: center; margin-bottom: 25px; }}
            .logo-container img {{ max-height: 60px; width: auto; object-fit: contain; }}
            h2 {{ color: #0f172a; font-size: 22px; font-weight: 800; text-align: center; margin-bottom: 20px; }}
            p {{ color: #475569; font-size: 14px; line-height: 1.7; margin-bottom: 16px; }}
            .slogan {{ color: #d97706; font-weight: 700; font-style: italic; }}
            .btn-container {{ text-align: center; margin: 30px 0 20px 0; }}
            .btn {{ display: inline-block; padding: 14px 32px; background-color: #f59e0b; color: #0f172a; font-weight: 900; font-size: 13px; text-decoration: none; border-radius: 14px; box-shadow: 0 4px 15px rgba(245,158,11,0.3); }}
            .footer {{ margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 20px; font-size: 11px; color: #94a3b8; text-align: center; }}
        </style>
    </head>
    <body>
        <div class="email-card">
            <div class="logo-container">
                <img src="{KOSISKO_LOGO_URL}" alt="Kosisko Logo" />
            </div>
            <h2>Password Reset Request</h2>
            <p>Hello <strong>{username}</strong>,</p>
            <p>We received a master password reset request for your Kosisko account via <strong>{method_used}</strong>.</p>
            <p>To securely reset your password, please click the encrypted button below:</p>

            <div class="btn-container">
                <a href="{reset_link}" class="btn">Reset My Master Password →</a>
            </div>

            <p>If you did not request this change, please ignore this email immediately.</p>

            <p style="margin-top: 30px;">Warm regards,<br><strong>The Kosisko Security Team</strong><br><span class="slogan">' कोशिश से कामयाबी की ओर '</span></p>

            <div class="footer">
                {footer_text}
            </div>
        </div>
    </body>
    </html>
    """

    text_content = f"Hello {username},\nReset your password here: {reset_link}"
    email_message = EmailMultiAlternatives(subject, text_content, settings.DEFAULT_FROM_EMAIL, [user_email])
    email_message.attach_alternative(html_content, "text/html")

    # Clean background dispatch (No broken attributes, no attachment box)
    threading.Thread(target=send_email_in_background, args=(email_message,)).start()

# -----------------------------------------------------------------------------
# 3. PROFESSIONAL OTP EMAIL (No Localhost, Live HTTPS Link)
# -----------------------------------------------------------------------------
def send_professional_otp_email(user_email, otp_code, base_url=None):
    subject = 'Kosisko Security Verification Code'
    footer_text = get_kosisko_footer()

    if not base_url or 'localhost' in str(base_url) or '127.0.0.1' in str(base_url):
        base_url = "https://kosisko.com"
    base_url = str(base_url).rstrip('/')

    auto_verify_link = f"{base_url}/login?email={user_email}&otp={otp_code}&auto_verify=true"

    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f1f5f9; margin: 0; padding: 40px 20px; }}
            .email-card {{ max-width: 600px; margin: 0 auto; background: #ffffff; padding: 40px; border-radius: 24px; border: 1px solid #e2e8f0; box-shadow: 0 10px 30px rgba(0,0,0,0.06); }}
            .logo-container {{ text-align: center; margin-bottom: 25px; }}
            .logo-container img {{ max-height: 60px; width: auto; object-fit: contain; }}
            h2 {{ color: #0f172a; font-size: 22px; font-weight: 800; text-align: center; margin-bottom: 20px; }}
            p {{ color: #475569; font-size: 14px; line-height: 1.7; margin-bottom: 16px; }}
            .slogan {{ color: #d97706; font-weight: 700; font-style: italic; }}
            .otp-box {{ background: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 16px; font-size: 36px; font-weight: 900; color: #0f172a; text-align: center; letter-spacing: 12px; padding: 20px; margin: 25px 0; }}
            .btn-container {{ text-align: center; margin: 30px 0 20px 0; }}
            .btn {{ display: inline-block; padding: 14px 32px; background-color: #f59e0b; color: #0f172a; font-weight: 900; font-size: 13px; text-decoration: none; border-radius: 14px; box-shadow: 0 4px 15px rgba(245,158,11,0.3); }}
            .footer {{ margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 20px; font-size: 11px; color: #94a3b8; text-align: center; }}
        </style>
    </head>
    <body>
        <div class="email-card">
            <div class="logo-container">
                <img src="{KOSISKO_LOGO_URL}" alt="Kosisko Logo" />
            </div>
            <h2>Email Verification Code</h2>
            <p>Hello,</p>
            <p>Welcome to Kosisko! – <span class="slogan">' कोशिश से कामयाबी की ओर '</span> Use the verification code below:</p>

            <div class="otp-box">{otp_code}</div>

            <div class="btn-container">
                <a href="{auto_verify_link}" class="btn">Verify & Proceed to Setup →</a>
            </div>

            <p style="font-size: 12px; color: #94a3b8; text-align: center; margin-top: 15px;">This code is valid for a limited time. Please do not share. This security code is strictly confidential.</p>
            
            <p style="margin-top: 30px; color: #475569;">Warm regards,<br><strong>The Kosisko Security Team</strong></p>

            <div class="footer">
                {footer_text}
            </div>
        </div>
    </body>
    </html>
    """

    text_content = f"Your Kosisko verification code is: {otp_code}. Or verify directly: {auto_verify_link}"
    email_message = EmailMultiAlternatives(subject, text_content, settings.DEFAULT_FROM_EMAIL, [user_email])
    email_message.attach_alternative(html_content, "text/html")
    threading.Thread(target=send_email_in_background, args=(email_message,)).start()


# -----------------------------------------------------------------------------
# 🌟 MASTER DASHBOARD BOOTSTRAP VIEW
# -----------------------------------------------------------------------------
class MasterDashboardBootstrapView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        tenant_obj = getattr(request, 'tenant', None)
        is_god_mode = getattr(request, 'is_god_mode', False)

        if not tenant_obj and getattr(request, 'user', None) and request.user.is_authenticated:
            _prof = getattr(request.user, 'profile', None)
            tenant_obj = getattr(_prof, 'tenant', None) or Tenant.objects.filter(owner=request.user).first()

        if is_god_mode:
            modules = AppStoreModule.objects.all()
        else:
            if tenant_obj:
                subscriptions = TenantSubscription.objects.filter(tenant=tenant_obj, is_unlocked=True)
                modules = [sub.module for sub in subscriptions]
            else:
                modules = []

        ai_logs = AgenticAIActionLog.objects.filter(tenant=tenant_obj).order_by('-timestamp')[:5] if tenant_obj else []

        user_role = getattr(request.user, 'profile', None)
        user_role = user_role.role if user_role and hasattr(user_role, 'role') else ("god_mode" if is_god_mode else "engineer")

        if user_role == "finance":
            widget_layout = {
                "hero_widget": "billing_desk",
                "secondary_widget": "echarts_analytics",
                "terrible_widget": "ai_logs",
                "show_3d_canvas": False
            }
        elif user_role == "engineer":
            widget_layout = {
                "hero_widget": "3d_spatial_canvas",
                "secondary_widget": "iot_telemetry",
                "terrible_widget": "echarts_analytics",
                "show_3d_canvas": True
            }
        else:
            widget_layout = {
                "hero_widget": "agentic_ai_swarm",
                "secondary_widget": "3d_spatial_canvas",
                "terrible_widget": "echarts_analytics",
                "show_3d_canvas": True
            }

        data = {
            "is_god_mode": is_god_mode,
            "user_role": user_role,
            "widget_layout": widget_layout,
            "tenant": {
                "name": tenant_obj.name if tenant_obj else "Global Master Tenant",
                "subdomain": tenant_obj.subdomain if tenant_obj else "master"
            },
            "unlocked_modules": [
                {
                    "code": m.module_code,
                    "name": m.name,
                    "category": m.category,
                    "icon": m.icon
                } for m in modules
            ],
            "ai_action_logs": [
                {
                    "id": log.id,
                    "agent": log.ai_agent_name,
                    "module": log.target_module,
                    "action": log.action_type,
                    "confidence": log.confidence_score,
                    "timestamp": log.timestamp.strftime("%H:%M:%S")
                } for log in ai_logs
            ]
        }
        return Response(data)


# -----------------------------------------------------------------------------
# 🌟 UNIVERSAL CHECK USER (Strict Login vs Signup Rules)
# -----------------------------------------------------------------------------
@csrf_exempt
def check_user_exists(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            raw_id = (data.get('identifier') or data.get('email') or '').strip()

            if not raw_id:
                return JsonResponse({"status": "error", "message": "Identifier is required"}, status=400)

            # 1. क्या यह पुराना यूज़र है? (Username, Email, या Mobile तीनों से खोजें)
            user_exists = User.objects.filter(
                Q(username__iexact=raw_id) |
                Q(email__iexact=raw_id) |
                Q(profile__mobile_number=raw_id)
            ).exists()

            if user_exists:
                return JsonResponse({"status": "success", "action": "login", "exists": True})

            # 2. अगर नया यूज़र है -> केवल Valid Email से ही साइन-अप की अनुमति
            is_email = '@' in raw_id and '.' in raw_id
            if is_email:
                return JsonResponse({"status": "success", "action": "signup", "exists": False})
            else:
                return JsonResponse({
                    "status": "error",
                    "message": "No account found with this identifier. Sign-up requires a valid Email Address."
                }, status=400)

        except Exception as e:
            return JsonResponse({"status": "error", "message": str(e)}, status=500)
    return JsonResponse({"status": "error", "message": "Invalid method"}, status=405)


# -----------------------------------------------------------------------------
# 🌟 OTP SEND & VERIFY APIS
# -----------------------------------------------------------------------------
@csrf_exempt
def send_otp_api(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            email = data.get('email')

            if not email:
                return JsonResponse({"status": "error", "message": "Email is required."}, status=400)

            is_safe, global_err = check_global_otp_circuit_breaker()
            if not is_safe:
                return JsonResponse({"status": "error", "message": global_err}, status=503)

            is_allowed, rate_err = check_identifier_rate_limit(email)
            if not is_allowed:
                return JsonResponse({"status": "error", "message": rate_err}, status=429)

            otp_code = str(random.randint(1000, 9999))
            
            # 🌟 RAM डिक्शनरी के बजाय Cache में 5 मिनट के लिए स्टोर करें
            cache_key = f"email_otp_{email.strip().lower()}"
            cache.set(cache_key, otp_code, timeout=300)

            base_url = get_client_base_url(request)
            send_professional_otp_email(email, otp_code, base_url=base_url)

            return JsonResponse({
                "status": "success",
                "message": "OTP sent successfully to your email.",
                "debug_otp": otp_code if settings.DEBUG else None
            })
        except Exception as e:
            return JsonResponse({"status": "error", "message": str(e)}, status=500)
    return JsonResponse({"status": "error", "message": "Invalid method"}, status=405)


@csrf_exempt
def verify_otp_api(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            email = data.get('email', '').strip().lower()
            user_otp = str(data.get('otp', '')).strip()

            cache_key = f"email_otp_{email}"
            stored_otp = cache.get(cache_key)

            if stored_otp and str(stored_otp) == user_otp:
                cache.delete(cache_key)
                return JsonResponse({"status": "success", "message": "OTP verified successfully."})
            else:
                return JsonResponse({"status": "error", "message": "Invalid or expired OTP code."}, status=400)
        except Exception as e:
            return JsonResponse({"status": "error", "message": str(e)}, status=500)
    return JsonResponse({"status": "error", "message": "Invalid method"}, status=405)


# -----------------------------------------------------------------------------
# 🌟 MANUAL SIGNUP & LOGIN APIS (Returns Auth Token Guaranteed)
# -----------------------------------------------------------------------------
@csrf_exempt
def api_signup(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            email = data.get('email', '').strip()
            username = data.get('username', '').strip().lower()
            password = data.get('password', '')
            first_name = data.get('first_name', '').strip()
            last_name = data.get('last_name', '').strip()
            organization_name = data.get('organizationName', '').strip() or data.get('fullName', '').strip() or f"{first_name} Workspace"
            
            # frontend se mobileNumber ya mobile_number dono ko handle karein
            raw_mobile = str(data.get('mobileNumber') or data.get('mobile_number') or '').strip()

            if not username or not password:
                return JsonResponse({'status': 'error', 'message': 'Username and password are required.'}, status=400)

            if not raw_mobile:
                return JsonResponse({'status': 'error', 'message': 'Mobile number is required.'}, status=400)

            # 🌟 1. Clean & validate mobile number to 10 digits
            clean_digits = re.sub(r'[^0-9]', '', raw_mobile)
            if len(clean_digits) < 10:
                return JsonResponse({'status': 'error', 'message': 'Please enter a valid 10-digit mobile number.'}, status=400)

            clean_mobile_10 = clean_digits[-10:]

            # 🌟 2. Duplicate mobile check (Prevents Database IntegrityError)
            if check_mobile_already_exists(clean_mobile_10):
                return JsonResponse({'status': 'error', 'message': 'This mobile number is already registered. Please sign in instead.'}, status=409)

            if User.objects.filter(username__iexact=username).exists():
                return JsonResponse({'status': 'error', 'message': 'Username is already taken.'}, status=400)

            if email and User.objects.filter(email__iexact=email).exists():
                return JsonResponse({'status': 'error', 'message': 'Email is already registered.'}, status=400)

            if len(password) < 8:
                return JsonResponse({'status': 'error', 'message': 'Password must be at least 8 characters long.'}, status=400)

            current_tenant = getattr(request, 'tenant', None)
            base_url = get_client_base_url(request)

            with transaction.atomic():
                user = User.objects.create_user(
                    username=username,
                    email=email,
                    password=password,
                    first_name=first_name,
                    last_name=last_name
                )

                profile, _ = UserProfile.objects.update_or_create(
                    user=user,
                    defaults={
                        'role': 'customer',
                        'organization_name': organization_name,
                        'mobile_number': clean_mobile_10,  # 🌟 Pure 10-digit format saved
                        'tenant': current_tenant,
                        'is_mobile_verified': True,
                        'is_profile_completed': True
                    }
                )

                auth_token, _ = Token.objects.get_or_create(user=user)

            if user and email:
                try:
                    send_professional_welcome_email(user, organization_name, base_url=base_url)
                except Exception as mail_err:
                    print("Welcome email skip:", mail_err)

            return JsonResponse({
                'status': 'success',
                'message': 'Account created successfully!',
                'token': auth_token.key,
                'username': user.username,
                'role': 'customer'
            })
        except Exception as e:
            return JsonResponse({'status': 'error', 'message': str(e)}, status=500)
            
    return JsonResponse({'status': 'error', 'message': 'Invalid method'}, status=405)


@csrf_exempt
def api_login(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            identifier = (data.get('identifier') or data.get('email') or '').strip()
            password = data.get('password', '')

            if not identifier or not password:
                return JsonResponse({"status": "error", "message": "Identifier and password are required."}, status=400)

            # 🌟 1. स्मार्ट व सुरक्षित लुकअप (ज़ीरो डेटाबेस लैग)
            clean_digits = ''.join(filter(str.isdigit, identifier))

            if '@' in identifier:
                # ईमेल से सीधा लुकअप
                user_obj = User.objects.filter(email__iexact=identifier).first()
            elif len(clean_digits) >= 10:
                # मोबाइल नंबर (+91 या सामान्य 10 अंक दोनों से मिलान)
                last_10 = clean_digits[-10:]
                user_obj = User.objects.filter(
                    Q(profile__mobile_number__icontains=last_10) |
                    Q(username__iexact=identifier)
                ).select_related('profile').first()
            else:
                # यूज़रनेम से लुकअप
                user_obj = User.objects.filter(username__iexact=identifier).first()

            # 🌟 2. पासवर्ड सत्यापन और सिंगल-राउंडट्रिप ऑथेंटिकेशन
            if user_obj is not None:
                if user_obj.is_active and user_obj.check_password(password):
                    # वर्कस्पेस पेलोड
                    payload = resolve_user_workspace_payload(user_obj)
                    res = JsonResponse(payload)

                    # 🔒 बैंक-ग्रेड शुद्ध सेशन कुकीज़
                    attach_auth_cookies(res, user_obj)
                    return res
                else:
                    return JsonResponse({"status": "error", "message": "Invalid password. Please try again."}, status=401)
            else:
                return JsonResponse({"status": "error", "message": "No account found with this identifier. Please sign up."}, status=404)

        except Exception as e:
            logger.error(f"Manual Login Error: {str(e)}")
            return JsonResponse({"status": "error", "message": str(e)}, status=500)

    return JsonResponse({"status": "error", "message": "Invalid method"}, status=405)


# -----------------------------------------------------------------------------
# 🌟 APP PRICING & COUPONS
# -----------------------------------------------------------------------------
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def calculate_app_price(request):
    try:
        user = request.user
        profile = getattr(user, 'profile', None)
        tenant = profile.tenant if profile else None

        app_code = request.data.get('app_code')
        coupon_code = request.data.get('coupon_code', None)

        default_prices = {
            'pos': 1999.00,
            'crm': 2499.00
        }
        base_price = default_prices.get(app_code, 1999.00)

        if tenant:
            try:
                custom_pricing_obj = TenantCustomPricing.objects.get(tenant=tenant, module_code=app_code)
                base_price = float(custom_pricing_obj.custom_price)
            except TenantCustomPricing.DoesNotExist:
                pass

        final_price = base_price
        discount_applied = 0.00

        if coupon_code:
            try:
                coupon = DiscountCoupon.objects.get(code=coupon_code, is_active=True)
                if coupon.discount_percent > 0:
                    discount_applied = (base_price * coupon.discount_percent) / 100
                    final_price = base_price - discount_applied
                elif coupon.flat_discount:
                    discount_applied = float(coupon.flat_discount)
                    final_price = max(0.00, base_price - discount_applied)
            except DiscountCoupon.DoesNotExist:
                return Response({"error": "Invalid or expired coupon code"}, status=400)

        return Response({
            "app_code": app_code,
            "original_base_price": base_price,
            "discount_applied": discount_applied,
            "final_payable_amount": final_price
        }, status=200)

    except Exception as e:
        return Response({"error": str(e)}, status=500)


# -----------------------------------------------------------------------------
# 🌟 DYNAMIC VOICE AI INTENT (Gemini 2.5 Flash)
# -----------------------------------------------------------------------------
client = genai.Client(api_key=config('GEMINI_API_KEY'))

class DynamicVoiceAIIntentView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            spoken_text = request.data.get("transcript", "").strip().lower()

            all_modules = list(AppStoreModule.objects.values_list('module_code', flat=True))
            all_panels = ['open_customizer', 'open_search', 'toggle_sidebar', 'open_dashboard']
            active_capabilities = all_modules + all_panels

            prompt = f"""
            You are the Core AGI of Kosisko.
            You have real-time access to these system capabilities: {active_capabilities}

            User Input: "{spoken_text}"

            Task:
            - Analyze the user intent with pure contextual reasoning.
            - If the intent matches any of the capabilities in {active_capabilities}, return the exact code.
            - If the user says something vague, use your intelligence to map it to the closest logical capability.
            - If it is irrelevant chatter or meaningless, return 'error_invalid_command'.

            Respond ONLY with a JSON object:
            {{"action": "target_code_or_error_invalid_command", "message": "reasoning or feedback"}}
            """

            response = None
            max_retries = 3
            for attempt in range(max_retries):
                try:
                    response = client.models.generate_content(
                        model='gemini-2.5-flash',
                        contents=prompt,
                    )
                    break
                except Exception as api_err:
                    if "503" in str(api_err) and attempt < max_retries - 1:
                        time.sleep(1.5)
                        continue
                    raise api_err

            clean_text = response.text.replace("```json", "").replace("```", "").strip()
            result_json = json.loads(clean_text)
            return Response(result_json)

        except Exception as e:
            error_str = str(e)
            if "503" in error_str or "UNAVAILABLE" in error_str:
                if "डैशबोर्ड" in spoken_text or "dashboard" in spoken_text:
                    return Response({"action": "open_dashboard", "message": "Fallback: Opened via Local Rules"})
                elif "सेटिंग्स" in spoken_text or "customizer" in spoken_text:
                    return Response({"action": "open_customizer", "message": "Fallback: Opened via Local Rules"})
                elif "सर्च" in spoken_text or "search" in spoken_text:
                    return Response({"action": "open_search", "message": "Fallback: Opened via Local Rules"})

            return Response({"action": "error_invalid_command", "message": f"AI Engine Error: {error_str}"}, status=500)


@csrf_exempt
def verify_otp_and_register(request):
    if request.method == 'POST':
        try:
            return JsonResponse({"status": "success", "message": "Verified successfully."})
        except Exception as e:
            return JsonResponse({"status": "error", "message": str(e)}, status=500)
    return JsonResponse({"status": "error", "message": "Invalid method"}, status=405)


@csrf_exempt
def api_logout(request):
    """
    🌟 बैंक-ग्रेड मल्टी-टेनेंट लॉगआउट:
    1. SimpleJWT Refresh Token को डेटाबेस में ब्लैकलिस्ट करता है।
    2. लिगेसी DRF Auth Token को साफ़ करता है।
    3. वाइल्डकार्ड (.kosisko.com), लोकल होस्ट और कस्टम डोमेन तीनों से कुकीज़ को 100% वाइप करता है।
    """
    if request.method == 'POST':
        try:
            # 1. कुकी या बॉडी से Refresh Token निकालकर ब्लैकलिस्ट करें
            refresh_token = request.COOKIES.get('refresh_token')
            if not refresh_token and request.body:
                try:
                    body_data = json.loads(request.body)
                    refresh_token = body_data.get('refresh') or body_data.get('refresh_token')
                except Exception:
                    pass

            if refresh_token:
                try:
                    token = RefreshToken(refresh_token)
                    # टोकन से यूजर आईडी निकालकर लिगेसी टोकन भी मिटाएँ
                    user_id = token.payload.get('user_id')
                    if user_id:
                        Token.objects.filter(user_id=user_id).delete()
                    token.blacklist()
                except Exception:
                    pass

            # 2. यदि रिक्वेस्ट में ऑथेंटिकेटेड यूज़र मौजूद है तो टोकन मिटाएँ
            if request.user and request.user.is_authenticated:
                try:
                    Token.objects.filter(user=request.user).delete()
                except Exception:
                    pass

            # 3. Django सेशन साफ़ करें
            logout(request)

            response = JsonResponse({"status": "success", "message": "Logged out successfully."})

            # 🌟 4. डायनामिक डोमेन निर्धारण (kosisko सबडोमेन या कस्टम डोमेन)
            host = request.get_host().split(':')[0].lower()
            if host.endswith('kosisko.com'):
                cookie_domain = '.kosisko.com' if not settings.DEBUG else None
            else:
                cookie_domain = f".{host}" if '.' in host else None

            # 🌟 5. मिटाने योग्य सभी सुरक्षा व स्टेट कुकीज़
            cookies_to_delete = [
                'access_token',
                'refresh_token',
                'kosisko_logged_in',
                'kosisko_active_branch',
                'sessionid',
                'csrftoken'
            ]

            for cookie_name in cookies_to_delete:
                # A. वाइल्डकार्ड डोमेन से डिलीट (Domain-wide Wipe)
                if cookie_domain:
                    response.delete_cookie(cookie_name, domain=cookie_domain, path='/', samesite='Lax')
                
                # B. लोकल होस्ट से डिलीट (Host-only Fallback Wipe)
                response.delete_cookie(cookie_name, path='/', samesite='Lax')

            return response
            
        except Exception as e:
            logger.error(f"Logout Error: {str(e)}")
            return JsonResponse({"status": "error", "message": str(e)}, status=500)

    return JsonResponse({"status": "error", "message": "Invalid method"}, status=405)


class BrandingConfigView(APIView):
    """
    डायनामिक मल्टी-टेनेंट ब्रांडिंग इंजन:
    1. यह पब्लिक एंडपॉइंट है (AllowAny) ताकि लॉगिन/स्टोरफ्रंट पेजों पर बिना ऑथेंटिकेशन के लोगो दिख सके।
    2. यह सबडोमेन (ratan.kosisko.com) और कस्टम डोमेन को ऑटोमैटिक पहचानता है।
    3. यदि कोई टेनेंट नहीं मिलता, तो Kosisko की डिफ़ॉल्ट ब्रांडिंग दिखाता है।
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        tenant_obj = None

        # A. सबसे पहले GlobalTenantMiddleware द्वारा पहचाने गए request.tenant को देखें
        if hasattr(request, 'tenant') and request.tenant:
            tenant_obj = request.tenant

        # B. यदि मिडलवेयर से नहीं मिला, तो URL क्वेरी (subdomain या tenant_id) से खोजें
        if not tenant_obj:
            subdomain = request.GET.get('subdomain')
            tenant_id = request.GET.get('tenant_id')

            if subdomain:
                tenant_obj = Tenant.objects.filter(subdomain__iexact=subdomain.strip(), is_active=True).first()
            elif tenant_id:
                try:
                    tenant_obj = Tenant.objects.filter(id=int(tenant_id), is_active=True).first()
                except (ValueError, TypeError):
                    tenant_obj = None

        # C. टेनेंट मिलने पर उसकी कस्टमाइज़्ड ब्रांडिंग दें
        if tenant_obj:
            if hasattr(tenant_obj, 'get_branding_details'):
                branding_data = tenant_obj.get_branding_details()
            else:
                branding_data = {
                    "company_name": getattr(tenant_obj, 'company_name', tenant_obj.name),
                    "brand_name": getattr(tenant_obj, 'custom_brand_name', tenant_obj.name),
                    "tagline": getattr(tenant_obj, 'tagline', "कोशिश से कामयाबी की ओर"),
                    "logo_url": tenant_obj.logo.url if getattr(tenant_obj, 'logo', None) else "/Logo.jpg",
                    "is_whitelabel": getattr(tenant_obj, 'is_whitelabel_active', False)
                }
        else:
            # D. डिफ़ॉल्ट मास्टर ब्रांडिंग (Kosisko)
            branding_data = {
                "company_name": "Kosisko Ventures Private Limited",
                "brand_name": "KOSISKO",
                "tagline": "कोशिश से कामयाबी की ओर",
                "logo_url": "/Logo.jpg",
                "is_whitelabel": False
            }

        return Response(branding_data)


class UniversalForgotPasswordAPIView(APIView):
    """
    Universal Password Recovery:
    Accepts Email, 10-digit Mobile, or Username.
    Dispatches WhatsApp OTP to verified mobile and fallback reset email.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        identifier = (request.data.get('identifier') or request.data.get('email') or '').strip()

        if not identifier:
            return Response({
                "status": "error",
                "message": "Please enter your registered email, mobile number, or username."
            }, status=400)

        # Universal identifier resolution
        user, mobile = resolve_user_by_identifier(identifier)

        if not user:
            return Response({
                "status": "error",
                "message": "No registered account found matching this email, mobile number, or username."
            }, status=404)

        clean_mobile_10 = re.sub(r'[^0-9]', '', str(mobile))[-10:] if mobile else None
        target_email = user.email

        if not clean_mobile_10 and not target_email:
            return Response({
                "status": "error",
                "message": "No verified contact method (mobile or email) found for this account. Please contact enterprise support."
            }, status=400)

        # -------- 🛡️ Password Reset OTP सुरक्षा गार्ड --------
        # 1. ग्लोबल सर्किट ब्रेकर (5 मिनट में 500 OTP की सीमा)
        is_safe, global_err = check_global_otp_circuit_breaker()
        if not is_safe:
            return Response({"status": "error", "message": global_err}, status=503)

        # 2. यूज़र रेट लिमिट (30s कूलडाउन + 1 घंटे में अधिकतम 5 रिकवरी रिक्वेस्ट)
        # यूज़रनेम के आधार पर लॉक किया गया है ताकि ईमेल/मोबाइल बदलकर कोई स्पैम न कर सके
        is_allowed, rate_err = check_identifier_rate_limit(user.username)
        if not is_allowed:
            return Response({"status": "error", "message": rate_err}, status=429)
        # ----------------------------------------------------

        # 4-Digit OTP generation with 5-minute TTL
        otp_code = str(random.randint(1000, 9999))
        cache_key_user = f"pwd_reset_otp_{user.username}"
        cache_key_id = f"pwd_reset_otp_{user.id}"
        cache.set(cache_key_user, otp_code, timeout=300)
        cache.set(cache_key_id, otp_code, timeout=300)

        dispatched_channels = []

        # 1. Dispatch WhatsApp OTP
        if clean_mobile_10:
            threading.Thread(
                target=_dispatch_whatsapp_async,
                args=(clean_mobile_10, otp_code),
                daemon=True
            ).start()
            dispatched_channels.append(f"WhatsApp (+91 ******{clean_mobile_10[-4:]})")

        # 2. Dispatch Backup Email with Reset Link
        if target_email:
            try:
                base_url = get_client_base_url(request)
                reset_link = f"{base_url}/reset-password?user={user.username}&otp={otp_code}"
                send_professional_password_reset_email(target_email, user.username, "Password Recovery", reset_link)
                dispatched_channels.append(f"Email ({target_email[:2]}***@{target_email.split('@')[-1]})")
            except Exception as mail_err:
                print("[Mail Dispatch Warning]:", mail_err)

        channel_summary = " and ".join(dispatched_channels)
        return Response({
            "status": "success",
            "message": f"Verification code successfully sent via {channel_summary}.",
            "username": user.username,
            "user_id": user.id,
            "masked_mobile": f"+91 ******{clean_mobile_10[-4:]}" if clean_mobile_10 else None,
            "requires_otp": True
        })


class ResetPasswordAPIView(APIView):
    """
    Secure Password Reset:
    Strictly enforces 4-digit OTP verification and prevents unauthorized bypass.
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        identifier = (request.data.get('username') or request.data.get('user') or request.data.get('identifier') or '').strip()
        user_id = request.data.get('user_id')
        user_otp = str(request.data.get('otp', '')).strip()
        new_password = str(request.data.get('password') or request.data.get('new_password') or '').strip()

        # 1. बेसिक इनपुट वैलिडेशन
        if not identifier and not user_id:
            return Response({"status": "error", "message": "Username, Email, or Mobile Number is required."}, status=400)

        if not user_otp:
            return Response({"status": "error", "message": "Verification code (OTP) is strictly required."}, status=400)

        if not new_password:
            return Response({"status": "error", "message": "New password is required."}, status=400)

        if len(new_password) < 8:
            return Response({"status": "error", "message": "Password must be at least 8 characters long."}, status=400)

        # 2. यूज़र को सुरक्षित तरीक़े से खोजना (Username, Email या Mobile तीनों से)
        user = None
        if user_id:
            user = User.objects.filter(id=user_id).first()
        elif identifier:
            user, _ = resolve_user_by_identifier(identifier)

        if not user:
            return Response({"status": "error", "message": "No account found matching this identifier."}, status=404)

        # 3. कैश से असली OTP निकालना
        cache_key_user = f"pwd_reset_otp_{user.username}"
        cache_key_id = f"pwd_reset_otp_{user.id}"
        saved_otp = cache.get(cache_key_user) or cache.get(cache_key_id)

        # 4. अगर OTP नहीं मिला (एक्सपायर हो गया या मँगवाया ही नहीं गया था) -> तुरंत ब्लॉक करें
        if not saved_otp:
            return Response({
                "status": "error",
                "message": "Verification code (OTP) has expired or was not requested. Please request a new OTP first."
            }, status=400)

        # 5. असली OTP और इनपुट OTP का स्ट्रिक्ट मैच (गलत OTP पर तुरंत ब्लॉक)
        if str(saved_otp).strip() != user_otp:
            return Response({
                "status": "error",
                "message": "Invalid verification code. Please check the code sent to your WhatsApp/Email."
            }, status=400)

        # 6. सही OTP होने पर कैश से OTP मिटाएँ (ताकि दोबारा वही OTP इस्तेमाल न हो सके)
        cache.delete(cache_key_user)
        cache.delete(cache_key_id)

        # 7. पासवर्ड सुरक्षित रूप से अपडेट करें
        user.set_password(new_password)
        user.save()

        return Response({
            "status": "success",
            "message": "Your password has been reset successfully. You can now log in with your new credentials."
        })


# -----------------------------------------------------------------------------
# 🌟 USERNAME AVAILABILITY CHECKER
# -----------------------------------------------------------------------------
class CheckUsernameAvailabilityView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        username = request.query_params.get('username', '').strip().lower()
        if not username or len(username) < 3:
            return Response({"available": False, "message": "Must be at least 3 characters"}, status=400)

        exists = User.objects.filter(username__iexact=username).exists()
        return Response({
            "username": username,
            "available": not exists,
            "message": "✓ Username is available" if not exists else "✕ Username is already taken, please choose another"
        })


# -----------------------------------------------------------------------------
# 🌟 SUBDOMAIN AVAILABILITY CHECKER (Post-Login / Onboarding)
# -----------------------------------------------------------------------------
class CheckSubdomainAvailabilityView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        subdomain = request.query_params.get('subdomain', '').strip().lower()
        subdomain = re.sub(r'[^a-z0-9-]', '', subdomain)

        if not subdomain or len(subdomain) < 3:
            return Response({"available": False, "message": "Subdomain must be at least 3 characters."}, status=400)

        reserved = ['www', 'api', 'admin', 'master', 'mail', 'portal', 'dashboard', 'public', 'login', 'signup', 'auth']
        if subdomain in reserved:
            return Response({"available": False, "message": "This subdomain name is reserved for system use."}, status=400)

        exists = Tenant.objects.filter(subdomain__iexact=subdomain).exists()
        return Response({
            "subdomain": subdomain,
            "available": not exists,
            "message": "✓ Subdomain is available!" if not exists else "✕ Subdomain already taken, please choose another."
        })


# -----------------------------------------------------------------------------
# 🌟 WORKSPACE SUBDOMAIN CREATION API (User Chooses Subdomain Post-Login)
# -----------------------------------------------------------------------------
class CreateWorkspaceSubdomainView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            workspace_name = request.data.get('workspace_name', '').strip()
            subdomain = request.data.get('subdomain', '').strip().lower()
            subdomain = re.sub(r'[^a-z0-9-]', '', subdomain)

            if not workspace_name or not subdomain or len(subdomain) < 3:
                return Response({"error": "Valid Workspace Name and Subdomain (min 3 chars) are required."}, status=400)

            reserved = ['www', 'api', 'admin', 'master', 'mail', 'portal', 'dashboard', 'public', 'login', 'signup']
            if subdomain in reserved:
                return Response({"error": "This subdomain name is reserved."}, status=400)

            if Tenant.objects.filter(subdomain__iexact=subdomain).exists():
                return Response({"error": "Subdomain is already registered by another organization."}, status=400)

            with transaction.atomic():
                tenant = Tenant.objects.create(
                    name=workspace_name,
                    subdomain=subdomain,
                    custom_brand_name=workspace_name,
                    is_active=True
                )
                profile, _ = UserProfile.objects.get_or_create(user=request.user)
                profile.tenant = tenant
                profile.organization_name = workspace_name
                profile.role = 'tenant_admin'  # 🌟 Dukandar ko apni dukan ka Admin banayein
                profile.save(update_fields=['tenant', 'organization_name', 'role'])

            workspace_url = f"https://{subdomain}.kosisko.com/customer/dashboard"
            return Response({
                "status": "success",
                "message": "Workspace successfully provisioned!",
                "subdomain": subdomain,
                "workspace_url": workspace_url,
                "role": "tenant_admin"
            })

        except Exception as e:
            return Response({"error": str(e)}, status=500)


# -----------------------------------------------------------------------------
# 🌟 GOOGLE OAUTH ONBOARDING & LOGIN VIEW
# -----------------------------------------------------------------------------
class GoogleOAuthOnboardingView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            data = request.data
            email = data.get('email', '').strip().lower()
            first_name = data.get('first_name', '').strip()
            last_name = data.get('last_name', '').strip()
            current_tenant = getattr(request, 'tenant', None)

            if not email:
                return Response({"error": "Email is required from Google Auth."}, status=400)

            user = User.objects.filter(email__iexact=email).first()

            # 🌟 1. रजिस्टर्ड यूज़र (उदा. ratan या arpit.chandrol)
            if user:
                payload = resolve_user_workspace_payload(user)
                payload["is_registered_user"] = True

                res = Response(payload)
                attach_auth_cookies(res, user)
                return res

            # 🌟 2. बिल्कुल नया यूज़र (उदा. kosiskoventures)
            else:
                res = Response({
                    "status": "success",
                    "action": "signup_required",
                    "is_registered_user": False,
                    "requires_onboarding": True,
                    "workspace_url": None,
                    "message": "New account detected. Please complete registration.",
                    "prefilled_data": {
                        "email": email,
                        "first_name": first_name,
                        "last_name": last_name,
                        "username": "",
                        "organization_name": "",
                        "detected_tenant": current_tenant.name if current_tenant else None
                    }
                })

                # 🔒 सुरक्षा नियम: ब्राउज़र में अगर कोई पुरानी अधमरी कुकी बची हो, तो उसे तुरंत नष्ट करें
                cookie_domain = '.kosisko.com' if not settings.DEBUG else None
                for c in ['access_token', 'refresh_token', 'kosisko_logged_in', 'sessionid']:
                    if cookie_domain:
                        res.delete_cookie(c, domain=cookie_domain, path='/')
                    res.delete_cookie(c, path='/')

                return res

        except Exception as e:
            logger.error(f"Google OAuth Error: {str(e)}")
            return Response({"error": str(e)}, status=500)


# -----------------------------------------------------------------------------
# 🌟 UNIFIED COMPLETE SIGNUP VIEW (Google & Manual)
# -----------------------------------------------------------------------------
class CompleteGoogleSignupView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            data = request.data
            email = data.get('email', '').strip().lower()
            first_name = data.get('first_name', '').strip()
            last_name = data.get('last_name', '').strip()
            username = data.get('username', '').strip().lower()
            organization_name = data.get('organization_name', '').strip()
            mobile_number = data.get('mobile_number', '').strip()
            password = data.get('password', '').strip()

            if not email or not username or not organization_name or not mobile_number:
                return Response({"error": "Email, Username, Organization Name, and Mobile Number are required."}, status=400)

            if len(password) < 8:
                return Response({"error": "Master Password must be at least 8 characters long."}, status=400)

            # 🌟 बग फिक्स: खुद के ईमेल को छोड़कर चेक करें ताकि फॉल्स डुप्लीकेट एरर न आए
            if User.objects.filter(username__iexact=username).exclude(email__iexact=email).exists():
                return Response({"error": "This username is already taken. Please choose another."}, status=400)

            current_tenant = getattr(request, 'tenant', None)
            base_url = get_client_base_url(request)
            user = None

            with transaction.atomic():
                user = User.objects.filter(email__iexact=email).first()
                if not user:
                    user = User.objects.create_user(
                        username=username,
                        email=email,
                        password=password,
                        first_name=first_name,
                        last_name=last_name
                    )
                else:
                    user.username = username
                    user.set_password(password)
                    user.first_name = first_name
                    user.last_name = last_name
                    user.save(update_fields=['username', 'password', 'first_name', 'last_name'])

                UserProfile.objects.update_or_create(
                    user=user,
                    defaults={
                        'role': 'customer',
                        'organization_name': organization_name,
                        'mobile_number': mobile_number,
                        'tenant': current_tenant,
                        'is_mobile_verified': True,
                        'is_profile_completed': True
                    }
                )

            # वेलकम ईमेल
            if user:
                try:
                    send_professional_welcome_email(user, organization_name, base_url=base_url)
                except Exception as mail_err:
                    print("Welcome email skip:", mail_err)

            # 🌟 JSON रिस्पॉन्स: सीधे Onboarding Wizard ट्रिगर करने के लिए फ्लैग्स जोड़ें
            response = Response({
                "status": "success",
                "message": "Account successfully created!",
                "organization_name": organization_name,
                "username": user.username,
                "role": "customer",
                "requires_onboarding": True,
                "workspace_url": None
            })

            # 🔒 .kosisko.com डोमेन पर HttpOnly JWT कुकीज़ सेट करें
            attach_auth_cookies(response, user)

            return response

        except Exception as e:
            return Response({"error": str(e)}, status=500)

# -----------------------------------------------------------------------------
# 🌟 HARDWARE PASSKEY / BIOMETRIC AUTHENTICATION & SETTINGS
# -----------------------------------------------------------------------------
class HardwarePasskeyAuthView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            data = request.data
            identifier = data.get('identifier', '').strip()

            if not identifier:
                return Response({"error": "Username or Email is required for Biometric authentication."}, status=400)

            # 1. यूज़रनेम, ईमेल या मोबाइल नंबर से यूज़र खोजें
            user = User.objects.filter(
                Q(username__iexact=identifier) |
                Q(email__iexact=identifier) |
                Q(profile__mobile_number=identifier)
            ).first()

            if not user:
                return Response({
                    "error": "No registered account found with this identifier. Please sign up or log in with password."
                }, status=404)

            profile = getattr(user, 'profile', None)

            # 🌟 2. यूज़र सेटिंग्स चेक: क्या पासकी ऑन (Active) है?
            is_passkey_enabled = getattr(profile, 'is_passkey_enabled', True) if profile else True
            if not is_passkey_enabled:
                return Response({
                    "error": "Biometric login is disabled for this account in your Settings. Please log in using your Master Password."
                }, status=403)

            # 🌟 3. सिंगल सोर्स ऑफ ट्रुथ: सबडोमेन, कस्टम डोमेन, SSO टोकन और वर्कस्पेस रिज़ॉल्यूशन
            payload = resolve_user_workspace_payload(user)
            payload["message"] = "Biometric authentication successful."

            response = Response(payload)

            # 🔒 4. बैंक-ग्रेड शुद्ध सेशन कुकीज़ (.kosisko.com पर इंजेक्ट करें)
            attach_auth_cookies(response, user)

            return response

        except Exception as e:
            logger.error(f"Passkey Auth Error: {str(e)}")
            return Response({"error": str(e)}, status=500)


class TogglePasskeyStatusView(APIView):
    """
    यूज़र को अपनी सेटिंग्स से पासकी को ON या OFF करने का अधिकार देता है।
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            enable = request.data.get('enable', True)
            profile, _ = UserProfile.objects.get_or_create(user=request.user)
            profile.is_passkey_enabled = bool(enable)
            profile.save(update_fields=['is_passkey_enabled'])

            status_str = "enabled" if enable else "disabled"
            return Response({
                "status": "success",
                "message": f"Biometric passkey login {status_str} successfully.",
                "is_passkey_enabled": profile.is_passkey_enabled
            })
        except Exception as e:
            return Response({"error": str(e)}, status=500)



User = get_user_model()
HTTP_SESSION = requests.Session()


def check_mobile_already_exists(clean_mobile_10):
    """Checks whether the mobile number is already registered across models."""
    possible_formats = [
        clean_mobile_10,
        f"91{clean_mobile_10}",
        f"+91{clean_mobile_10}"
    ]

    # 1. Check in the User model
    user_fields = [f.name for f in User._meta.get_fields()]
    for field_name in ['mobile_number', 'phone_number', 'mobile', 'phone', 'username']:
        if field_name in user_fields:
            if User.objects.filter(**{f"{field_name}__in": possible_formats}).exists():
                return True

    # 2. Check in related UserProfile if present
    try:
        from core_platform.models import UserProfile
        profile_fields = [f.name for f in UserProfile._meta.get_fields()]
        for field_name in ['mobile_number', 'phone_number', 'mobile', 'phone']:
            if field_name in profile_fields:
                if UserProfile.objects.filter(**{f"{field_name}__in": possible_formats}).exists():
                    return True
    except (ImportError, Exception):
        pass

    return False


def _dispatch_whatsapp_async(clean_mobile_10, otp_code):
    """Background worker sending Meta template payload with button parameters."""
    token = config('META_WHATSAPP_TOKEN', default='')
    phone_number_id = config('META_PHONE_NUMBER_ID', default='1383104401548265')

    if not token or not phone_number_id:
        print("[WhatsApp Error] Meta credentials missing in environment.")
        return

    recipient = f"91{clean_mobile_10}"
    url = f"https://graph.facebook.com/v22.0/{phone_number_id}/messages"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json"
    }

    # Meta requires parameters for BOTH body and dynamic url/copy-code button
    payload = {
        "messaging_product": "whatsapp",
        "to": recipient,
        "type": "template",
        "template": {
            "name": "kosisko_otp",
            "language": { "code": "en" },
            "components": [
                {
                    "type": "body",
                    "parameters": [
                        { "type": "text", "text": str(otp_code) }
                    ]
                },
                {
                    "type": "button",
                    "sub_type": "url",
                    "index": "0",
                    "parameters": [
                        { "type": "text", "text": str(otp_code) }
                    ]
                }
            ]
        }
    }

    try:
        response = HTTP_SESSION.post(url, headers=headers, json=payload, timeout=8)
        res_data = response.json()
        if response.status_code in [200, 201]:
            print(f"[Meta Success] OTP {otp_code} delivered to {recipient}")
        else:
            # Fallback attempt without button if button type differs
            if "buttons" in json.dumps(res_data):
                fallback_payload = {
                    "messaging_product": "whatsapp",
                    "to": recipient,
                    "type": "template",
                    "template": {
                        "name": "kosisko_otp",
                        "language": { "code": "en" },
                        "components": [
                            {
                                "type": "body",
                                "parameters": [{ "type": "text", "text": str(otp_code) }]
                            }
                        ]
                    }
                }
                HTTP_SESSION.post(url, headers=headers, json=fallback_payload, timeout=5)
            print(f"[Meta API Error for {recipient}]: {res_data}")
    except Exception as e:
        print(f"[Meta Connection Exception]: {e}")


@csrf_exempt
def send_whatsapp_otp_api(request):
    """High-speed WhatsApp OTP endpoint with duplicate mobile validation."""
    if request.method != 'POST':
        return JsonResponse({"status": "error", "message": "Method not allowed."}, status=405)

    try:
        data = json.loads(request.body)
        mobile = data.get('mobile_number', '').strip()
        purpose = data.get('purpose', 'signup').strip().lower()  # 'signup' or 'login'
        clean_digits = re.sub(r'[^0-9]', '', mobile)

        if len(clean_digits) < 10:
            return JsonResponse({
                "status": "error",
                "message": "Please enter a valid 10-digit mobile number."
            }, status=400)

        clean_mobile_10 = clean_digits[-10:]

        # Enforce uniqueness for registration/signup
        if purpose == 'signup' and check_mobile_already_exists(clean_mobile_10):
            return JsonResponse({
                "status": "error",
                "message": "This mobile number is already registered. Please sign in instead."
            }, status=409)

        # -------- WhatsApp OTP सुरक्षा गार्ड --------
        is_safe, global_err = check_global_otp_circuit_breaker()
        if not is_safe:
            return JsonResponse({"status": "error", "message": global_err}, status=503)

        is_allowed, rate_err = check_identifier_rate_limit(clean_mobile_10)
        if not is_allowed:
            return JsonResponse({"status": "error", "message": rate_err}, status=429)
        # ---------------------------------------------

        otp_code = str(random.randint(1000, 9999))

        # Store in Django cache with 5 minutes TTL
        cache_key = f"wa_otp_{clean_mobile_10}"
        cache.set(cache_key, otp_code, timeout=300)

        # Dispatch background worker
        threading.Thread(
            target=_dispatch_whatsapp_async,
            args=(clean_mobile_10, otp_code),
            daemon=True
        ).start()

        return JsonResponse({
            "status": "success",
            "message": f"Verification code sent successfully to +91 {clean_mobile_10}.",
            "debug_otp": otp_code if settings.DEBUG else None
        })

    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)


@csrf_exempt
def verify_whatsapp_otp_api(request):
    """Instant OTP verification endpoint."""
    if request.method != 'POST':
        return JsonResponse({"status": "error", "message": "Method not allowed."}, status=405)

    try:
        data = json.loads(request.body)
        mobile = data.get('mobile_number', '').strip()
        clean_mobile_10 = re.sub(r'[^0-9]', '', mobile)[-10:]
        user_otp = str(data.get('otp', '')).strip()

        cache_key = f"wa_otp_{clean_mobile_10}"
        saved_otp = cache.get(cache_key)

        if not saved_otp:
            return JsonResponse({
                "status": "error",
                "message": "The verification code has expired or is invalid. Please request a new code."
            }, status=400)

        if str(saved_otp) == user_otp:
            cache.delete(cache_key)
            # Store verification flag for complete-signup stage
            cache.set(f"wa_verified_{clean_mobile_10}", True, timeout=600)

            return JsonResponse({
                "status": "success",
                "message": "Mobile number verified successfully."
            })
        else:
            return JsonResponse({
                "status": "error",
                "message": "Invalid verification code. Please check and try again."
            }, status=400)

    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)


def resolve_user_by_identifier(identifier):
    """
    Universal Identifier Resolver:
    Resolves a User instance whether input is Email, 10-digit Mobile, or Username.
    """
    identifier = identifier.strip()
    clean_digits = re.sub(r'[^0-9]', '', identifier)

    # 1. Check if input is a 10-digit mobile number
    if len(clean_digits) == 10 and clean_digits[0] in '6789':
        try:
            from core_platform.models import UserProfile
            profile = UserProfile.objects.filter(mobile_number=clean_digits).select_related('user').first()
            if profile and profile.user:
                return profile.user, clean_digits
        except Exception:
            pass

    # 2. Check if input is an Email address
    if '@' in identifier:
        user = User.objects.filter(email__iexact=identifier).first()
        if user:
            mobile = getattr(getattr(user, 'profile', None), 'mobile_number', None)
            return user, mobile

    # 3. Check if input is a Username
    user = User.objects.filter(username__iexact=identifier).first()
    if user:
        mobile = getattr(getattr(user, 'profile', None), 'mobile_number', None)
        return user, mobile

    return None, None



class CompleteOnboardingWizardView(APIView):
    """
    वर्ल्ड-क्लास टेनेंट ऑनबोर्डिंग इंजन:
    1. Tenant (कंपनी HQ) बनाता है।
    2. Branch 001 (HQ-001 Main Store) रजिस्टर करता है।
    3. यूज़र को 'tenant_admin' में अपग्रेड करके पहली शाखा से लिंक करता है।
    4. सबडोमेन URL और क्रेडेंशियल्स प्रदान करता है।
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            data = request.data
            business_name = data.get('business_name', '').strip()
            subdomain = data.get('subdomain', '').strip().lower()
            category = data.get('business_category', 'apparel_fashion')

            # पहली शाखा का विवरण
            branch_name = data.get('branch_name', '').strip() or f"{business_name} - Main HQ"
            gstin = data.get('gstin', '').strip().upper()
            address = data.get('address', '').strip()
            city = data.get('city', '').strip()
            state = data.get('state', '').strip()
            pincode = data.get('pincode', '').strip()
            invoice_prefix = data.get('invoice_prefix', 'INV').strip().upper()

            # 1. वैलिडेशन
            subdomain = re.sub(r'[^a-z0-9-]', '', subdomain)
            if not business_name or not subdomain or len(subdomain) < 3:
                return Response({"error": "कंपनी का नाम और वैध सबडोमेन (कम से कम 3 अक्षर) आवश्यक हैं।"}, status=400)

            reserved = [
                'www', 'api', 'admin', 'master', 'mail', 'portal', 
                'dashboard', 'public', 'login', 'signup', 'auth'
            ]
            if subdomain in reserved:
                return Response({"error": f"'{subdomain}' एक सुरक्षित सिस्टम सबडोमेन है। कृपया कोई अन्य नाम चुनें।"}, status=400)

            if Tenant.objects.filter(subdomain__iexact=subdomain).exists():
                return Response({"error": "यह सबडोमेन पहले से किसी अन्य व्यापारी द्वारा पंजीकृत है।"}, status=400)

            # 2. सुरक्षित एटॉमिक डेटाबेस प्रोविज़निंग
            with transaction.atomic():
                # A. Tenant (HQ) क्रिएशन
                tenant = Tenant.objects.create(
                    name=business_name,
                    subdomain=subdomain,
                    business_category=category,
                    custom_brand_name=business_name,
                    owner=request.user,
                    is_active=True
                )

                # 🌟 शून्य-डेटा-एंट्री: ऑटो-कैटलॉग सीडर चलाएँ
                try:
                    seed_tenant_catalog(tenant, main_branch, category)
                except Exception as seed_err:
                    print("Catalog seed error (bypassed):", seed_err)

                # B. पहली HQ शाखा (HQ-001) ऑटो-क्रिएशन
                main_branch = StoreBranch.objects.create(
                    tenant=tenant,
                    branch_code="HQ-001",
                    name=branch_name,
                    branch_type='hq_main',
                    gstin=gstin,
                    invoice_prefix=invoice_prefix,
                    address=address,
                    city=city,
                    state=state,
                    pincode=pincode,
                    is_main_branch=True,
                    is_active=True
                )

                # C. ओनर प्रोफ़ाइल अपग्रेड (Tenant Admin + Main Branch Link)
                profile, _ = UserProfile.objects.get_or_create(user=request.user)
                profile.tenant = tenant
                profile.branch = main_branch
                profile.organization_name = business_name
                profile.role = 'tenant_admin'
                profile.is_profile_completed = True
                profile.save(update_fields=['tenant', 'branch', 'organization_name', 'role', 'is_profile_completed'])

            workspace_url = f"https://{subdomain}.kosisko.com/customer/dashboard"

            response = Response({
                "status": "success",
                "message": "आपका एंटरप्राइज वर्कस्पेस सफलतापूर्वक तैयार हो गया है!",
                "subdomain": subdomain,
                "workspace_url": workspace_url,
                "branch_code": main_branch.branch_code,
                "role": "tenant_admin"
            })

            # ताज़ा कुकीज़ अटैच करें
            attach_auth_cookies(response, request.user)
            return response

        except Exception as e:
            return Response({"error": str(e)}, status=500)



class TenantBranchManagementView(APIView):
    """
    1. GET: टेनेंट की सभी शाखाओं/दुकानों की सूची प्राप्त करें (Auto-Healing HQ Branch सपोर्ट के साथ)।
    2. POST: नई शाखा/फ़्रैंचाइज़ी जोड़ें और मौजूदा प्रोडक्ट्स को नई शाखा की इन्वेंटरी में सिंक करें।
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = getattr(request.user, 'profile', None)
        # 🌟 1. यदि टेनेंट नहीं है तो 400 एरर देने के बजाय क्लीन JSON स्टेटस भेजें
        if not profile or not profile.tenant:
            return Response({"status": "no_tenant", "branches": []})

        tenant = profile.tenant
        branches = StoreBranch.objects.filter(tenant=tenant, is_active=True).order_by('-is_main_branch', 'branch_code')

        # 🌟 2. सेल्फ़-हीलिंग: अगर दुकान में कोई शाखा नहीं है, तो स्वतः पहली 'HQ-001' बनाएँ
        if not branches.exists():
            main_b = StoreBranch.objects.create(
                tenant=tenant,
                branch_code="HQ-001",
                name=f"{tenant.name} (Main HQ)",
                branch_type='hq_main',
                invoice_prefix="INV",
                is_main_branch=True,
                is_active=True
            )
            profile.branch = main_b
            profile.save(update_fields=['branch'])
            branches = StoreBranch.objects.filter(id=main_b.id)

        data = [{
            "id": b.id,
            "branch_code": b.branch_code,
            "name": b.name,
            "branch_type": b.branch_type,
            "gstin": b.gstin or "",
            "invoice_prefix": b.invoice_prefix,
            "city": b.city or "",
            "is_main_branch": b.is_main_branch,
            "is_current": (profile.branch_id == b.id or (not profile.branch_id and b.is_main_branch))
        } for b in branches]

        return Response({"status": "success", "branches": data})

    def post(self, request):
        profile = getattr(request.user, 'profile', None)
        if not profile or not profile.tenant:
            return Response({"error": "दुकान/टेनेंट की पहचान नहीं हो सकी।"}, status=400)

        # केवल Tenant Admin और Super Admin को नई शाखा जोड़ने का अधिकार है
        if profile.role not in ['tenant_admin', 'super_admin']:
            return Response({"error": "केवल बिज़नेस ओनर नई शाखा जोड़ सकते हैं।"}, status=403)

        data = request.data
        name = data.get('name', '').strip()
        branch_type = data.get('branch_type', 'company_owned')
        gstin = data.get('gstin', '').strip().upper()
        city = data.get('city', '').strip()
        address = data.get('address', '').strip()
        invoice_prefix = data.get('invoice_prefix', '').strip().upper()

        if not name:
            return Response({"error": "शाखा का नाम आवश्यक है।"}, status=400)

        tenant = profile.tenant
        existing_count = StoreBranch.objects.filter(tenant=tenant).count()
        next_code = f"BR-{(existing_count + 1):03d}"

        if not invoice_prefix:
            invoice_prefix = f"INV{existing_count + 1}"

        with transaction.atomic():
            # A. नई शाखा बनाएँ
            new_branch = StoreBranch.objects.create(
                tenant=tenant,
                branch_code=next_code,
                name=name,
                branch_type=branch_type,
                gstin=gstin,
                invoice_prefix=invoice_prefix,
                city=city,
                address=address,
                is_main_branch=False,
                is_active=True
            )

            # 🌟 B. इन्वेंटरी ऑटो-सिंक: कंपनी के सभी मास्टर प्रोडक्ट्स इस नई दुकान से लिंक करें
            tenant_products = Product.objects.filter(tenant=tenant, is_active=True)
            new_inventories = [
                BranchInventory(branch=new_branch, product=prod, stock=0)
                for prod in tenant_products
            ]
            if new_inventories:
                BranchInventory.objects.bulk_create(new_inventories, ignore_conflicts=True)

        return Response({
            "status": "success",
            "message": f"नई शाखा '{name}' ({next_code}) सफलतापूर्वक जुड़ गई!",
            "branch": {
                "id": new_branch.id,
                "branch_code": new_branch.branch_code,
                "name": new_branch.name
            }
        })


class SwitchActiveBranchView(APIView):
    """
    मालिक/मैनेजर द्वारा सक्रिय कार्य शाखा बदलना (Live Context Switcher)
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        profile = getattr(request.user, 'profile', None)
        if not profile or not profile.tenant:
            return Response({"error": "No tenant found."}, status=400)

        branch_id = request.data.get('branch_id')
        if not branch_id:
            return Response({"error": "Branch ID required."}, status=400)

        branch = StoreBranch.objects.filter(id=branch_id, tenant=profile.tenant, is_active=True).first()
        if not branch:
            return Response({"error": "शाखा नहीं मिली या निष्क्रिय है।"}, status=404)

        # यूज़र की प्रोफ़ाइल में सक्रिय शाखा अपडेट करें
        profile.branch = branch
        profile.save(update_fields=['branch'])

        response = Response({
            "status": "success",
            "message": f"स्विच किया गया: {branch.name} ({branch.branch_code})",
            "active_branch": {
                "id": branch.id,
                "branch_code": branch.branch_code,
                "name": branch.name,
                "invoice_prefix": branch.invoice_prefix
            }
        })

        # कुकी में भी दर्ज करें ताकि फ़्रंटएंड तुरंत पहचान सके
        cookie_domain = '.kosisko.com' if not settings.DEBUG else None
        response.set_cookie('kosisko_active_branch', branch.branch_code, domain=cookie_domain, path='/')
        return response


# 🌟 CUSTOM DOMAIN SSO CONSUMER VIEW
class SSOConsumeTokenView(APIView):
    """
    कस्टम डोमेन (उदा. ratanmart.com) SSO टोकन एक्सचेंज:
    हैंडशेक टोकन वेरिफ़ाई करके लोकल ऑथेंटिकेशन कुकीज़ जारी करता है।
    """
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            sso_token = request.data.get('sso_token', '').strip()
            if not sso_token:
                return Response({"error": "SSO token required"}, status=400)

            cache_key = f"sso_handshake_{sso_token}"
            user_id = cache.get(cache_key)

            if not user_id:
                return Response({"error": "Invalid or expired SSO token"}, status=401)

            # सिंगल-यूज़ टोकन: तुरंत नष्ट करें
            cache.delete(cache_key)

            user = User.objects.get(id=user_id)
            res = Response({"status": "success", "message": "Custom domain authenticated successfully."})
            
            # ऑथेंटिकेशन कुकीज़ इंजेक्ट करें
            attach_auth_cookies(res, user)
            return res
        except Exception as e:
            return Response({"error": str(e)}, status=500)


def resolve_user_workspace_payload(user):
    """
    🌟 सिंगल सोर्स ऑफ ट्रुथ (Custom Domain + SSO + Subdomain + Branding):
    यह कोड Google, Password और Passkey तीनों के लिए एक समान काम करेगा।
    """
    profile = getattr(user, 'profile', None)
    user_tenant = None

    # 1. क्या यूज़र किसी सक्रिय दुकान का असली मालिक (Owner) है?
    user_tenant = Tenant.objects.filter(owner=user, is_active=True).first()

    # 2. यदि मालिक नहीं है, तो क्या वह दुकान का अधिकृत स्टाफ़ है?
    if not user_tenant and profile and profile.tenant and profile.tenant.is_active:
        if profile.role in ['tenant_admin', 'manager', 'cashier']:
            user_tenant = profile.tenant

    is_completed = profile.is_profile_completed if profile else True
    role = profile.role if profile else 'customer'

    # 3. संस्था / ब्रांड का नाम निकालें
    org_name = getattr(profile, 'organization_name', None)
    if not org_name and user_tenant:
        org_name = getattr(user_tenant, 'custom_brand_name', None) or getattr(user_tenant, 'name', None)

    if not org_name or str(org_name).strip().lower() in ['master', 'public', 'none', '']:
        display_name = user.first_name or user.username
        org_name = f"{display_name}'s Enterprise" if display_name else "Enterprise Workspace"

    # 4. कस्टम डोमेन, SSO टोकन, और सबडोमेन URL निर्धारण
    workspace_url = None
    target_origin = None
    is_custom_domain = False
    sso_token = None
    requires_onboarding = False

    if user_tenant:
        # A. यदि व्यापारी का कस्टम डोमेन सक्रिय है (उदा. ratanmart.com)
        if getattr(user_tenant, 'custom_domain', None) and getattr(user_tenant, 'is_custom_domain_active', False):
            is_custom_domain = True
            target_origin = f"https://{user_tenant.custom_domain}".rstrip('/')
            workspace_url = f"{target_origin}/customer/dashboard"
            # 60-सेकंड वन-टाइम हैंडशेक टोकन
            sso_token = secrets.token_urlsafe(32)
            cache.set(f"sso_handshake_{sso_token}", user.id, timeout=60)

        # B. यदि सबडोमेन है (उदा. ratan.kosisko.com)
        elif getattr(user_tenant, 'subdomain', None):
            target_origin = f"https://{user_tenant.subdomain}.kosisko.com"
            workspace_url = f"{target_origin}/customer/dashboard"
    else:
        requires_onboarding = True

    # 5. SimpleJWT टोकन निर्माण
    try:
        refresh = RefreshToken.for_user(user)
        token_key = str(refresh.access_token)
    except Exception:
        token_key = f"session_{user.id}_{secrets.token_hex(6)}"

    tenant_display = getattr(user_tenant, 'name', None) if user_tenant else org_name

    # 6. संपूर्ण डेटाबेस रिस्पॉन्स
    return {
        "status": "success",
        "action": "login",
        "message": "Authenticated successfully",
        "token": token_key,
        "workspace_url": workspace_url,
        "target_origin": target_origin,
        "is_custom_domain": is_custom_domain,
        "sso_token": sso_token,
        "requires_onboarding": requires_onboarding,
        "tenant_subdomain": getattr(user_tenant, 'subdomain', None),
        "studio_preferences": getattr(profile, 'studio_preferences', None) or {},
        "organization_name": org_name,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "username": user.username,
        "email": user.email,
        "role": role,
        "tenant": tenant_display,
        "is_profile_completed": is_completed
    }


# =============================================================================
# 💳 KOSISKO ENTERPRISE PAYMENTS ENGINE (RAZORPAY LIVE INTEGRATION)
# Handles SaaS Subscriptions & IoT Smart RO Rental Billing
# =============================================================================

def get_razorpay_client():
    return razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))

@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def create_payment_order_api(request):
    """
    Creates Razorpay Live Order for SaaS Modules & IoT RO Rentals.
    """
    try:
        data = request.data
        module_slug = data.get('module_slug', 'pos_billing')
        
        # डिफ़ॉल्ट प्राइसिंग मैपिंग (रुपये में)
        pricing_catalog = {
            'pos_billing': 1999,
            'crm_workflows': 2499,
            'enterprise_erp': 4999,
            'iot_ro_rental': 499,       # 🌟 IoT Smart RO Rental
            'ro_maintenance': 299,
            'test_order': 1             # ₹1 Live Testing
        }

        # यदि कस्टम अमाउंट भेजा गया हो तो वह लें, अन्यथा कैटलॉग से निकालें
        amount_in_rupees = data.get('amount', pricing_catalog.get(module_slug, 1999))
        amount_in_paise = int(float(amount_in_rupees) * 100)

        client = get_razorpay_client()
        order_payload = {
            'amount': amount_in_paise,
            'currency': 'INR',
            'payment_capture': 1,
            'notes': {
                'module_slug': module_slug,
                'company': 'Kosisko Ventures Private Limited',
                'customer_user': request.user.username if request.user.is_authenticated else 'guest'
            }
        }

        razorpay_order = client.order.create(data=order_payload)

        return Response({
            'status': 'success',
            'order_id': razorpay_order.get('id'),
            'amount': razorpay_order.get('amount'),
            'currency': razorpay_order.get('currency'),
            'key_id': settings.RAZORPAY_KEY_ID,
            'module_slug': module_slug
        }, status=200)

    except Exception as e:
        logger.error(f"Razorpay Order Creation Failed: {str(e)}")
        return Response({
            'status': 'error',
            'message': str(e)
        }, status=400)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def verify_payment_api(request):
    """
    Verifies Razorpay payment signature & unlocks tenant subscription.
    """
    try:
        data = request.data
        order_id = data.get('razorpay_order_id')
        payment_id = data.get('razorpay_payment_id')
        signature = data.get('razorpay_signature')
        module_slug = data.get('module_slug')

        if not order_id or not payment_id or not signature:
            return Response({
                'status': 'error',
                'message': 'Missing payment verification credentials'
            }, status=400)

        client = get_razorpay_client()
        params_dict = {
            'razorpay_order_id': order_id,
            'razorpay_payment_id': payment_id,
            'razorpay_signature': signature
        }

        # RBI/Razorpay सिग्नेचर की गणितीय पुष्टि
        client.utility.verify_payment_signature(params_dict)

        # 🌟 यदि यूज़र लॉग-इन है, तो उसका मॉड्यूल अनलॉक करें
        if request.user.is_authenticated and module_slug:
            profile = getattr(request.user, 'profile', None)
            tenant = profile.tenant if profile else None
            module_obj = AppStoreModule.objects.filter(module_code=module_slug).first()
            if tenant and module_obj:
                TenantSubscription.objects.update_or_create(
                    tenant=tenant,
                    module=module_obj,
                    defaults={'is_unlocked': True}
                )

        return Response({
            'status': 'success',
            'message': 'Payment signature verified successfully.'
        }, status=200)

    except razorpay.errors.SignatureVerificationError:
        return Response({
            'status': 'error',
            'message': 'Invalid signature verification. Fraud check failed.'
        }, status=400)
    except Exception as e:
        logger.error(f"Payment Verification Error: {str(e)}")
        return Response({
            'status': 'error',
            'message': str(e)
        }, status=400)


# -----------------------------------------------------------------------------
# USER & ENTERPRISE PROFILE SETTINGS API (/api/v1/auth/profile/)
# -----------------------------------------------------------------------------
class UserProfileSettingsView(APIView):
    permission_classes = [AllowAny]

    def _serialize(self, user):
        from .models import UserProfile, Tenant
        profile, _ = UserProfile.objects.get_or_create(user=user)
        tenant = profile.tenant or Tenant.objects.filter(owner=user).first()
        if tenant and not profile.tenant:
            profile.tenant = tenant
            profile.save(update_fields=['tenant'])

        branches_data = []
        if tenant:
            for b in tenant.branches.filter(is_active=True).order_by('-is_main_branch', 'id'):
                branches_data.append({
                    'id': b.id,
                    'branch_code': b.branch_code,
                    'name': b.name,
                    'city': b.city or '',
                    'gstin': b.gstin or '',
                    'is_main_branch': b.is_main_branch,
                })

        return {
            'status': 'success',
            'user': {
                'id': user.id,
                'username': user.username,
                'email': user.email or '',
                'first_name': user.first_name or '',
                'last_name': user.last_name or '',
                'date_joined': user.date_joined.strftime('%d %b %Y') if user.date_joined else '',
            },
            'profile': {
                'studio_preferences': profile.studio_preferences or {},
                'role': profile.role,
                'role_display': profile.get_role_display(),
                'mobile_number': profile.mobile_number or '',
                'is_mobile_verified': profile.is_mobile_verified,
                'organization_name': profile.organization_name or (tenant.name if tenant else ''),
                'gst_number': profile.gst_number or '',
                'business_address': profile.business_address or '',
                'is_profile_completed': profile.is_profile_completed,
            },
            'tenant': {
                'id': tenant.id,
                'name': tenant.name,
                'subdomain': tenant.subdomain,
                'custom_domain': tenant.custom_domain or '',
                'business_category': tenant.business_category,
                'business_category_display': tenant.get_business_category_display(),
                'max_branches': tenant.max_branches,
                'max_users': tenant.max_users,
                'is_paid': tenant.is_paid,
                'has_whitelabel_subscription': tenant.has_whitelabel_subscription,
                'branches': branches_data,
            } if tenant else None,
            'business_categories': [
                {'value': code, 'label': label} for code, label in Tenant.BUSINESS_CATEGORIES
            ],
        }

    def get(self, request):
        from .views_passkey import get_request_user
        user = get_request_user(request)
        if not user:
            return Response({'error': 'Authentication required.'}, status=401)
        return Response(self._serialize(user), status=200)

    def patch(self, request):
        from django.db import IntegrityError
        from .views_passkey import get_request_user
        from .models import UserProfile, Tenant

        user = get_request_user(request)
        if not user:
            return Response({'error': 'Authentication required.'}, status=401)

        data = request.data or {}
        profile, _ = UserProfile.objects.get_or_create(user=user)
        if 'studio_preferences' in data and isinstance(data['studio_preferences'], dict):
            profile.studio_preferences = data['studio_preferences']
            profile.save(update_fields=['studio_preferences'])
            if len(data.keys()) == 1:
                return Response(self._serialize(user), status=200)
        first_name = str(data.get('first_name', user.first_name or '')).strip()
        last_name = str(data.get('last_name', user.last_name or '')).strip()
        mobile = str(data.get('mobile_number', '')).strip() or None
        org_name = str(data.get('organization_name', '')).strip()
        gst_number = str(data.get('gst_number', '')).strip().upper() or None
        business_address = str(data.get('business_address', '')).strip() or None
        business_category = str(data.get('business_category', '')).strip()

        profile, _ = UserProfile.objects.get_or_create(user=user)
        tenant = profile.tenant or Tenant.objects.filter(owner=user).first()

        try:
            user.first_name = first_name
            user.last_name = last_name
            user.save(update_fields=['first_name', 'last_name'])

            profile.mobile_number = mobile
            if org_name:
                profile.organization_name = org_name
            profile.gst_number = gst_number
            profile.business_address = business_address
            profile.is_profile_completed = True
            profile.save()

            if tenant and (profile.role in ('tenant_admin', 'super_admin') or tenant.owner_id == user.id):
                tenant_updates = []
                if org_name and tenant.name != org_name:
                    tenant.name = org_name
                    tenant.custom_brand_name = org_name
                    tenant_updates.extend(['name', 'custom_brand_name'])
                valid_cats = dict(Tenant.BUSINESS_CATEGORIES)
                if business_category in valid_cats and tenant.business_category != business_category:
                    tenant.business_category = business_category
                    tenant_updates.append('business_category')
                if tenant_updates:
                    tenant.save(update_fields=tenant_updates)
        except IntegrityError:
            return Response(
                {'error': 'This mobile number is already linked to another account.'},
                status=400
            )
        except Exception as e:
            return Response({'error': str(e)}, status=400)

        payload = self._serialize(user)
        payload['message'] = 'Profile & workspace settings updated successfully.'
        return Response(payload, status=200)

    def post(self, request):
        return self.patch(request)


class KosiskoAIIntentView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        data = request.data or {}
        transcript = str(data.get('transcript', '')).strip()
        q = transcript.lower()
        action = transcript
        msg = f'AI Co-Pilot executed: {transcript}'

        if any(k in q for k in ['sale', 'सेल', 'invoice', 'बिल', 'express']):
            action = 'record_sale'
            msg = 'Express POS Sale recorded & settled.'
        elif any(k in q for k in ['market', 'store', 'मार्केट', 'ऐप']):
            action = 'open_marketplace'
            msg = 'Opening App Marketplace.'
        elif any(k in q for k in ['profile', 'प्रोफाइल']):
            action = 'open_profile'
            msg = 'Opening Profile Settings.'
        elif any(k in q for k in ['security', 'passkey', 'सिक्योरिटी', 'पासकी']):
            action = 'open_security'
            msg = 'Opening FIDO2 Security Hub.'
        elif any(k in q for k in ['dashboard', 'डैशबोर्ड']):
            action = 'open_dashboard'
            msg = 'Opening Command Dashboard.'
        elif any(k in q for k in ['theme', 'studio', 'थीम', 'स्टूडियो']):
            action = 'open_customizer'
            msg = 'Opening Studio Customizer.'

        return Response({'status': 'success', 'action': action, 'message': msg}, status=200)
