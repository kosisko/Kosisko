import SpeedOptimizer from '@/components/SpeedOptimizer';
import SessionDraftGuard from '../components/SessionDraftGuard';
import GlobalAutoFocus from '@/components/GlobalAutoFocus';
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import 'bootstrap-icons/font/bootstrap-icons.css';
import "./globals.css";

import { AppProvider } from "../context/AppContext";
import PWARegister from "@/components/PWARegister";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#020617",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  other: { google: "notranslate" },
  title: "Kosisko – Next-Gen Autonomous Workspace",
  description: "Advanced 3D Spatial & Enterprise Operating System",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kosisko",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html suppressHydrationWarning lang="hi" translate="no" className="notranslate" style={{ backgroundColor: "#020617" }}>
      <head><style id="kosisko-no-white-flash">{`html,body{background-color:#020617 !important;color:#f8fafc;margin:0;padding:0;color-scheme:dark;}`}</style></head>
      <body className="min-h-full flex flex-col bg-slate-950 text-white" style={{ backgroundColor: "#020617", margin: 0 }}>
        <script dangerouslySetInnerHTML={{ __html: "(function(){try{var raw=null;var m=document.cookie.match(/(?:^|;\s*)kosisko_active_user=([^;]+)/);var u=m&&m[1]?decodeURIComponent(m[1]).trim().toLowerCase().replace(/[^a-z0-9@._-]/g,''):'';var bm=document.cookie.match(/(?:^|;\s*)kosisko_bootstrap_theme=([^;]+)/);if(bm&&bm[1]){try{var bp=JSON.parse(decodeURIComponent(bm[1]));if(bp&&bp.s){var tk=bp.u||u;if(tk){localStorage.setItem('kosisko_os_studio_user__'+tk,JSON.stringify(bp.s));}raw=JSON.stringify(bp.s);}}catch(e){}}if(!raw&&u){var v=localStorage.getItem('kosisko_os_studio_user__'+u);if(v&&v.indexOf('{')===0){raw=v;}}if(!raw)return;var s=JSON.parse(raw);var r=document.documentElement;if(s.accent)r.style.setProperty('--accent',s.accent);if(s.accentRgb)r.style.setProperty('--accent-rgb',s.accentRgb);if(s.bgOuter)r.style.setProperty('--bg-outer',s.bgOuter);if(s.bgBase)r.style.setProperty('--bg-base',s.bgBase);if(s.surface1)r.style.setProperty('--surface-1',s.surface1);if(s.surface2)r.style.setProperty('--surface-2',s.surface2);if(s.fontFamily)r.style.setProperty('--font-family',s.fontFamily);if(s.fontSize)r.style.setProperty('--font-size',s.fontSize+'px');if(s.radiusCard)r.style.setProperty('--radius-card',s.radiusCard+'px');if(s.lightMode){r.classList.add('light');r.style.colorScheme='light';}else{r.classList.remove('light');r.style.colorScheme='dark';}}catch(e){}})();" }} />
        <script dangerouslySetInnerHTML={{ __html: "(function(){try{if('serviceWorker' in navigator){navigator.serviceWorker.getRegistrations().then(function(rs){for(var i=0;i<rs.length;i++)rs[i].unregister();});}var p=location.pathname,s=location.search||'',r=document.referrer||'';var hasAuth=!!(localStorage.getItem('access_token')||localStorage.getItem('token')||localStorage.getItem('kosisko_token')||document.cookie.indexOf('kosisko_logged_in=true')!==-1);if(p!=='/'||hasAuth||s.indexOf('logout=')!==-1||s.indexOf('code=')!==-1||s.indexOf('state=')!==-1||r.indexOf('accounts.google.com')!==-1){return;}var d=document.createElement('div');d.id='kosisko-once-splash';d.innerHTML='<style>#kosisko-once-splash{position:fixed;inset:0;z-index:999999;background:#020617;display:flex;align-items:center;justify-content:center;overflow:hidden;animation:kVortexExit 2.8s cubic-bezier(.22,1,.36,1) forwards}@keyframes kVortexExit{0%,82%{opacity:1;transform:scale(1);visibility:visible;pointer-events:auto}99%{opacity:0;transform:scale(1.02);visibility:visible;pointer-events:none}100%{opacity:0;transform:scale(1);visibility:hidden;display:none;pointer-events:none}}@keyframes kCoreIgnite{0%{transform:scale(.45);opacity:0}45%{transform:scale(1.04);opacity:1}100%{transform:scale(1);opacity:1}}@keyframes kGlintSweep{0%,20%{transform:translateX(-180%) rotate(28deg);opacity:0}50%{opacity:.95}100%{transform:translateX(240%) rotate(28deg);opacity:0}}</style><canvas id=\"kosisko-vortex-cvs\" style=\"position:absolute;inset:0;width:100%;height:100%\"></canvas><div style=\"position:relative;width:230px;height:230px;border-radius:9999px;display:flex;align-items:center;justify-content:center;z-index:10;box-shadow:0 24px 60px rgba(0,0,0,.92),inset 0 0 32px rgba(245,158,11,.42);background:radial-gradient(circle at 35% 28%,#283042 0%,#0f1522 68%,#070a12 100%);border:2.5px solid rgba(253,224,71,.82);overflow:hidden;animation:kCoreIgnite .9s cubic-bezier(.22,1,.36,1) forwards\"><div style=\"position:absolute;top:-35%;left:0;width:48%;height:180%;background:linear-gradient(90deg,transparent,rgba(255,253,240,.78),transparent);animation:kGlintSweep 2.1s cubic-bezier(.22,1,.36,1) infinite;pointer-events:none\"></div><img src=\"/icons/kosisko-medallion.png\" alt=\"Kosisko\" style=\"width:100%;height:100%;object-fit:contain\"/></div>';document.documentElement.appendChild(d);var c=document.getElementById('kosisko-vortex-cvs');if(c&&c.getContext){var ctx=c.getContext('2d');c.width=window.innerWidth||390;c.height=window.innerHeight||844;var cx=c.width/2,cy=c.height/2;var stars=[];for(var i=0;i<130;i++){var isCW=(i%2===0);stars.push({dir:isCW?1:-1,angle:Math.random()*Math.PI*2,dist:(isCW?185:168)+Math.random()*75,targetDist:isCW?(134+Math.random()*22):(114+Math.random()*16),speed:(0.034+Math.random()*0.026)*(isCW?1:-1.18),size:isCW?(1.6+Math.random()*2.3):(1.4+Math.random()*2.0),hue:isCW?(Math.random()>.3?'#fbbf24':'#fde047'):(Math.random()>.35?'#38bdf8':'#f59e0b')});}var alive=true;function frame(){if(!alive||!document.getElementById('kosisko-vortex-cvs'))return;ctx.fillStyle='rgba(2,6,23,0.24)';ctx.fillRect(0,0,c.width,c.height);for(var j=0;j<stars.length;j++){var st=stars[j];st.angle+=st.speed;st.dist+=(st.targetDist-st.dist)*0.055;var x=cx+Math.cos(st.angle)*st.dist,y=cy+Math.sin(st.angle)*st.dist;ctx.beginPath();ctx.arc(x,y,st.size,0,Math.PI*2);ctx.fillStyle=st.hue;ctx.fill();}requestAnimationFrame(frame);}requestAnimationFrame(frame);setTimeout(function(){alive=false;if(d&&d.parentNode)d.parentNode.removeChild(d);},2850);}else{setTimeout(function(){if(d&&d.parentNode)d.parentNode.removeChild(d);},2850);}}catch(e){}})();" }} />
        <SpeedOptimizer />
        <PWARegister />
        
          <AppProvider>
            {children}
          </AppProvider>
        
              <SessionDraftGuard />
          <GlobalAutoFocus />
      </body>
    </html>
  );
}
