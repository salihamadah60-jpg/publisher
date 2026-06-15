import React, { useState } from "react";
import { useListBots, useAddBot, useDeleteBot, getListBotsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, Trash2, Plus, AlertTriangle, ShieldCheck, FileWarning } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function BotsPage() {
  const { data: bots, isLoading } = useListBots();
  const deleteBot = useDeleteBot();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleDelete = (id: string) => {
    deleteBot.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "تم الحذف بنجاح" });
        queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
      }
    });
  };

  const getThreatColor = (level: string) => {
    switch (level) {
      case "HIGH": return "bg-red-50 text-red-700 border-red-200";
      case "MEDIUM": return "bg-orange-50 text-orange-700 border-orange-200";
      case "LOW": return "bg-green-50 text-green-700 border-green-200";
      default: return "bg-gray-50 text-gray-700 border-gray-200";
    }
  };

  const getThreatIcon = (level: string) => {
    switch (level) {
      case "HIGH": return <AlertTriangle className="w-4 h-4 text-red-600" />;
      case "MEDIUM": return <FileWarning className="w-4 h-4 text-orange-600" />;
      case "LOW": return <ShieldCheck className="w-4 h-4 text-green-600" />;
      default: return null;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">بوتات الحماية</h1>
          <p className="text-muted-foreground mt-2">قاعدة بيانات البوتات المضادة للسبام واستراتيجيات التخطي</p>
        </div>
        <AddBotDialog />
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {isLoading ? Array(3).fill(0).map((_, i) => (
          <Card key={i} className="shadow-sm"><CardContent className="p-6"><div className="h-32 bg-muted animate-pulse rounded-md"></div></CardContent></Card>
        )) : (Array.isArray(bots) ? bots : []).map((bot) => (
          <Card key={bot.id} className="shadow-sm overflow-hidden flex flex-col">
            <CardHeader className="pb-3 border-b border-border/50 bg-muted/10">
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg bg-white shadow-sm border border-border flex items-center justify-center`}>
                    {getThreatIcon(bot.threatLevel)}
                  </div>
                  <div>
                    <CardTitle className="text-lg" dir="ltr">{bot.botUsername}</CardTitle>
                    <CardDescription className="mt-1">مستوى التهديد: {bot.threatLevel}</CardDescription>
                  </div>
                </div>
                <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 -mr-2" onClick={() => handleDelete(bot.id)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-5 flex-1 flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                {bot.blocksLinks && <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">يحظر الروابط</Badge>}
                {bot.blocksMedia && <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">يحظر الوسائط</Badge>}
              </div>
              
              {bot.blockedKeywords && bot.blockedKeywords.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">الكلمات المحظورة</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {bot.blockedKeywords.map((kw, i) => (
                      <span key={i} className="text-xs bg-muted text-muted-foreground px-2 py-1 rounded-md">{kw}</span>
                    ))}
                  </div>
                </div>
              )}
              
              {bot.bypassStrategy && (
                <div className="mt-auto pt-4 border-t border-border/50">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">استراتيجية التخطي</h4>
                  <p className="text-sm font-medium text-foreground/90">{bot.bypassStrategy}</p>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function AddBotDialog() {
  const [open, setOpen] = useState(false);
  const [botUsername, setBotUsername] = useState("");
  const [threatLevel, setThreatLevel] = useState<"HIGH" | "MEDIUM" | "LOW">("HIGH");
  const [blocksLinks, setBlocksLinks] = useState(false);
  const [blocksMedia, setBlocksMedia] = useState(false);
  const [bypassStrategy, setBypassStrategy] = useState("");
  const [blockedKeywordsInput, setBlockedKeywordsInput] = useState("");
  
  const addBotMutation = useAddBot();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleAdd = () => {
    const keywords = blockedKeywordsInput.split(',').map(s => s.trim()).filter(Boolean);
    addBotMutation.mutate({ 
      data: { 
        botUsername, 
        threatLevel, 
        blocksLinks, 
        blocksMedia, 
        bypassStrategy,
        blockedKeywords: keywords
      } 
    }, {
      onSuccess: () => {
        toast({ title: "تم بنجاح", description: "تمت إضافة البوت لقاعدة البيانات" });
        queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
        setOpen(false);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
          <Plus className="ml-2 w-4 h-4" /> إضافة بوت
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]" dir="rtl">
        <DialogHeader>
          <DialogTitle>إضافة بوت حماية جديد</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>معرف البوت (Username)</Label>
            <Input value={botUsername} onChange={e => setBotUsername(e.target.value)} placeholder="@bot_username" dir="ltr" className="text-right" />
          </div>
          
          <div className="space-y-2">
            <Label>مستوى التهديد</Label>
            <Select value={threatLevel} onValueChange={(v: any) => setThreatLevel(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="HIGH">عالي (حظر فوري)</SelectItem>
                <SelectItem value="MEDIUM">متوسط (حذف الرسالة)</SelectItem>
                <SelectItem value="LOW">منخفض (تحذير)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between">
            <Label className="cursor-pointer" htmlFor="blocks-links">يحظر الروابط</Label>
            <Switch id="blocks-links" checked={blocksLinks} onCheckedChange={setBlocksLinks} />
          </div>
          
          <div className="flex items-center justify-between">
            <Label className="cursor-pointer" htmlFor="blocks-media">يحظر الوسائط (صور/فيديو)</Label>
            <Switch id="blocks-media" checked={blocksMedia} onCheckedChange={setBlocksMedia} />
          </div>

          <div className="space-y-2">
            <Label>الكلمات المحظورة (مفصولة بفاصلة)</Label>
            <Input value={blockedKeywordsInput} onChange={e => setBlockedKeywordsInput(e.target.value)} placeholder="مثال: خصم, عرض, اشتراك" />
          </div>

          <div className="space-y-2">
            <Label>استراتيجية التخطي المقترحة</Label>
            <Input value={bypassStrategy} onChange={e => setBypassStrategy(e.target.value)} placeholder="مثال: إضافة مسافات للروابط" />
          </div>

          <Button className="w-full mt-4" onClick={handleAdd} disabled={!botUsername || addBotMutation.isPending}>
            {addBotMutation.isPending ? "جاري الحفظ..." : "حفظ بيانات البوت"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
