import React, { useState, useEffect } from "react";
import { useListAds, useCreateAd, useGenerateAdVariants, useDeleteAd, useUpdateAd, useGetAd, useListSessions, getListAdsQueryKey, getGetAdQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { useQueryClient } from "@tanstack/react-query";
import { Megaphone, Plus, Wand2, Image as ImageIcon, Video, FileText, Trash2, Edit, ChevronDown, ChevronUp, Sparkles, Zap, PenLine, CheckSquare, X, Save, Eye, BrainCircuit, Loader2, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

async function apiFetch(path: string, options?: RequestInit) {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) throw new Error(await res.text());
  if (res.status === 204) return null;
  return res.json();
}

interface AdVariant {
  text: string;
  strategy?: string;
  status: "SAFE" | "BLOCKED" | "UNTESTED";
}

interface Ad {
  id: string;
  title: string;
  originalText: string;
  mediaType: "photo" | "video" | "document" | "none" | null;
  mediaCaption?: string | null;
  variants: AdVariant[];
  activeVariantIndices: number[];
  createdAt: string;
}

export default function AdsPage() {
  const { data: ads, isLoading } = useListAds();
  const deleteAd = useDeleteAd();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [expandedVariants, setExpandedVariants] = useState<Record<string, boolean>>({});

  const handleDelete = (id: string) => {
    deleteAd.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "تم الحذف بنجاح" });
        queryClient.invalidateQueries({ queryKey: getListAdsQueryKey() });
      }
    });
  };

  const toggleVariants = (id: string) => {
    setExpandedVariants(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">إدارة الإعلانات</h1>
          <p className="text-muted-foreground mt-2">أنشئ الإعلانات وولّد صيغاً متعددة تتجاوز فلاتر السبام</p>
        </div>
        <AddAdDialog />
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {isLoading ? Array(3).fill(0).map((_, i) => (
          <Card key={i} className="shadow-sm"><CardContent className="p-6"><div className="h-48 bg-muted animate-pulse rounded-md"></div></CardContent></Card>
        )) : (ads as Ad[])?.map((ad) => (
          <Card key={ad.id} className="shadow-sm flex flex-col group relative">
            <Button
              variant="destructive"
              size="icon"
              className="absolute top-2 left-2 w-8 h-8 opacity-0 group-hover:opacity-100 transition-opacity z-10"
              onClick={() => handleDelete(ad.id)}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
            <CardHeader className="pb-3 pr-12">
              <div className="flex justify-between items-start">
                <CardTitle className="text-xl line-clamp-1">{ad.title}</CardTitle>
                <div className="flex items-center gap-1">
                  {(ad.activeVariantIndices?.length ?? 0) > 0 && (
                    <Badge className="text-[10px] bg-green-100 text-green-700 border-green-300">
                      {ad.activeVariantIndices.length} نشطة
                    </Badge>
                  )}
                  <div className="p-1.5 bg-muted rounded-md text-muted-foreground">
                    {ad.mediaType === "photo" ? <ImageIcon className="w-4 h-4" /> :
                     ad.mediaType === "video" ? <Video className="w-4 h-4" /> :
                     <FileText className="w-4 h-4" />}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pb-4 flex-1">
              <div className="bg-muted/30 p-3 rounded-md text-sm text-foreground/80 line-clamp-3 mb-4 h-20">
                {ad.originalText}
              </div>

              <div className="flex justify-between items-center text-sm mb-3">
                <span className="text-muted-foreground font-medium">الصيغ المتوفرة:</span>
                <Badge variant="secondary" className="bg-primary/10 text-primary font-bold">{ad.variants?.length || 0}</Badge>
              </div>

              {(ad.variants?.length ?? 0) > 0 && (
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full h-7 text-xs text-muted-foreground hover:text-foreground mb-2"
                    onClick={() => toggleVariants(ad.id)}
                  >
                    {expandedVariants[ad.id] ? (
                      <><ChevronUp className="w-3 h-3 ml-1" /> إخفاء الصيغ</>
                    ) : (
                      <><ChevronDown className="w-3 h-3 ml-1" /> عرض {ad.variants?.length} صيغة</>
                    )}
                  </Button>

                  {expandedVariants[ad.id] && (
                    <VariantList ad={ad} onUpdate={() => {
                      queryClient.invalidateQueries({ queryKey: getListAdsQueryKey() });
                    }} />
                  )}
                </div>
              )}
            </CardContent>
            <CardFooter className="pt-4 border-t border-border bg-muted/5 flex gap-2 flex-wrap">
              <EditAdDialog adId={ad.id} />
              <GenerateVariantsDialog adId={ad.id} adTitle={ad.title} />
              <AddManualVariantDialog adId={ad.id} onAdded={() => {
                queryClient.invalidateQueries({ queryKey: getListAdsQueryKey() });
                setExpandedVariants(prev => ({ ...prev, [ad.id]: true }));
              }} />
            </CardFooter>
          </Card>
        ))}
      </div>

      {!isLoading && (!ads || ads.length === 0) && (
        <div className="text-center py-16 text-muted-foreground">
          <Megaphone className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium mb-2">لا توجد إعلانات بعد</p>
          <p className="text-sm">أنشئ أول إعلان وولّد صيغاً متعددة منه</p>
        </div>
      )}
    </div>
  );
}

// ─── Variant List with Edit / Delete / Active selection ──────────────────────

function VariantList({ ad, onUpdate }: { ad: Ad; onUpdate: () => void }) {
  const { toast } = useToast();
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);
  const [togglingActive, setTogglingActive] = useState(false);

  const activeSet = new Set(ad.activeVariantIndices ?? []);

  const handleToggleActive = async (idx: number) => {
    setTogglingActive(true);
    try {
      const current = ad.activeVariantIndices ?? [];
      const next = current.includes(idx)
        ? current.filter(i => i !== idx)
        : [...current, idx];
      await apiFetch(`/ads/${ad.id}/active-variants`, {
        method: "PATCH",
        body: JSON.stringify({ activeVariantIndices: next }),
      });
      onUpdate();
    } catch {
      toast({ variant: "destructive", title: "فشل تحديث الصيغ النشطة" });
    } finally {
      setTogglingActive(false);
    }
  };

  const handleSaveEdit = async (idx: number) => {
    if (!editText.trim()) return;
    setSaving(true);
    try {
      await apiFetch(`/ads/${ad.id}/variants/${idx}`, {
        method: "PATCH",
        body: JSON.stringify({ text: editText.trim() }),
      });
      toast({ title: "تم حفظ التعديل" });
      setEditingIdx(null);
      onUpdate();
    } catch {
      toast({ variant: "destructive", title: "فشل حفظ التعديل" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVariant = async (idx: number) => {
    try {
      await apiFetch(`/ads/${ad.id}/variants/${idx}`, { method: "DELETE" });
      toast({ title: "تم حذف الصيغة" });
      onUpdate();
    } catch {
      toast({ variant: "destructive", title: "فشل حذف الصيغة" });
    }
  };

  return (
    <div className="space-y-2 max-h-64 overflow-y-auto pl-1">
      <p className="text-[11px] text-muted-foreground mb-1 flex items-center gap-1">
        <CheckSquare className="w-3 h-3" />
        حدد الصيغ النشطة للنشر (يمكن تحديد أكثر من صيغة)
      </p>
      {ad.variants?.map((variant, idx) => (
        <div
          key={idx}
          className={`rounded-md p-2.5 border relative transition-colors ${
            activeSet.has(idx)
              ? "bg-green-50 border-green-300"
              : "bg-muted/40 border-border/50"
          }`}
        >
          <div className="flex justify-between items-start gap-1 mb-1">
            <div className="flex items-center gap-2">
              <Checkbox
                checked={activeSet.has(idx)}
                onCheckedChange={() => handleToggleActive(idx)}
                disabled={togglingActive}
                className="mt-0.5"
              />
              <span className="text-xs font-medium text-muted-foreground">
                صيغة {idx + 1}
                {activeSet.has(idx) && <span className="text-green-600 mr-1">✓ نشطة</span>}
              </span>
              {/* Strategy badge */}
              {variant.strategy && (() => {
                const s = variant.strategy;
                const isAI = s.includes("ذكاء") || s.toLowerCase().includes("ai") || s.includes("openrouter") || s.includes("gemini") || s.includes("github");
                const isManual = s.includes("يدوي");
                return isAI ? (
                  <Badge className="text-[9px] px-1 py-0 h-4 bg-purple-100 text-purple-700 border-purple-300 gap-0.5">
                    <BrainCircuit className="w-2.5 h-2.5" /> AI
                  </Badge>
                ) : isManual ? (
                  <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 bg-amber-50 text-amber-700 border-amber-300">
                    يدوي
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 bg-cyan-50 text-cyan-700 border-cyan-300">
                    Unicode
                  </Badge>
                );
              })()}
            </div>
            <div className="flex items-center gap-1">
              {variant.strategy && (
                <span className="text-[10px] text-muted-foreground/60 italic truncate max-w-[90px]" title={variant.strategy}>{variant.strategy}</span>
              )}
              <Badge
                variant="outline"
                className={`text-[10px] px-1.5 py-0 ${
                  variant.status === "SAFE" ? "bg-green-50 text-green-700 border-green-200" :
                  variant.status === "BLOCKED" ? "bg-red-50 text-red-700 border-red-200" :
                  "bg-gray-50 text-gray-600 border-gray-200"
                }`}
              >
                {variant.status === "SAFE" ? "آمنة" : variant.status === "BLOCKED" ? "محظورة" : "غير مختبرة"}
              </Badge>
              <TestSendDialog adId={ad.id} variantIndex={idx} variantText={variant.text} />
              <Button
                variant="ghost"
                size="icon"
                className="w-6 h-6 text-muted-foreground hover:text-primary"
                onClick={() => { setEditingIdx(idx); setEditText(variant.text); }}
              >
                <Edit className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="w-6 h-6 text-muted-foreground hover:text-destructive"
                onClick={() => handleDeleteVariant(idx)}
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          </div>

          {editingIdx === idx ? (
            <div className="space-y-1.5 mt-1.5">
              <Textarea
                value={editText}
                onChange={e => setEditText(e.target.value)}
                className="text-xs min-h-[80px] resize-none"
                dir="rtl"
              />
              <div className="flex gap-1.5">
                <Button size="sm" className="h-7 text-xs flex-1" onClick={() => handleSaveEdit(idx)} disabled={saving}>
                  <Save className="w-3 h-3 ml-1" />
                  {saving ? "جاري الحفظ..." : "حفظ"}
                </Button>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditingIdx(null)}>
                  إلغاء
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-foreground/80 line-clamp-3">{variant.text}</p>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Unicode strategy definitions ─────────────────────────────────────────────

const UNICODE_STRATEGIES = [
  { id: "zwsp",      label: "فواصل صفرية (ZWSP)",    desc: "يحشر محارف صفرية غير مرئية بين أحرف الكلمات المحظورة" },
  { id: "homoglyph", label: "حروف مشابهة",            desc: "يستبدل حروف الكلمات المحظورة بنظائرها في Unicode" },
  { id: "diacritic", label: "حركات تشكيل",            desc: "يضيف تشكيلاً على أحرف الكلمات المحظورة" },
  { id: "split",     label: "فصل الأحرف",             desc: "يفصل أحرف الكلمات المحظورة ببادئات رفيعة" },
  { id: "tatweel",   label: "تطويل عربي",             desc: "يضيف مد (ـ) داخل أحرف الكلمات المحظورة" },
  { id: "synonyms",  label: "مرادفات ذكية",           desc: "يستبدل كلمات محظورة معروفة بمرادفاتها" },
  { id: "numerals",  label: "أرقام هندية",            desc: "يحوّل الأرقام الغربية إلى أرقام عربية-هندية" },
  { id: "full",      label: "هجوم شامل ⚡",          desc: "يطبق مرادفات + حروف مشابهة + تشكيل + محارف صفرية معاً" },
];

// ─── Add Manual Variant Dialog ────────────────────────────────────────────────

function AddManualVariantDialog({ adId, onAdded }: { adId: string; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [selectedStrategies, setSelectedStrategies] = useState<string[]>([]);
  const [detectedKeywords, setDetectedKeywords] = useState<string[]>([]);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  // Detect keywords whenever text changes
  useEffect(() => {
    if (!text.trim() || text.length < 5) { setDetectedKeywords([]); return; }
    const timer = setTimeout(async () => {
      try {
        const data = await apiFetch("/ads/detect-keywords", {
          method: "POST",
          body: JSON.stringify({ text }),
        });
        setDetectedKeywords(Array.isArray(data?.keywords) ? data.keywords : []);
      } catch { /* silent */ }
    }, 600);
    return () => clearTimeout(timer);
  }, [text]);

  const toggleStrategy = (id: string) => {
    setPreviewText(null);
    setSelectedStrategies(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  };

  const handlePreview = async () => {
    if (!text.trim() || selectedStrategies.length === 0) return;
    setPreviewing(true);
    setPreviewText(null);
    try {
      const data = await apiFetch("/ads/obfuscate-preview", {
        method: "POST",
        body: JSON.stringify({ text, strategies: selectedStrategies, blockedKeywords: detectedKeywords }),
      });
      setPreviewText(data.result ?? null);
    } catch {
      toast({ variant: "destructive", title: "فشل المعاينة" });
    } finally {
      setPreviewing(false);
    }
  };

  const handleAdd = async () => {
    const finalText = previewText ?? text.trim();
    if (!finalText) return;
    setSaving(true);
    try {
      const stratLabel = selectedStrategies.length > 0
        ? `يدوي + ${selectedStrategies.join("/")} `
        : "يدوي";
      await apiFetch(`/ads/${adId}/variants`, {
        method: "POST",
        body: JSON.stringify({ text: finalText, strategy: stratLabel }),
      });
      toast({ title: "تمت إضافة الصيغة اليدوية" });
      setText(""); setPreviewText(null); setSelectedStrategies([]); setDetectedKeywords([]);
      setOpen(false);
      onAdded();
    } catch {
      toast({ variant: "destructive", title: "فشل إضافة الصيغة" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) { setPreviewText(null); setSelectedStrategies([]); setDetectedKeywords([]); } }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="flex-1 text-xs border-dashed">
          <PenLine className="ml-1 w-3 h-3" /> صيغة يدوية
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>إضافة صيغة يدوية مع اختيار طريقة التشفير</DialogTitle>
        </DialogHeader>
        <div className="space-y-5 py-4">
          {/* Text area */}
          <div className="space-y-2">
            <Label>نص الصيغة</Label>
            <Textarea
              value={text}
              onChange={e => { setText(e.target.value); setPreviewText(null); }}
              placeholder="اكتب الصيغة البديلة للإعلان هنا..."
              className="min-h-[120px] resize-none"
              dir="rtl"
            />
            <p className="text-xs text-muted-foreground">{text.length} حرف</p>
          </div>

          {/* Detected keywords */}
          {detectedKeywords.length > 0 && (
            <Alert className="border-orange-200 bg-orange-50 py-2">
              <AlertTriangle className="h-4 w-4 text-orange-600 shrink-0" />
              <AlertDescription className="text-orange-800 text-xs">
                <p className="font-semibold mb-1">كلمات قد تكون محظورة في نصك:</p>
                <div className="flex flex-wrap gap-1">
                  {detectedKeywords.map((kw, i) => (
                    <Badge key={i} className="bg-orange-100 text-orange-800 border-orange-300 text-[10px] px-1.5">{kw}</Badge>
                  ))}
                </div>
                <p className="mt-1.5 text-orange-700">اختر طرق التشفير أدناه لتمرير هذه الكلمات عبر بوتات الحماية.</p>
              </AlertDescription>
            </Alert>
          )}

          {/* Strategy selector */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary" />
              طرق التشفير Unicode (اختر واحدة أو أكثر)
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {UNICODE_STRATEGIES.map(s => (
                <div
                  key={s.id}
                  onClick={() => toggleStrategy(s.id)}
                  className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                    selectedStrategies.includes(s.id)
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/40 hover:bg-muted/30"
                  }`}
                >
                  <Checkbox
                    checked={selectedStrategies.includes(s.id)}
                    onCheckedChange={() => toggleStrategy(s.id)}
                    className="mt-0.5 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium leading-tight">{s.label}</p>
                    <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
            {selectedStrategies.length === 0 && (
              <p className="text-xs text-muted-foreground">إذا لم تختر أي طريقة، ستُضاف الصيغة كما هي بدون تشفير.</p>
            )}
          </div>

          {/* Preview button + result */}
          {selectedStrategies.length > 0 && text.trim() && (
            <div className="space-y-2">
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs text-primary border-primary/40 hover:bg-primary/5"
                onClick={handlePreview}
                disabled={previewing}
              >
                {previewing
                  ? <><Loader2 className="w-3.5 h-3.5 ml-1.5 animate-spin" /> جاري المعاينة...</>
                  : <><Eye className="w-3.5 h-3.5 ml-1.5" /> معاينة النص بعد التشفير</>
                }
              </Button>
              {previewText !== null && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <p className="text-[10px] text-primary font-semibold mb-1.5">نتيجة التشفير (هذا ما سيُحفظ):</p>
                  <p className="text-xs text-foreground/80 leading-relaxed whitespace-pre-wrap break-words">{previewText}</p>
                </div>
              )}
            </div>
          )}

          <Button
            className="w-full"
            onClick={handleAdd}
            disabled={!text.trim() || saving}
          >
            {saving ? "جاري الإضافة..." : previewText ? "إضافة الصيغة المشفّرة" : "إضافة الصيغة"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Add Ad Dialog ────────────────────────────────────────────────────────────

function AddAdDialog() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [originalText, setOriginalText] = useState("");
  const [mediaType, setMediaType] = useState<"none" | "photo" | "video">("none");

  const createAdMutation = useCreateAd();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleAdd = () => {
    createAdMutation.mutate({
      data: { title, originalText, mediaType }
    }, {
      onSuccess: () => {
        toast({ title: "تم بنجاح", description: "تم إنشاء الإعلان الجديد" });
        queryClient.invalidateQueries({ queryKey: getListAdsQueryKey() });
        setOpen(false);
        setTitle("");
        setOriginalText("");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
          <Plus className="ml-2 w-4 h-4" /> إعلان جديد
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px]" dir="rtl">
        <DialogHeader>
          <DialogTitle>إنشاء إعلان جديد</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>عنوان الإعلان (داخلي)</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="مثال: حملة خصومات الصيف" />
          </div>
          <div className="space-y-2">
            <Label>النص الأساسي للإعلان</Label>
            <Textarea
              value={originalText}
              onChange={e => setOriginalText(e.target.value)}
              placeholder="اكتب النص الإعلاني هنا..."
              className="min-h-[120px] resize-none"
            />
          </div>
          <div className="space-y-2">
            <Label>نوع الوسائط</Label>
            <Select value={mediaType} onValueChange={(v: "none" | "photo" | "video") => setMediaType(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">نص فقط</SelectItem>
                <SelectItem value="photo">صورة + نص</SelectItem>
                <SelectItem value="video">فيديو + نص</SelectItem>
                <SelectItem value="document">ملف + نص</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button className="w-full mt-4" onClick={handleAdd} disabled={!title || !originalText || createAdMutation.isPending}>
            {createAdMutation.isPending ? "جاري الحفظ..." : "حفظ الإعلان"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Edit Ad Dialog ───────────────────────────────────────────────────────────

function EditAdDialog({ adId }: { adId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [originalText, setOriginalText] = useState("");

  const { data: ad, isSuccess } = useGetAd(adId, { query: { enabled: open, queryKey: getGetAdQueryKey(adId) } });
  const updateAdMutation = useUpdateAd();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  useEffect(() => {
    if (isSuccess && ad) {
      setTitle(ad.title);
      setOriginalText(ad.originalText);
    }
  }, [isSuccess, ad]);

  const handleUpdate = () => {
    updateAdMutation.mutate({
      id: adId,
      data: { title, originalText }
    }, {
      onSuccess: () => {
        toast({ title: "تم بنجاح", description: "تم تحديث الإعلان" });
        queryClient.invalidateQueries({ queryKey: getListAdsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetAdQueryKey(adId) });
        setOpen(false);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="flex-1" size="sm">
          <Edit className="ml-1.5 w-3.5 h-3.5" /> تعديل
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px]" dir="rtl">
        <DialogHeader>
          <DialogTitle>تعديل الإعلان</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>عنوان الإعلان (داخلي)</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="مثال: حملة خصومات الصيف" />
          </div>
          <div className="space-y-2">
            <Label>النص الأساسي للإعلان</Label>
            <Textarea
              value={originalText}
              onChange={e => setOriginalText(e.target.value)}
              placeholder="اكتب النص الإعلاني هنا..."
              className="min-h-[120px] resize-none"
            />
          </div>
          <Button className="w-full mt-4" onClick={handleUpdate} disabled={!title || !originalText || updateAdMutation.isPending}>
            {updateAdMutation.isPending ? "جاري التحديث..." : "تحديث الإعلان"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Generate Variants Dialog ─────────────────────────────────────────────────

function GenerateVariantsDialog({ adId, adTitle }: { adId: string; adTitle: string }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState("7");
  const [result, setResult] = useState<{ message?: string; aiUsed?: boolean; aiProvider?: string } | null>(null);
  const [aiTestStatus, setAiTestStatus] = useState<{
    provider: string | null; working: boolean; sample?: string | null; error?: string; tested: boolean;
  } | null>(null);
  const [testingAI, setTestingAI] = useState(false);

  const generateMutation = useGenerateAdVariants();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleTestAI = async () => {
    setTestingAI(true);
    setAiTestStatus(null);
    try {
      const res = await fetch("/api/ads/test-ai");
      const data = await res.json();
      setAiTestStatus({ ...data, tested: true });
    } catch {
      setAiTestStatus({ provider: null, working: false, error: "تعذّر الاتصال بالخادم", tested: true });
    } finally {
      setTestingAI(false);
    }
  };

  const handleGenerate = () => {
    setResult(null);
    generateMutation.mutate({
      id: adId,
      data: { botUsernames: [], count: parseInt(count) }
    }, {
      onSuccess: (data) => {
        const msg = (data as unknown as { message?: string; aiUsed?: boolean; aiProvider?: string });
        setResult(msg);
        toast({ title: "اكتمل التوليد", description: msg.message ?? "تم توليد صيغ جديدة للإعلان", duration: 20000 });
        queryClient.invalidateQueries({ queryKey: getListAdsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetAdQueryKey(adId) });
      },
      onError: () => {
        toast({ variant: "destructive", title: "فشل التوليد", description: "حدث خطأ أثناء توليد الصيغ", duration: 20000 });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setResult(null); setAiTestStatus(null); } }}>
      <DialogTrigger asChild>
        <Button variant="secondary" className="flex-1 bg-accent/10 text-accent hover:bg-accent/20" size="sm">
          <Wand2 className="ml-1.5 w-3.5 h-3.5" /> توليد ذكي
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[520px]" dir="rtl">
        <DialogHeader>
          <DialogTitle>توليد صيغ ذكية — {adTitle}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {/* AI test panel */}
          <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <BrainCircuit className="w-3.5 h-3.5 text-purple-600" />
                حالة نموذج الذكاء الاصطناعي
              </p>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs px-2"
                onClick={handleTestAI}
                disabled={testingAI}
              >
                {testingAI ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                <span className="mr-1">{testingAI ? "جاري الفحص..." : "فحص الآن"}</span>
              </Button>
            </div>
            {aiTestStatus && (
              <div className={`text-xs rounded-md px-2.5 py-2 ${aiTestStatus.working ? "bg-green-50 text-green-800 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                {aiTestStatus.working ? (
                  <>
                    <p className="font-semibold">✅ يعمل — النموذج: <span className="font-mono">{aiTestStatus.provider}</span></p>
                    {aiTestStatus.sample && <p className="mt-1 text-[11px] opacity-80 line-clamp-2">مثال: {aiTestStatus.sample}</p>}
                  </>
                ) : (
                  <>
                    <p className="font-semibold">❌ {aiTestStatus.provider ? `فشل — ${aiTestStatus.provider}` : "لا يوجد نموذج مُعدَّل"}</p>
                    {aiTestStatus.error && <p className="mt-0.5 text-[11px] opacity-80">{aiTestStatus.error}</p>}
                    {!aiTestStatus.provider && <p className="mt-0.5 text-[11px]">أضف OPENROUTER_API_KEY أو GEMINI_API_KEY في متغيرات البيئة</p>}
                  </>
                )}
              </div>
            )}
            {!aiTestStatus && (
              <p className="text-[11px] text-muted-foreground">
                اضغط "فحص الآن" للتحقق من عمل نموذج الذكاء الاصطناعي قبل التوليد. إذا لم يعمل، سيُستخدم Unicode بدلاً عنه.
              </p>
            )}
          </div>

          <Alert className="border-amber-100 bg-amber-50">
            <Zap className="h-4 w-4 text-amber-600" />
            <AlertDescription className="text-amber-800 text-xs">
              <strong>مبدأ التشويه الذكي:</strong> البوتات تراقب كلمات محددة فقط، لذا يتمركز التعديل على هذه الكلمات تحديداً بينما يبقى باقي النص طبيعياً.
            </AlertDescription>
          </Alert>

          <div className="space-y-2">
            <Label>عدد الصيغ</Label>
            <Select value={count} onValueChange={setCount}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="3">3 صيغ</SelectItem>
                <SelectItem value="5">5 صيغ</SelectItem>
                <SelectItem value="7">7 صيغ (موصى به)</SelectItem>
                <SelectItem value="10">10 صيغ</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {result && (
            <Alert className={result.aiUsed ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}>
              <AlertDescription className={`text-sm ${result.aiUsed ? "text-green-800" : "text-amber-800"}`}>
                {result.aiUsed
                  ? <><Sparkles className="w-3.5 h-3.5 inline ml-1" /> {result.message} ({result.aiProvider})</>
                  : <><Zap className="w-3.5 h-3.5 inline ml-1" /> {result.message}</>
                }
              </AlertDescription>
            </Alert>
          )}

          <Button
            className="w-full mt-4 bg-gradient-to-r from-primary to-accent text-white"
            onClick={handleGenerate}
            disabled={generateMutation.isPending}
          >
            {generateMutation.isPending ? (
              <span className="animate-pulse">جاري التوليد...</span>
            ) : (
              <><Wand2 className="ml-2 w-4 h-4" /> بدء التوليد الذكي</>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Test Send Dialog ──────────────────────────────────────────────────────────

function TestSendDialog({ adId, variantIndex, variantText }: { adId: string; variantIndex: number; variantText: string }) {
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [groupUsername, setGroupUsername] = useState("");
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ success: boolean; messageId?: number; error?: string } | null>(null);
  const { data: sessions } = useListSessions();
  const { toast } = useToast();

  const activeSessions = (Array.isArray(sessions) ? sessions : []).filter(s => s.status === "ACTIVE");

  const handleSend = async () => {
    if (!sessionId || !groupUsername.trim()) return;
    setSending(true);
    setSendResult(null);
    try {
      const res = await fetch("/api/ads/test-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adId, variantIndex, sessionId, groupUsername: groupUsername.trim() }),
      });
      const data = await res.json();
      setSendResult(data);
      if (data.success) {
        toast({ title: "✅ تم الإرسال", description: `رقم الرسالة: ${data.messageId}`, duration: 10000 });
      } else {
        toast({ variant: "destructive", title: "فشل الإرسال", description: data.error ?? "خطأ غير معروف", duration: 10000 });
      }
    } catch {
      setSendResult({ success: false, error: "تعذّر الاتصال بالخادم" });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) setSendResult(null); }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="w-6 h-6 text-muted-foreground hover:text-blue-600" title="اختبار الإرسال">
          <Eye className="w-3 h-3" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[460px]" dir="rtl">
        <DialogHeader>
          <DialogTitle>اختبار إرسال الصيغة {variantIndex + 1}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-3">
          <div className="rounded-md bg-muted/30 p-2.5 text-xs text-foreground/70 line-clamp-4">{variantText}</div>
          <div className="space-y-2">
            <Label className="text-sm">الحساب المُرسِل</Label>
            <Select value={sessionId} onValueChange={setSessionId}>
              <SelectTrigger><SelectValue placeholder="اختر جلسة نشطة" /></SelectTrigger>
              <SelectContent>
                {activeSessions.map(s => (
                  <SelectItem key={s.id} value={s.id}>{s.sessionName} — {s.phone}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-sm">مجموعة الاختبار (username أو ID)</Label>
            <Input
              value={groupUsername}
              onChange={e => setGroupUsername(e.target.value)}
              placeholder="@group_name أو -1001234567890"
              dir="ltr"
            />
          </div>
          {sendResult && (
            <Alert className={sendResult.success ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}>
              <AlertDescription className={`text-xs ${sendResult.success ? "text-green-800" : "text-red-700"}`}>
                {sendResult.success
                  ? `✅ تم الإرسال — رقم الرسالة: ${sendResult.messageId}`
                  : `❌ فشل: ${sendResult.error}`}
              </AlertDescription>
            </Alert>
          )}
          <Button className="w-full" onClick={handleSend} disabled={!sessionId || !groupUsername.trim() || sending}>
            {sending ? <><Loader2 className="w-4 h-4 ml-2 animate-spin" /> جاري الإرسال...</> : <><Eye className="w-4 h-4 ml-2" /> إرسال للاختبار</>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
