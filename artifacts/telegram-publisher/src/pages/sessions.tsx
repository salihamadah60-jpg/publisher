import React, { useState } from "react";
import {
  useListSessions,
  useRequestCode,
  useVerifySession,
  useDeleteSession,
  useSyncSessionGroups,
  getListSessionsQueryKey,
  getListGroupsQueryKey,
  getGetGroupsStatsQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useQueryClient } from "@tanstack/react-query";
import { Phone, Smartphone, Trash2, Plus, RefreshCw, Users, Info, ShieldCheck, RotateCcw, Wifi, WifiOff, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";

export default function SessionsPage() {
  const { data: sessions, isLoading } = useListSessions();
  const deleteSession = useDeleteSession();
  const syncGroups = useSyncSessionGroups();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [pingStatuses, setPingStatuses] = useState<Record<string, { pinging: boolean; connected?: boolean; reason?: string; simulated?: boolean }>>({});

  const handlePing = async (id: string) => {
    setPingStatuses(prev => ({ ...prev, [id]: { pinging: true } }));
    try {
      const res = await fetch(`/api/sessions/${id}/ping`);
      const data = await res.json();
      setPingStatuses(prev => ({ ...prev, [id]: { pinging: false, ...data } }));
    } catch {
      setPingStatuses(prev => ({ ...prev, [id]: { pinging: false, connected: false, reason: "تعذّر الاتصال بالخادم" } }));
    }
  };

  const handleDelete = (id: string) => {
    deleteSession.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "تم الحذف بنجاح", description: "تم إزالة الجلسة من النظام", duration: 20000 });
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
      }
    });
  };

  const handleSync = (id: string, sessionName: string) => {
    setSyncingId(id);
    syncGroups.mutate({ id }, {
      onSuccess: (data) => {
        toast({ title: "تمت المزامنة بنجاح", description: data.message, duration: 20000 });
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListGroupsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetGroupsStatsQueryKey() });
      },
      onError: () => {
        toast({ variant: "destructive", title: "فشل المزامنة", description: `تعذّر جلب المجموعات لـ ${sessionName}`, duration: 20000 });
      },
      onSettled: () => setSyncingId(null),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">الحسابات والجلسات</h1>
          <p className="text-muted-foreground mt-2">إدارة حسابات تيليجرام للرصد والنشر</p>
        </div>
        <AddSessionDialog />
      </div>

      <Alert className="border-amber-200 bg-amber-50">
        <Info className="h-4 w-4 text-amber-600" />
        <AlertDescription className="text-amber-800 text-sm">
          <strong>لتفعيل الاتصال الحقيقي بتيليجرام:</strong> أضف متغيري البيئة{" "}
          <code className="bg-amber-100 px-1 rounded text-xs">TELEGRAM_API_ID</code> و{" "}
          <code className="bg-amber-100 px-1 rounded text-xs">TELEGRAM_API_HASH</code> من{" "}
          <a href="https://my.telegram.org/apps" target="_blank" rel="noreferrer" className="underline font-medium">my.telegram.org/apps</a>.
          بدونهما يعمل النظام في وضع المحاكاة التلقائية.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {isLoading
          ? Array(3).fill(0).map((_, i) => (
              <Card key={i} className="shadow-sm">
                <CardContent className="p-6"><div className="h-28 bg-muted animate-pulse rounded-md" /></CardContent>
              </Card>
            ))
          : (Array.isArray(sessions) ? sessions : []).map(session => (
              <Card key={session.id} className="shadow-sm relative overflow-hidden group hover:shadow-md transition-shadow">
                <div className={`absolute top-0 right-0 w-1.5 h-full rounded-r ${
                  session.status === "ACTIVE" ? "bg-green-500" :
                  session.status === "BANNED" ? "bg-red-500" :
                  session.status === "PENDING_OTP" ? "bg-yellow-500" : "bg-gray-400"
                }`} />
                <CardContent className="p-5 pr-6">
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-base truncate">{session.sessionName}</h3>
                      <div className="flex items-center text-muted-foreground text-xs mt-0.5">
                        <Phone className="w-3 h-3 ml-1 shrink-0" />
                        <span dir="ltr">{session.phone}</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 mr-2">
                      <Badge variant="outline" className={
                        session.accountType === "SCOUT"
                          ? "bg-indigo-50 text-indigo-700 border-indigo-200 text-xs"
                          : "bg-purple-50 text-purple-700 border-purple-200 text-xs"
                      }>
                        {session.accountType === "SCOUT" ? "كشاف" : "منفذ"}
                      </Badge>
                      <Badge variant="outline" className={`text-xs ${
                        session.status === "ACTIVE" ? "bg-green-50 text-green-700 border-green-200" :
                        session.status === "BANNED" ? "bg-red-50 text-red-700 border-red-200" :
                        session.status === "PENDING_OTP" ? "bg-yellow-50 text-yellow-700 border-yellow-200" :
                        "bg-gray-50 text-gray-600 border-gray-200"
                      }`}>
                        {session.status === "ACTIVE" ? "نشط" :
                         session.status === "BANNED" ? "محظور" :
                         session.status === "PENDING_OTP" ? "ينتظر OTP" : "معطل"}
                      </Badge>
                    </div>
                  </div>

                  <div className="space-y-3 mt-4">
                    <div>
                      <div className="flex justify-between text-xs mb-1 text-muted-foreground">
                        <span>الحد اليومي ({session.dailyPostsSent ?? 0}/{session.maxDailyLimit ?? 40})</span>
                        <span className="font-medium text-primary">
                          {Math.round(((session.dailyPostsSent ?? 0) / (session.maxDailyLimit ?? 40)) * 100)}%
                        </span>
                      </div>
                      <Progress value={((session.dailyPostsSent ?? 0) / (session.maxDailyLimit ?? 40)) * 100} className="h-1.5" />
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/30 px-2.5 py-1.5 rounded-md">
                      <Users className="w-3.5 h-3.5 shrink-0 text-primary/70" />
                      <span className="font-medium text-foreground/80">
                        {(session.syncedGroupsCount ?? 0) > 0
                          ? `${session.syncedGroupsCount} مجموعة مزامَنة`
                          : "لم تتم مزامنة المجموعات بعد"}
                      </span>
                    </div>

                    {/* Ping status row */}
                    {pingStatuses[session.id] && !pingStatuses[session.id].pinging && (
                      <div className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-md ${
                        pingStatuses[session.id].connected
                          ? "bg-green-50 text-green-700"
                          : "bg-red-50 text-red-700"
                      }`}>
                        {pingStatuses[session.id].connected
                          ? <Wifi className="w-3 h-3 shrink-0" />
                          : <WifiOff className="w-3 h-3 shrink-0" />
                        }
                        <span className="truncate">
                          {pingStatuses[session.id].simulated && "🔵 "}
                          {pingStatuses[session.id].reason}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-border/50">
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Smartphone className="w-3 h-3" />
                        <span className="truncate max-w-[120px]">{session.deviceModel}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {session.status === "ACTIVE" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs text-emerald-600 border-emerald-300 hover:bg-emerald-50"
                              onClick={() => handlePing(session.id)}
                              disabled={pingStatuses[session.id]?.pinging}
                              title="فحص الاتصال الحقيقي بتيليجرام"
                            >
                              {pingStatuses[session.id]?.pinging
                                ? <Loader2 className="w-3 h-3 animate-spin" />
                                : <Wifi className="w-3 h-3" />
                              }
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs text-primary border-primary/30 hover:bg-primary/5"
                              onClick={() => handleSync(session.id, session.sessionName)}
                              disabled={syncingId === session.id}
                            >
                              <RefreshCw className={`w-3 h-3 ml-1 ${syncingId === session.id ? "animate-spin" : ""}`} />
                              {syncingId === session.id ? "جاري..." : "مزامنة"}
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                          onClick={() => handleDelete(session.id)}
                          disabled={deleteSession.isPending}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}

        {!isLoading && (!Array.isArray(sessions) || sessions.length === 0) && (
          <div className="col-span-3 text-center py-16 text-muted-foreground">
            <ShieldCheck className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p className="text-lg font-medium mb-2">لا توجد جلسات بعد</p>
            <p className="text-sm">أضف أول حساب تيليجرام للبدء في النشر</p>
          </div>
        )}
      </div>
    </div>
  );
}

function AddSessionDialog() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"phone" | "code" | "2fa">("phone");
  const [phone, setPhone] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [code, setCode] = useState("");
  const [password2fa, setPassword2fa] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [accountType, setAccountType] = useState<"SCOUT" | "EXECUTOR">("EXECUTOR");
  const [resending, setResending] = useState(false);

  const requestMutation = useRequestCode();
  const verifyMutation = useVerifySession();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const reset = () => { setStep("phone"); setPhone(""); setCode(""); setPassword2fa(""); setSessionId(""); setSessionName(""); setResending(false); };

  const handleRequest = () => {
    requestMutation.mutate({ data: { phone, accountType, sessionName: sessionName || undefined } }, {
      onSuccess: (data) => {
        setSessionId(data.sessionId);
        setStep("code");
        toast({ title: "تم الإرسال", description: data.message ?? "أدخل الرمز المُرسَل لتيليجرام", duration: 20000 });
      },
      onError: () => toast({ variant: "destructive", title: "خطأ في الإرسال", description: "تحقق من رقم الهاتف وحاول مجدداً", duration: 20000 })
    });
  };

  const handleResendCode = async () => {
    if (!sessionId) return;
    setResending(true);
    setCode("");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/resend-code`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        toast({ title: "تم إعادة الإرسال", description: data.message ?? "تم إرسال رمز جديد إلى تيليجرام", duration: 20000 });
      } else {
        toast({ variant: "destructive", title: "فشل إعادة الإرسال", description: data.error ?? "حاول مجدداً", duration: 20000 });
      }
    } catch {
      toast({ variant: "destructive", title: "خطأ في الشبكة", description: "تأكد من الاتصال وحاول مجدداً", duration: 20000 });
    } finally {
      setResending(false);
    }
  };

  const handleVerify = (with2fa = false) => {
    verifyMutation.mutate({
      data: {
        sessionId,
        code,
        password2fa: with2fa ? password2fa : undefined,
      }
    }, {
      onSuccess: (data: { syncedGroupsCount?: number }) => {
        toast({ title: "تم التحقق بنجاح!", description: `تمت إضافة الجلسة وجلب ${data.syncedGroupsCount ?? 0} مجموعة`, duration: 20000 });
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListGroupsQueryKey() });
        setOpen(false);
        reset();
      },
      onError: (err: unknown) => {
        const raw = (err as { response?: { data?: { error?: string } }; message?: string });
        const serverMsg: string = raw?.response?.data?.error ?? raw?.message ?? "";

        if (serverMsg.includes("2FA_REQUIRED") || serverMsg.includes("SESSION_PASSWORD_NEEDED") || serverMsg.includes("2FA")) {
          setStep("2fa");
          toast({ title: "مطلوب كلمة مرور ثنائية", description: "هذا الحساب محمي بـ 2FA. أدخل كلمة المرور.", duration: 20000 });
        } else if (serverMsg.includes("PHONE_CODE_EXPIRED") || serverMsg.includes("SESSION_LOST") || serverMsg.includes("OTP_EXPIRED")) {
          toast({ variant: "destructive", title: "انتهت صلاحية الرمز", description: "انتهت مدة الرمز (5 دقائق). اضغط 'إعادة إرسال الرمز'.", duration: 20000 });
        } else if (serverMsg.includes("PHONE_CODE_INVALID")) {
          toast({ variant: "destructive", title: "رمز خاطئ", description: "الرمز المدخل غير صحيح. تحقق من آخر رسالة وصلتك على تيليجرام.", duration: 20000 });
        } else if (serverMsg.includes("FLOOD_WAIT")) {
          toast({ variant: "destructive", title: "انتظر قليلاً", description: "طلبات كثيرة — انتظر بضع دقائق وأعد المحاولة.", duration: 20000 });
        } else {
          toast({ variant: "destructive", title: "خطأ في التحقق", description: serverMsg || "حدث خطأ غير متوقع. أعد المحاولة.", duration: 20000 });
        }
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm">
          <Plus className="ml-2 w-4 h-4" /> إضافة حساب
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle>
            {step === "phone" ? "إضافة حساب تيليجرام جديد" :
             step === "code" ? "أدخل رمز التحقق" :
             "مصادقة ثنائية (2FA)"}
          </DialogTitle>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {step === "phone" && (
            <>
              <div className="space-y-2">
                <Label>اسم الجلسة (اختياري)</Label>
                <Input value={sessionName} onChange={e => setSessionName(e.target.value)} placeholder="مثال: حساب سالي - iPhone 14" />
              </div>
              <div className="space-y-2">
                <Label>رقم الهاتف (مع رمز الدولة)</Label>
                <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+966xxxxxxxxx" dir="ltr" className="text-left" />
              </div>
              <div className="space-y-2">
                <Label>نوع الحساب</Label>
                <Select value={accountType} onValueChange={(v: "SCOUT" | "EXECUTOR") => setAccountType(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXECUTOR">حساب نشر — يرسل الإعلانات لمجموعاته</SelectItem>
                    <SelectItem value="SCOUT">حساب كشاف — للمراقبة والفحص المسبق</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button className="w-full" onClick={handleRequest} disabled={!phone || requestMutation.isPending}>
                {requestMutation.isPending ? "جاري الإرسال..." : "إرسال رمز التحقق"}
              </Button>
            </>
          )}

          {step === "code" && (
            <>
              <Alert className="border-blue-200 bg-blue-50">
                <AlertDescription className="text-blue-800 text-sm">
                  تم إرسال رمز التحقق إلى <strong dir="ltr">{phone}</strong> عبر تيليجرام.
                </AlertDescription>
              </Alert>
              <div className="space-y-2">
                <Label>رمز التحقق</Label>
                <Input
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  placeholder="12345"
                  dir="ltr"
                  className="text-center tracking-[0.5em] text-xl font-bold"
                  maxLength={6}
                  onKeyDown={e => { if (e.key === "Enter" && code.length >= 4) handleVerify(false); }}
                />
              </div>
              <Button className="w-full" onClick={() => handleVerify(false)} disabled={!code || verifyMutation.isPending}>
                {verifyMutation.isPending ? "جاري التحقق وجلب المجموعات..." : "تأكيد وإضافة"}
              </Button>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1 text-sm"
                  onClick={handleResendCode}
                  disabled={resending}
                >
                  <RotateCcw className={`w-3.5 h-3.5 ml-1.5 ${resending ? "animate-spin" : ""}`} />
                  {resending ? "جاري الإرسال..." : "إعادة إرسال الرمز"}
                </Button>
                <Button variant="ghost" className="flex-1 text-sm" onClick={() => setStep("phone")}>رجوع</Button>
              </div>
            </>
          )}

          {step === "2fa" && (
            <>
              <Alert className="border-amber-200 bg-amber-50">
                <AlertDescription className="text-amber-800 text-sm">
                  هذا الحساب محمي بكلمة مرور المصادقة الثنائية. أدخل كلمة المرور الخاصة بك.
                </AlertDescription>
              </Alert>
              <div className="space-y-2">
                <Label>كلمة مرور 2FA</Label>
                <Input value={password2fa} onChange={e => setPassword2fa(e.target.value)} type="password" placeholder="كلمة المرور الثنائية" />
              </div>
              <Button className="w-full" onClick={() => handleVerify(true)} disabled={!password2fa || verifyMutation.isPending}>
                {verifyMutation.isPending ? "جاري التحقق..." : "تأكيد وإضافة"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
