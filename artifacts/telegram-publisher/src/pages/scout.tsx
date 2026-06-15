import React, { useState } from "react";
import {
  useGetScoutReports,
  useRunPreflight,
  useGetSandboxStatus,
  useInitSandbox,
  useListAds,
  useListBots,
  useListSessions,
  getGetScoutReportsQueryKey,
  getGetSandboxStatusQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Eye, Activity, Clock, ShieldAlert, FileText, Play, Lightbulb, CheckCircle2, XCircle, FlaskConical, Plus, Wifi, WifiOff, Link, ShieldCheck, Loader2, UserCog } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";

export default function ScoutPage() {
  const { data: reports, isLoading: reportsLoading } = useGetScoutReports();
  const { data: sandboxStatus } = useGetSandboxStatus();
  const { data: ads } = useListAds();
  const { data: bots } = useListBots();
  const { data: sessions } = useListSessions();

  const preflightMutation = useRunPreflight();
  const initSandboxMutation = useInitSandbox();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedAdId, setSelectedAdId] = useState("");
  const [scoutSessionId, setScoutSessionId] = useState("__none__");
  const [preflightResult, setPreflightResult] = useState<{
    safe: boolean;
    message: string;
    detectedTriggers: string[];
    method?: string;
  } | null>(null);
  const [initScoutId, setInitScoutId] = useState("");
  const [linkGroupId, setLinkGroupId] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [linking, setLinking] = useState(false);
  const [addBotsSessionId, setAddBotsSessionId] = useState("");
  const [addingBots, setAddingBots] = useState(false);
  const [botsResult, setBotsResult] = useState<{ bot: string; added: boolean; isAdmin: boolean; error?: string }[] | null>(null);

  const handleLinkSandbox = async () => {
    if (!linkGroupId.trim()) return;
    setLinking(true);
    try {
      const res = await fetch("/api/scout/sandbox/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: linkGroupId.trim(), groupTitle: linkTitle.trim() || "Sandbox (ربط يدوي)" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "فشل الربط");
      toast({ title: "✅ تم ربط المجموعة", description: `تم ربط مجموعة الاختبار: ${data.groupTitle}`, duration: 10000 });
      setLinkGroupId("");
      setLinkTitle("");
      queryClient.invalidateQueries({ queryKey: getGetSandboxStatusQueryKey() });
    } catch (err) {
      toast({ variant: "destructive", title: "فشل الربط", description: err instanceof Error ? err.message : "خطأ غير معروف" });
    } finally {
      setLinking(false);
    }
  };

  const handleAddBots = async () => {
    if (!addBotsSessionId) return;
    setAddingBots(true);
    setBotsResult(null);
    try {
      const res = await fetch("/api/scout/sandbox/add-bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scoutSessionId: addBotsSessionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "فشل إضافة البوتات");
      setBotsResult(data.results);
      const successCount = (data.results as { isAdmin: boolean }[]).filter(r => r.isAdmin).length;
      toast({ title: `تم إضافة ${successCount}/${data.results.length} بوت كمشرف`, duration: 10000 });
    } catch (err) {
      toast({ variant: "destructive", title: "فشل إضافة البوتات", description: err instanceof Error ? err.message : "خطأ" });
    } finally {
      setAddingBots(false);
    }
  };

  const scoutSessions = (Array.isArray(sessions) ? sessions : []).filter(s => s.accountType === "SCOUT" && s.status === "ACTIVE");

  const handlePreflight = () => {
    const ad = ads?.find(a => a.id === selectedAdId);
    if (!ad) {
      toast({ variant: "destructive", title: "اختر إعلاناً أولاً", duration: 20000 });
      return;
    }

    const botUsernames = (Array.isArray(bots) ? bots : []).map(b => b.botUsername);
    const payload: Parameters<typeof preflightMutation.mutate>[0]["data"] = {
      adText: ad.originalText,
      botUsernames,
    };
    if (scoutSessionId && scoutSessionId !== "__none__") payload.scoutSessionId = scoutSessionId;

    setPreflightResult(null);
    preflightMutation.mutate({ data: payload }, {
      onSuccess: (data) => {
        const result = {
          safe: data.safe,
          message: data.message,
          detectedTriggers: data.detectedTriggers ?? [],
          method: (data as { method?: string }).method,
        };
        setPreflightResult(result);
        toast({
          title: data.safe ? "✅ الإعلان آمن للنشر" : "⚠️ تم رصد محتوى محظور",
          description: data.message,
          duration: 20000,
        });
        queryClient.invalidateQueries({ queryKey: getGetScoutReportsQueryKey() });
      },
      onError: () => toast({ variant: "destructive", title: "فشل الفحص", duration: 20000 })
    });
  };

  const handleInitSandbox = () => {
    if (!initScoutId) {
      toast({ variant: "destructive", title: "اختر حساباً للكشف أولاً", duration: 20000 });
      return;
    }

    initSandboxMutation.mutate({ data: { scoutSessionId: initScoutId } }, {
      onSuccess: (data) => {
        toast({
          title: "✅ تم إنشاء مجموعة الاختبار",
          description: `${data.groupTitle ?? "Sandbox"} — جاهزة للفحص الحقيقي`,
          duration: 20000,
        });
        queryClient.invalidateQueries({ queryKey: getGetSandboxStatusQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetScoutReportsQueryKey() });
      },
      onError: (err: unknown) => {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "فشل الإنشاء";
        toast({ variant: "destructive", title: "فشل إنشاء مجموعة الاختبار", description: msg, duration: 20000 });
      }
    });
  };

  const methodLabel = (method?: string) => {
    if (method === "real_telegram") return { text: "فحص حقيقي عبر تيليجرام", color: "text-blue-600", icon: <Wifi className="w-3.5 h-3.5 inline ml-1" /> };
    return { text: "فحص الكلمات المفتاحية (تقريبي)", color: "text-amber-600", icon: <WifiOff className="w-3.5 h-3.5 inline ml-1" /> };
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">الرصد والفحص المسبق</h1>
          <p className="text-muted-foreground mt-2">اختبار الإعلانات قبل النشر لتجنب البوتات الحارسة</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-5">

          {/* ─── Sandbox Status ─────────────────────────────── */}
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-blue-500" />
                <CardTitle className="text-base">مجموعة الاختبار (Sandbox)</CardTitle>
              </div>
              <CardDescription className="text-xs">
                مجموعة خاصة تُضاف إليها بوتات الحماية لاختبار الإعلانات قبل النشر الفعلي
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {sandboxStatus?.initialized ? (
                <Alert className="border-green-200 bg-green-50">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <AlertDescription className="text-green-800">
                    <strong>{sandboxStatus.groupTitle ?? "مجموعة Sandbox"}</strong> — جاهزة للفحص الحقيقي
                    <div className="flex gap-4 mt-1.5 text-xs text-green-700">
                      <span>🔬 {sandboxStatus.botCount ?? 0} بوت مُضاف</span>
                      <span>👤 {sandboxStatus.scoutCount ?? 0} حساب كشاف</span>
                    </div>
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert className="border-amber-200 bg-amber-50">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  <AlertDescription className="text-amber-800 text-sm">
                    لم يتم إنشاء مجموعة Sandbox بعد. الفحص الحالي يعتمد على الكلمات المفتاحية فقط (تقريبي).
                    أنشئ مجموعة Sandbox للحصول على فحص حقيقي عبر تيليجرام.
                  </AlertDescription>
                </Alert>
              )}

              {!sandboxStatus?.initialized && scoutSessions.length > 0 && (
                <div className="flex gap-3 items-end">
                  <div className="flex-1 space-y-2">
                    <Label>حساب الكشاف لإنشاء المجموعة</Label>
                    <Select value={initScoutId} onValueChange={setInitScoutId}>
                      <SelectTrigger>
                        <SelectValue placeholder="اختر حساب كشاف" />
                      </SelectTrigger>
                      <SelectContent>
                        {scoutSessions.map(s => (
                          <SelectItem key={s.id} value={s.id}>{s.sessionName}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    onClick={handleInitSandbox}
                    disabled={!initScoutId || initSandboxMutation.isPending}
                    className="shrink-0"
                  >
                    <Plus className="w-4 h-4 ml-1" />
                    {initSandboxMutation.isPending ? "جاري الإنشاء..." : "إنشاء Sandbox"}
                  </Button>
                </div>
              )}

              {scoutSessions.length === 0 && !sandboxStatus?.initialized && (
                <p className="text-xs text-muted-foreground text-center py-1">
                  أضف حساب كشاف (SCOUT) أولاً لإنشاء مجموعة Sandbox
                </p>
              )}

              {/* ─── Link existing group manually ─── */}
              <div className="border-t border-border/50 pt-4">
                <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1.5">
                  <Link className="w-3.5 h-3.5" />
                  ربط مجموعة موجودة يدوياً (إذا تم إنشاؤها مسبقاً في تيليجرام)
                </p>
                <div className="flex gap-2 items-end">
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs">معرف المجموعة (ID)</Label>
                    <Input
                      value={linkGroupId}
                      onChange={e => setLinkGroupId(e.target.value)}
                      placeholder="مثال: -1001234567890"
                      dir="ltr"
                      className="h-8 text-sm"
                    />
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs">اسم المجموعة (اختياري)</Label>
                    <Input
                      value={linkTitle}
                      onChange={e => setLinkTitle(e.target.value)}
                      placeholder="Sandbox"
                      className="h-8 text-sm"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-3 shrink-0 border-blue-300 text-blue-700 hover:bg-blue-50"
                    onClick={handleLinkSandbox}
                    disabled={!linkGroupId.trim() || linking}
                  >
                    {linking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link className="w-3.5 h-3.5" />}
                    <span className="mr-1 text-xs">{linking ? "..." : "ربط"}</span>
                  </Button>
                </div>
              </div>

              {/* ─── Add bots as admins ─── */}
              {sandboxStatus?.initialized && scoutSessions.length > 0 && (
                <div className="border-t border-border/50 pt-4 space-y-3">
                  <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <UserCog className="w-3.5 h-3.5" />
                    إضافة البوتات كمشرفين في مجموعة Sandbox
                  </p>
                  <div className="flex gap-2 items-end">
                    <div className="flex-1 space-y-1">
                      <Label className="text-xs">حساب الكشاف</Label>
                      <Select value={addBotsSessionId} onValueChange={setAddBotsSessionId}>
                        <SelectTrigger className="h-8 text-sm">
                          <SelectValue placeholder="اختر حساباً" />
                        </SelectTrigger>
                        <SelectContent>
                          {scoutSessions.map(s => (
                            <SelectItem key={s.id} value={s.id}>{s.sessionName}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      size="sm"
                      className="h-8 shrink-0 bg-primary/90 hover:bg-primary"
                      onClick={handleAddBots}
                      disabled={!addBotsSessionId || addingBots}
                    >
                      {addingBots ? <Loader2 className="w-3.5 h-3.5 ml-1 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 ml-1" />}
                      <span className="text-xs">{addingBots ? "جاري الإضافة..." : "إضافة كمشرفين"}</span>
                    </Button>
                  </div>
                  {botsResult && (
                    <div className="space-y-1">
                      {botsResult.map((r, i) => (
                        <div key={i} className={`flex items-center justify-between text-xs px-2 py-1 rounded-md ${r.isAdmin ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
                          <span className="font-mono">{r.bot}</span>
                          <span>{r.isAdmin ? "✅ مشرف" : r.added ? "✓ عضو فقط" : `❌ ${r.error?.slice(0, 50) ?? "فشل"}`}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* ─── Preflight Check ─────────────────────────────── */}
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-primary" />
                <CardTitle className="text-base">الفحص المسبق للإعلان</CardTitle>
              </div>
              <CardDescription className="text-xs">
                {sandboxStatus?.initialized
                  ? "يُرسل الإعلان إلى مجموعة Sandbox وينتظر 20 ثانية ليرى إذا حذفه البوت"
                  : "يفحص الكلمات المحظورة (فحص تقريبي — أنشئ Sandbox للفحص الحقيقي)"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>اختر الإعلان للفحص</Label>
                <Select value={selectedAdId} onValueChange={setSelectedAdId}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر إعلاناً" />
                  </SelectTrigger>
                  <SelectContent>
                    {ads?.map(ad => (
                      <SelectItem key={ad.id} value={ad.id}>{ad.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {scoutSessions.length > 0 && (
                <div className="space-y-2">
                  <Label>حساب الكشاف (لإرسال رسالة الاختبار)</Label>
                  <Select value={scoutSessionId} onValueChange={setScoutSessionId}>
                    <SelectTrigger>
                      <SelectValue placeholder="اختياري — للفحص الحقيقي" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">بدون — استخدم الفحص بالكلمات فقط</SelectItem>
                      {scoutSessions.map(s => (
                        <SelectItem key={s.id} value={s.id}>{s.sessionName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {preflightResult && (
                <Alert className={preflightResult.safe ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}>
                  {preflightResult.safe
                    ? <CheckCircle2 className="h-4 w-4 text-green-600" />
                    : <XCircle className="h-4 w-4 text-red-500" />}
                  <AlertDescription className={preflightResult.safe ? "text-green-800" : "text-red-700"}>
                    <p className="font-medium">{preflightResult.message}</p>
                    {preflightResult.detectedTriggers.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {preflightResult.detectedTriggers.map((t, i) => (
                          <Badge key={i} variant="destructive" className="text-xs">{t}</Badge>
                        ))}
                      </div>
                    )}
                    {preflightResult.method && (
                      <p className={`text-xs mt-1.5 ${methodLabel(preflightResult.method).color}`}>
                        {methodLabel(preflightResult.method).icon}
                        {methodLabel(preflightResult.method).text}
                      </p>
                    )}
                  </AlertDescription>
                </Alert>
              )}

              <Button
                className="w-full"
                onClick={handlePreflight}
                disabled={!selectedAdId || preflightMutation.isPending}
              >
                <Play className="w-4 h-4 ml-2 fill-current" />
                {preflightMutation.isPending
                  ? (sandboxStatus?.initialized && scoutSessionId ? "جاري الإرسال والانتظار 20 ثانية..." : "جاري الفحص...")
                  : "تشغيل الفحص المسبق"}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* ─── Sidebar: Tips & Stats ─────────────────────────── */}
        <div className="space-y-5">
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-500" /> استراتيجية الكشاف البديلة
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-xs text-muted-foreground space-y-2">
                <p>بدلاً من الانضمام لمجموعات الهدف بحسابات كشاف:</p>
                <ol className="list-decimal list-inside space-y-1 mr-2">
                  <li>أنشئ مجموعة Sandbox خاصة</li>
                  <li>أضف بوتات الحماية المستهدفة إليها</li>
                  <li>أرسل الإعلان واستظر 20 ثانية</li>
                  <li>إذا لم يُحذف → الإعلان آمن للنشر</li>
                </ol>
                <p className="text-blue-600 font-medium mt-2">هذا يجنبك الحظر من المجموعات الحقيقية.</p>
              </div>
            </CardContent>
          </Card>

          {(bots?.length ?? 0) > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-500" /> البوتات الحارسة
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {bots?.map(bot => (
                    <div key={bot.id} className="flex items-center justify-between text-xs">
                      <span className="font-mono">{bot.botUsername}</span>
                      <Badge variant="outline" className={`text-[10px] ${
                        bot.threatLevel === "HIGH" ? "text-red-600 border-red-200" :
                        bot.threatLevel === "MEDIUM" ? "text-amber-600 border-amber-200" :
                        "text-gray-500 border-gray-200"
                      }`}>
                        {bot.threatLevel === "HIGH" ? "عالي" : bot.threatLevel === "MEDIUM" ? "متوسط" : "منخفض"}
                      </Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* ─── Scout Reports ─────────────────────────────────── */}
      {(reports?.length ?? 0) > 0 && (
        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-primary" />
              <CardTitle className="text-base">سجل الرصد والفحص</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {reports?.map(report => (
                <div key={report.id} className="flex items-start gap-3 text-sm border-b border-border/30 pb-2 last:border-0">
                  <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                    report.actionObserved === "DELETED_MESSAGE" ? "bg-red-400" :
                    report.actionObserved === "BANNED_USER" ? "bg-red-600" :
                    "bg-amber-400"
                  }`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-primary">{report.botUsername}</span>
                      {report.groupName && <span className="text-xs text-muted-foreground">في {report.groupName}</span>}
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        {report.actionObserved === "DELETED_MESSAGE" ? "حُذفت الرسالة" :
                         report.actionObserved === "BANNED_USER" ? "حُظر المستخدم" :
                         report.actionObserved === "WARNED_USER" ? "تحذير" : "غير معروف"}
                      </Badge>
                    </div>
                    {report.triggerContent && (
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">{report.triggerContent}</p>
                    )}
                    <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                      {new Date(report.timestamp).toLocaleString("ar")}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {!reportsLoading && (!reports || reports.length === 0) && (
        <div className="text-center py-10 text-muted-foreground">
          <Eye className="w-10 h-10 mx-auto mb-3 opacity-25" />
          <p className="font-medium">لا توجد تقارير رصد بعد</p>
          <p className="text-sm mt-1">قم بتشغيل فحص مسبق لإعلان لبدء جمع البيانات</p>
        </div>
      )}
    </div>
  );
}
