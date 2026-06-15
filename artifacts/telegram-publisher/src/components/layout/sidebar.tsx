import React from "react";
import { Link, useLocation } from "wouter";
import { 
  LayoutDashboard, 
  Users, 
  MessageSquare, 
  ShieldAlert, 
  Megaphone, 
  Send, 
  BotMessageSquare, 
  Eye,
  KeyRound
} from "lucide-react";

export function Sidebar() {
  const [location] = useLocation();

  const navItems = [
    { href: "/", label: "الرئيسية", icon: LayoutDashboard, color: "text-blue-500" },
    { href: "/sessions", label: "الحسابات والجلسات", icon: Users, color: "text-purple-500" },
    { href: "/groups", label: "المجموعات", icon: MessageSquare, color: "text-green-500" },
    { href: "/bots", label: "بوتات الحماية", icon: ShieldAlert, color: "text-red-500" },
    { href: "/ads", label: "إدارة الإعلانات", icon: Megaphone, color: "text-orange-500" },
    { href: "/publish", label: "نشر الإعلانات", icon: Send, color: "text-teal-500" },
    { href: "/scout", label: "تقارير الاستطلاع", icon: Eye, color: "text-indigo-500" },
    { href: "/ai", label: "المساعد الذكي", icon: BotMessageSquare, color: "text-pink-500" },
    { href: "/ai-keys", label: "مفاتيح الذكاء الاصطناعي", icon: KeyRound, color: "text-violet-500" },
  ];

  return (
    <aside className="w-64 bg-white border-l border-border h-screen sticky top-0 flex flex-col shadow-[4px_0_24px_rgba(0,0,0,0.02)] z-10">
      <div className="p-6 border-b border-border">
        <h1 className="text-2xl font-bold gradient-text tracking-tight">ناشر تيليجرام</h1>
        <p className="text-xs text-muted-foreground mt-1">نظام النشر الذكي</p>
      </div>
      
      <div className="flex-1 py-6 px-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const isActive = location === item.href;
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className="block">
              <div
                className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                  isActive 
                    ? "bg-primary/10 text-primary font-bold shadow-sm" 
                    : "text-foreground/80 hover:bg-accent/5 hover:text-accent font-medium"
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? "text-primary" : item.color}`} />
                <span>{item.label}</span>
              </div>
            </Link>
          );
        })}
      </div>
      
      <div className="p-4 border-t border-border bg-gradient-to-br from-primary/5 to-accent/5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full gradient-bg flex items-center justify-center text-white font-bold shadow-md">
            M
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">مدير النظام</p>
            <p className="text-xs text-muted-foreground">نشط الآن</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
