import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  XCircle,
  Key,
  Plus,
  Trash2,
  RefreshCw,
  TestTube,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

// ─── Types ────────────────────────────────────────────────────────────────────

type Provider = "openrouter" | "gemini" | "github" | "groq" | "huggingface";
type KeyStatus = "available" | "daily_limit" | "permanent_fail" | "temporary_fail";

interface PoolKey {
  envName: string;
  provider: Provider;
  label?: string;
  source: "env" | "ui";
  status: KeyStatus;
  failReason?: string;
  retryAfterMs?: number;
}

interface StatusData {
  total: number;
  available: number;
  keys: PoolKey[];
}

interface StoredKey {
  id: string;
  provider: Provider;
  label: string;
  key: string;
  addedAt: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";

async function apiFetch(path: string, opts?: RequestInit) {
  const r = await fetch(`${BASE}/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (!r.ok && r.status !== 204) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${r.status}`);
  }
  if (r.status === 204) return null;
  return r.json();
}

const PROVIDER_META: Record<Provider, { label: string; color: string; renewable: string; envVar: string }> = {
  openrouter: { label: "OpenRouter", color: "bg-purple-100 text-purple-700", renewable: "يتطلب شراء رصيد", envVar: "OPENROUTER_API_KEY" },
  gemini:     { label: "Google Gemini", color: "bg-blue-100 text-blue-700", renewable: "مجاني — يتجدد يومياً", envVar: "GEMINI_API_KEY" },
  github:     { label: "GitHub GPT", color: "bg-gray-100 text-gray-700", renewable: "مجاني — يتجدد يومياً", envVar: "GITHUB_GPT" },
  groq:       { label: "Groq (Llama)", color: "bg-orange-100 text-orange-700", renewable: "مجاني — يتجدد يومياً", envVar: "GROQ_API_KEY" },
  huggingface:{ label: "HuggingFace", color: "bg-yellow-100 text-yellow-700", renewable: "مجاني — محدود", envVar: "HUGGINGFACE_TOKEN" },
};

function statusBadge(status: KeyStatus, retryAfterMs?: number) {
  if (status === "available")
    return <Badge className="bg-green-100 text-green-700 gap-1"><CheckCircle2 className="w-3 h-3" />متاح</Badge>;
  if (status === "daily_limit") {
    const h = retryAfterMs ? Math.ceil(retryAfterMs / 3600000) : "?";
    return <Badge className="bg-amber-100 text-amber-700 gap-1"><Clock className="w-3 h-3" />حد يومي (~{h}h)</Badge>;
  }
  if (status === "permanent_fail")
    return <Badge className="bg-red-100 text-red-700 gap-1"><XCircle className="w-3 h-3" />فشل دائم</Badge>;
  return <Badge className="bg-orange-100 text-orange-700 gap-1"><AlertCircle className="w-3 h-3" />مؤقت</Badge>;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AIKeysPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [form, setForm] = useState({ provider: "" as Provider | "", label: "", key: "" });
  const [showKey, setShowKey] = useState(false);

  // Queries
  const { data: status, isLoading: loadingStatus, refetch: refetchStatus } = useQuery<StatusData>({
    queryKey: ["ai-keys-status"],
    queryFn: () => apiFetch("/ai-keys/status"),
    refetchInterval: 15_000,
  });

  const { data: uiKeys, isLoading: loadingKeys } = useQuery<StoredKey[]>({
    queryKey: ["ai-keys-list"],
    queryFn: () => apiFetch("/ai-keys"),
  });

  // Mutations
  const addMutation = useMutation({
    mutationFn: (data: { provider: Provider; label: string; key: string }) =>
      apiFetch("/ai-keys", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      toast({ title: "تمت الإضافة", description: "تمت إضافة المفتاح بنجاح وتفعيله فوراً" });
      setForm({ provider: "", label: "", key: "" });
      qc.invalidateQueries({ queryKey: ["ai-keys-list"] });
      qc.invalidateQueries({ queryKey: ["ai-keys-status"] });
    },
    onError: (e: Error) => toast({ title: "خطأ", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/ai-keys/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast({ title: "تم الحذف", description: "تم حذف المفتاح من المجمع" });
      qc.invalidateQueries({ queryKey: ["ai-keys-list"] });
      qc.invalidateQueries({ queryKey: ["ai-keys-status"] });
    },
    onError: (e: Error) => toast({ title: "خطأ", description: e.message, variant: "destructive" }),
  });

  const resetMutation = useMutation({
    mutationFn: (envName: string) =>
      apiFetch("/ai-keys/reset", { method: "POST", body: JSON.stringify({ envName }) }),
    onSuccess: () => {
      toast({ title: "تمت إعادة التعيين" });
      qc.invalidateQueries({ queryKey: ["ai-keys-status"] });
    },
    onError: (e: Error) => toast({ title: "خطأ", description: e.message, variant: "destructive" }),
  });

  const [testResult, setTestResult] = useState<{ success: boolean; usedProvider?: string; usedKey?: string; sample?: string; error?: string } | null>(null);
  const testMutation = useMutation({
    mutationFn: () => apiFetch("/ai-keys/test", { method: "POST", body: JSON.stringify({}) }),
    onSuccess: (data) => {
      setTestResult(data);
      qc.invalidateQueries({ queryKey: ["ai-keys-status"] });
      toast({
        title: data.success ? "✅ الاتصال يعمل" : "❌ فشل الاختبار",
        description: data.success
          ? `استُخدم: ${PROVIDER_META[data.usedProvider as Provider]?.label ?? data.usedProvider} (${data.usedKey})`
          : data.error?.slice(0, 120),
        variant: data.success ? "default" : "destructive",
      });
    },
    onError: (e: Error) => toast({ title: "خطأ في الاختبار", description: e.message, variant: "destructive" }),
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.provider || !form.key.trim()) return;
    addMutation.mutate({ provider: form.provider as Provider, label: form.label || `${form.provider} key`, key: form.key.trim() });
  };

  const available = status?.available ?? 0;
  const total = status?.total ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <Key className="w-8 h-8 text-primary" />
          مفاتيح الذكاء الاصطناعي
        </h1>
        <p className="text-muted-foreground mt-2">
          إدارة مفاتيح API لمزودي الذكاء الاصطناعي. يتم تجربة المفاتيح بالترتيب تلقائياً عند الفشل.
        </p>
      </div>

      {/* Summary + Test */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-border shadow-sm">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">المفاتيح المتاحة</p>
                <p className="text-3xl font-bold text-green-600">{available}</p>
                <p className="text-xs text-muted-foreground">من أصل {total} مفتاح</p>
              </div>
              <CheckCircle2 className="w-10 h-10 text-green-500/30" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">ترتيب الأولوية</p>
                <div className="flex flex-wrap gap-1 mt-2">
                  {(["openrouter","gemini","github","groq","huggingface"] as Provider[]).map((p, i) => (
                    <span key={p} className={`text-xs px-2 py-0.5 rounded-full ${PROVIDER_META[p].color}`}>
                      {i + 1}. {PROVIDER_META[p].label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardContent className="pt-6 flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">اختبر جميع المفاتيح بالترتيب</p>
            <Button
              onClick={() => testMutation.mutate()}
              disabled={testMutation.isPending}
              className="w-full gap-2"
              variant={testResult?.success === false ? "destructive" : "default"}
            >
              {testMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <TestTube className="w-4 h-4" />}
              {testMutation.isPending ? "جاري الاختبار..." : "فحص جميع المفاتيح"}
            </Button>
            {testResult && (
              <div className={`text-xs p-2 rounded-lg ${testResult.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
                {testResult.success
                  ? `✅ نجح عبر: ${PROVIDER_META[testResult.usedProvider as Provider]?.label ?? testResult.usedProvider} — "${testResult.sample?.slice(0, 60)}"`
                  : `❌ ${testResult.error?.slice(0, 150)}`}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Add Key Form */}
        <Card className="border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Plus className="w-4 h-4 text-primary" />
              إضافة مفتاح جديد
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="space-y-1.5">
                <Label>المزود</Label>
                <Select
                  value={form.provider}
                  onValueChange={(v) => setForm(f => ({ ...f, provider: v as Provider }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="اختر مزود الذكاء الاصطناعي" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.entries(PROVIDER_META) as [Provider, typeof PROVIDER_META[Provider]][]).map(([key, meta]) => (
                      <SelectItem key={key} value={key}>
                        <div>
                          <span className="font-medium">{meta.label}</span>
                          <span className="text-xs text-muted-foreground mr-2">— {meta.renewable}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {form.provider && (
                  <p className="text-xs text-muted-foreground">
                    متغير البيئة: <code className="bg-muted px-1 rounded">{PROVIDER_META[form.provider].envVar}</code>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>اسم تعريفي (اختياري)</Label>
                <Input
                  placeholder="مثال: حساب جوجل الثاني"
                  value={form.label}
                  onChange={e => setForm(f => ({ ...f, label: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label>المفتاح</Label>
                <div className="relative">
                  <Input
                    type={showKey ? "text" : "password"}
                    placeholder={form.provider ? `أدخل ${PROVIDER_META[form.provider as Provider]?.label} API Key` : "أدخل المفتاح"}
                    value={form.key}
                    onChange={e => setForm(f => ({ ...f, key: e.target.value }))}
                    className="pl-16"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(s => !s)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    {showKey ? "إخفاء" : "عرض"}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full gap-2"
                disabled={!form.provider || !form.key.trim() || addMutation.isPending}
              >
                {addMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                إضافة المفتاح
              </Button>
            </form>

            {/* Provider guide */}
            <div className="mt-5 border-t pt-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">روابط الحصول على المفاتيح:</p>
              <ul className="space-y-1 text-xs text-muted-foreground">
                <li>• <strong>OpenRouter:</strong> <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-primary hover:underline">openrouter.ai/keys</a></li>
                <li>• <strong>Google Gemini:</strong> <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-primary hover:underline">aistudio.google.com/apikey</a></li>
                <li>• <strong>GitHub GPT:</strong> <a href="https://github.com/settings/tokens" target="_blank" rel="noreferrer" className="text-primary hover:underline">github.com/settings/tokens</a></li>
                <li>• <strong>Groq:</strong> <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="text-primary hover:underline">console.groq.com/keys</a></li>
                <li>• <strong>HuggingFace:</strong> <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noreferrer" className="text-primary hover:underline">huggingface.co/settings/tokens</a></li>
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* Pool Status */}
        <Card className="border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base flex items-center justify-between">
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary" />
                حالة مجمع المفاتيح
              </span>
              <Button variant="ghost" size="icon" onClick={() => refetchStatus()} disabled={loadingStatus}>
                <RefreshCw className={`w-4 h-4 ${loadingStatus ? "animate-spin" : ""}`} />
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loadingStatus ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
            ) : !status?.keys?.length ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                لا توجد مفاتيح مُعرَّفة بعد
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto">
                {status.keys.map(k => (
                  <div
                    key={k.envName}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-border bg-muted/30 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${PROVIDER_META[k.provider]?.color}`}>
                          {PROVIDER_META[k.provider]?.label}
                        </span>
                        {k.label && <span className="text-xs text-muted-foreground">{k.label}</span>}
                        {k.source === "ui" && (
                          <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded">واجهة</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 font-mono truncate">{k.envName}</p>
                      {k.failReason && (
                        <p className="text-xs text-red-500 mt-0.5 truncate" title={k.failReason}>{k.failReason.slice(0, 60)}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {statusBadge(k.status, k.retryAfterMs)}
                      {k.status !== "available" && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => resetMutation.mutate(k.envName)}
                          disabled={resetMutation.isPending}
                          title="إعادة تعيين"
                        >
                          <RefreshCw className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* UI-added keys management */}
      {uiKeys && uiKeys.length > 0 && (
        <Card className="border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Key className="w-4 h-4 text-primary" />
              المفاتيح المضافة من الواجهة ({uiKeys.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {uiKeys.map(k => (
                <div key={k.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-muted/30">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${PROVIDER_META[k.provider]?.color}`}>
                      {PROVIDER_META[k.provider]?.label}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{k.label}</p>
                      <p className="text-xs font-mono text-muted-foreground">{k.key}</p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                    onClick={() => deleteMutation.mutate(k.id)}
                    disabled={deleteMutation.isPending}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
