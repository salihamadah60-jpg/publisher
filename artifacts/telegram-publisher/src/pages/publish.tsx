import React, { useState, useEffect } from "react";
import {
  useStartPublishing,
  useStopPublishing,
  useGetPublishStatus,
  useGetPublishLogs,
  useListAds,
  useListSessions,
  useListGroups,
  getGetPublishStatusQueryKey,
  getGetPublishLogsQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Play, Square, ExternalLink, CheckCircle2, XCircle, AlertCircle, Users, Info, ChevronDown, ChevronUp, Radio } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";

export default function PublishPage() {
  const { data: status } = useGetPublishStatus({
    query: { queryKey: getGetPublishStatusQueryKey(), refetchInterval: 5000 }
  });
  const { data: logs } = useGetPublishLogs();
  const { data: ads } = useListAds();
  const { data: sessions } = useListSessions();
  const { data: allGroups } = useListGroups();

  const [adId, setAdId] = useState("");
  const [variantIndex, setVariantIndex] = useState<number | "original">("original");
  const [delayMin, setDelayMin] = useState("60");
  const [delayMax, setDelayMax] = useState("120");
  const [allowScouts, setAllowScouts] = useState(false);

  // Session & Group selection
  const [selectedSessionIds, setSelectedSessionIds] = useState<Set<string>>(new Set());
  const [useAllSessions, setUseAllSessions] = useState(true);
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set());
  const [useAllGroups, setUseAllGroups] = useState(true);
  const [expandedSessions, setExpandedSessions] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(false);

  const startMutation = useStartPublishing();
  const stopMutation = useStopPublishing();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const isRunning = status?.isRunning ?? false;

  const activeSessions = (Array.isArray(sessions) ? sessions : []).filter(s =>
    s.status === "ACTIVE" && (s.accountType === "EXECUTOR" || (allowScouts && s.accountType === "SCOUT"))
  );

  const eligibleSessions = useAllSessions
    ? activeSessions
    : activeSessions.filter(s => selectedSessionIds.has(s.id));

  const selectedAd = ads?.find(a => a.id === adId);
  const adVariants = selectedAd?.variants ?? [];

  const progressPct = status?.totalGroups
    ? Math.round(((status.publishedCount ?? 0) / status.totalGroups) * 100)
    : 0;

  const toggleSession = (id: string) => {
    setSelectedSessionIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleGroup = (id: string) => {
    setSelectedGroupIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // Compute groups visible for selected sessions
  const sessionGroupsMap: Record<string, typeof allGroups> = {};
  for (const session of eligibleSessions) {
    const groups = allGroups?.filter(g =>
      (g.memberSessions ?? []).includes(session.id) && g.canSendMessages
    ) ?? [];
    sessionGroupsMap[session.id] = groups;
  }

  const uniqueGroupIds = new Set<string>();
  const uniqueGroups = (Array.isArray(allGroups) ? allGroups : []).filter(g => {
    if (!(g.memberSessions ?? []).some(sid => eligibleSessions.some(s => s.id === sid))) return false;
    if (!g.canSendMessages) return false;
    const key = g.telegramId ?? g.id;
    if (uniqueGroupIds.has(key)) return false;
    uniqueGroupIds.add(key);
    return true;
  });

  const handleSelectAllGroups = () => {
    if (selectedGroupIds.size === uniqueGroups.length) {
      setSelectedGroupIds(new Set());
    } else {
      setSelectedGroupIds(new Set(uniqueGroups.map(g => g.id)));
    }
  };

  const handleStart = () => {
    if (!adId) {
      toast({ variant: "destructive", title: "اختر إعلاناً", description: "يجب اختيار إعلان للنشر أولاً", duration: 20000 });
      return;
    }

    const sessionIds = useAllSessions ? undefined : Array.from(selectedSessionIds);
    const groupIds = useAllGroups ? undefined : Array.from(selectedGroupIds);

    const varIdx = typeof variantIndex === "number" ? variantIndex : undefined;

    startMutation.mutate({
      data: {
        adId,
        sessionIds,
        groupIds,
        delayMin: parseInt(delayMin),
        delayMax: parseInt(delayMax),
        variantIndex: varIdx,
        allowScouts,
      }
    }, {
      onSuccess: (data) => {
        if (data.success) {
          toast({ title: "بدأت الحملة!", description: data.message, duration: 20000 });
          queryClient.invalidateQueries({ queryKey: getGetPublishStatusQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetPublishLogsQueryKey() });
        } else {
          toast({ variant: "destructive", title: "تنبيه", description: data.message, duration: 20000 });
        }
      },
      onError: (err: unknown) => {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "حدث خطأ. حاول مجدداً.";
        toast({ variant: "destructive", title: "فشل بدء الحملة", description: msg, duration: 20000 });
      }
    });
  };

  const handleStop = () => {
    stopMutation.mutate(undefined, {
      onSuccess: () => {
        toast({ title: "تم الإيقاف", description: "تم إيقاف الحملة بنجاح.", duration: 20000 });
        queryClient.invalidateQueries({ queryKey: getGetPublishStatusQueryKey() });
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">نشر الإعلانات</h1>
          <p className="text-muted-foreground mt-2">إدارة حملات النشر على مجموعات تيليجرام</p>
        </div>
      </div>

      {isRunning && (
        <Card className="border-primary/30 bg-primary/5 shadow-sm">
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
                <span className="font-semibold text-sm">الحملة تعمل الآن</span>
              </div>
              <Button variant="destructive" size="sm" onClick={handleStop} disabled={stopMutation.isPending}>
                <Square className="w-3.5 h-3.5 ml-1" /> إيقاف
              </Button>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-xs text-muted-foreground mb-1">
                <span>{status?.currentGroup ? `جاري النشر في: ${status.currentGroup}` : "جاري المعالجة..."}</span>
                <span className="font-medium">{status?.publishedCount ?? 0} / {status?.totalGroups ?? 0} مجموعة ({progressPct}%)</span>
              </div>
              <Progress value={progressPct} className="h-2" />
              <div className="flex gap-4 text-xs text-muted-foreground pt-1">
                <span className="text-green-600 font-medium">✓ {status?.publishedCount ?? 0} نجح</span>
                <span className="text-red-500 font-medium">✗ {status?.failedCount ?? 0} فشل</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">

        {/* ─── Settings Panel ─────────────────────────────────── */}
        <div className="lg:col-span-2 space-y-5">

          {/* Ad Selection */}
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">1. اختيار الإعلان</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>الإعلان</Label>
                <Select value={adId} onValueChange={setAdId} disabled={isRunning}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر إعلاناً للنشر" />
                  </SelectTrigger>
                  <SelectContent>
                    {ads?.map(ad => (
                      <SelectItem key={ad.id} value={ad.id}>
                        {ad.title} {(ad.variants?.length ?? 0) > 0 && `(${ad.variants?.length} صيغة)`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedAd && (
                <div className="space-y-2">
                  <Label>الصيغة المستخدمة في النشر</Label>
                  <div className="border border-border rounded-lg divide-y divide-border max-h-52 overflow-y-auto">
                    <label className="flex items-start gap-3 p-3 cursor-pointer hover:bg-muted/30 transition-colors">
                      <input
                        type="radio"
                        name="variant"
                        checked={variantIndex === "original"}
                        onChange={() => setVariantIndex("original")}
                        className="mt-0.5 accent-primary"
                        disabled={isRunning}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-semibold">النص الأصلي</span>
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">أصلي</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2">{selectedAd.originalText}</p>
                      </div>
                    </label>
                    {adVariants.map((v, idx) => (
                      <label key={idx} className="flex items-start gap-3 p-3 cursor-pointer hover:bg-muted/30 transition-colors">
                        <input
                          type="radio"
                          name="variant"
                          checked={variantIndex === idx}
                          onChange={() => setVariantIndex(idx)}
                          className="mt-0.5 accent-primary"
                          disabled={isRunning}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-semibold">صيغة {idx + 1}</span>
                            {v.strategy && <span className="text-[10px] text-muted-foreground/70 italic">{v.strategy}</span>}
                            <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${
                              v.status === "SAFE" ? "bg-green-50 text-green-700 border-green-200" :
                              v.status === "BLOCKED" ? "bg-red-50 text-red-700 border-red-200" :
                              "bg-gray-50 text-gray-500 border-gray-200"
                            }`}>
                              {v.status === "SAFE" ? "آمنة" : v.status === "BLOCKED" ? "محظورة" : "غير مختبرة"}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-2">{v.text}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                  {adVariants.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-2">لا توجد صيغ — استخدم زر "توليد ذكي" في صفحة الإعلانات</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Session Selection */}
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">2. الحسابات</CardTitle>
              <CardDescription className="text-xs">اختر الحسابات التي ستُنشر من خلالها</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={useAllSessions}
                    onCheckedChange={(v) => setUseAllSessions(!!v)}
                    disabled={isRunning}
                  />
                  <span className="text-sm">جميع الحسابات النشطة ({activeSessions.length})</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer mr-4">
                  <Checkbox
                    checked={allowScouts}
                    onCheckedChange={(v) => setAllowScouts(!!v)}
                    disabled={isRunning}
                  />
                  <span className="text-sm text-indigo-600">تضمين حسابات الكشافة</span>
                </label>
              </div>

              {!useAllSessions && (
                <div className="border border-border rounded-lg divide-y divide-border max-h-44 overflow-y-auto">
                  {activeSessions.map(session => (
                    <label key={session.id} className="flex items-center gap-3 p-2.5 cursor-pointer hover:bg-muted/20">
                      <Checkbox
                        checked={selectedSessionIds.has(session.id)}
                        onCheckedChange={() => toggleSession(session.id)}
                        disabled={isRunning}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium truncate">{session.sessionName}</span>
                          <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${session.accountType === "SCOUT" ? "text-indigo-600 border-indigo-200" : "text-purple-600 border-purple-200"}`}>
                            {session.accountType === "SCOUT" ? "كشاف" : "منفذ"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{session.syncedGroupsCount ?? 0} مجموعة</p>
                      </div>
                    </label>
                  ))}
                  {activeSessions.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-3">لا توجد حسابات نشطة</p>
                  )}
                </div>
              )}

              {!useAllSessions && activeSessions.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  تم اختيار {selectedSessionIds.size} من {activeSessions.length} حساب
                </p>
              )}
            </CardContent>
          </Card>

          {/* Group Selection */}
          {uniqueGroups.length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">3. المجموعات</CardTitle>
                <CardDescription className="text-xs">{uniqueGroups.length} مجموعة فريدة متاحة</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={useAllGroups}
                    onCheckedChange={(v) => setUseAllGroups(!!v)}
                    disabled={isRunning}
                  />
                  <span className="text-sm">جميع المجموعات ({uniqueGroups.length})</span>
                </label>

                {!useAllGroups && (
                  <>
                    <div className="flex gap-2 items-center">
                      <Button variant="outline" size="sm" className="text-xs h-7" onClick={handleSelectAllGroups} disabled={isRunning}>
                        {selectedGroupIds.size === uniqueGroups.length ? "إلغاء تحديد الكل" : "تحديد الكل"}
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        {selectedGroupIds.size} محددة
                      </span>
                    </div>

                    <div className="border border-border rounded-lg divide-y divide-border max-h-56 overflow-y-auto">
                      {uniqueGroups.map(group => (
                        <label key={group.id} className="flex items-center gap-3 p-2.5 cursor-pointer hover:bg-muted/20">
                          <Checkbox
                            checked={selectedGroupIds.has(group.id)}
                            onCheckedChange={() => toggleGroup(group.id)}
                            disabled={isRunning}
                          />
                          <div className="flex-1 min-w-0">
                            <span className="text-sm truncate block">{group.groupName}</span>
                            <span className="text-xs text-muted-foreground">
                              {group.membersCount ? `${group.membersCount.toLocaleString()} عضو` : ""}
                              {group.groupUsername ? ` • @${group.groupUsername}` : ""}
                            </span>
                          </div>
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {/* Delay Settings */}
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{uniqueGroups.length > 0 ? "4." : "3."} التأخير بين الرسائل</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>الحد الأدنى (ثانية)</Label>
                  <Input
                    type="number"
                    value={delayMin}
                    onChange={e => setDelayMin(e.target.value)}
                    min="5"
                    disabled={isRunning}
                    dir="ltr"
                    className="text-left"
                  />
                </div>
                <div className="space-y-2">
                  <Label>الحد الأقصى (ثانية)</Label>
                  <Input
                    type="number"
                    value={delayMax}
                    onChange={e => setDelayMax(e.target.value)}
                    min="5"
                    disabled={isRunning}
                    dir="ltr"
                    className="text-left"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                التأخير العشوائي يحاكي السلوك البشري ويقلل احتمال الحظر
              </p>
            </CardContent>
          </Card>
        </div>

        {/* ─── Sidebar: Summary + Logs ─────────────────────── */}
        <div className="space-y-5">
          {/* Summary Card */}
          <Card className="shadow-sm sticky top-4">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">ملخص الحملة</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-sm space-y-2">
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground">الإعلان</span>
                  <span className="font-medium truncate max-w-[120px] text-right">{selectedAd?.title ?? "—"}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground">الصيغة</span>
                  <span className="font-medium">
                    {variantIndex === "original" ? "الأصلي" : `صيغة ${(variantIndex as number) + 1}`}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground">الحسابات</span>
                  <span className="font-medium">{useAllSessions ? activeSessions.length : selectedSessionIds.size}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-muted-foreground">الكشافة</span>
                  <span className="font-medium">{allowScouts ? "✓ مُدرجة" : "—"}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">المجموعات</span>
                  <span className="font-medium">{uniqueGroups.length > 0 ? (useAllGroups ? uniqueGroups.length : selectedGroupIds.size) : "—"}</span>
                </div>
              </div>

              {!isRunning ? (
                <Button
                  className="w-full bg-primary hover:bg-primary/90"
                  onClick={handleStart}
                  disabled={!adId || startMutation.isPending}
                >
                  <Play className="w-4 h-4 ml-2 fill-current" />
                  {startMutation.isPending ? "جاري البدء..." : "بدء النشر"}
                </Button>
              ) : (
                <Button variant="destructive" className="w-full" onClick={handleStop} disabled={stopMutation.isPending}>
                  <Square className="w-4 h-4 ml-2" />
                  إيقاف الحملة
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Per-session progress */}
          {isRunning && status?.sessionProgress && Object.keys(status.sessionProgress).length > 0 && (
            <Card className="shadow-sm">
              <CardHeader className="pb-3"><CardTitle className="text-sm">تقدم كل حساب</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {Object.values(status.sessionProgress).map((sp: { sessionId: string; sessionName: string; publishedCount: number; totalGroups: number; failedCount: number; done: boolean; currentGroup: string | null }) => (
                  <div key={sp.sessionId} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="truncate max-w-[100px] font-medium">{sp.sessionName}</span>
                      <span className="text-muted-foreground">{sp.publishedCount}/{sp.totalGroups}</span>
                    </div>
                    <Progress value={sp.totalGroups ? (sp.publishedCount / sp.totalGroups) * 100 : 0} className="h-1.5" />
                    {sp.currentGroup && <p className="text-[10px] text-muted-foreground truncate">{sp.currentGroup}</p>}
                    {sp.done && <p className="text-[10px] text-green-600">✓ اكتمل</p>}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* ─── Publish Logs ─────────────────────────────────── */}
      {logs && logs.length > 0 && (
        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">سجل النشر الأخير</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {logs.map((log) => (
                <div key={log.id} className="flex items-center gap-3 text-sm py-1.5 border-b border-border/30 last:border-0">
                  {log.status === "SUCCESS"
                    ? <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
                    : log.status === "BLOCKED"
                    ? <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                    : <XCircle className="w-4 h-4 text-red-400 shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <span className="font-medium truncate block">{log.groupName}</span>
                    <span className="text-xs text-muted-foreground">
                      {log.sessionName} • {new Date(log.timestamp).toLocaleTimeString("ar")}
                      {log.errorMessage && ` • ${log.errorMessage}`}
                    </span>
                  </div>
                  {log.messageLink && (
                    <a href={log.messageLink} target="_blank" rel="noreferrer" className="shrink-0">
                      <ExternalLink className="w-3.5 h-3.5 text-primary/70 hover:text-primary" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
