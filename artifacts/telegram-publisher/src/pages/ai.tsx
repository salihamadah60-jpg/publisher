import React, { useState, useRef, useEffect } from "react";
import { useAiChat, useGetAiHistory, getGetAiHistoryQueryKey } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BotMessageSquare, User, Send, Loader2, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

// ─── Provider display info ────────────────────────────────────────────────────

const PROVIDER_META: Record<string, { name: string; color: string; bg: string }> = {
  openrouter:   { name: "Llama 3.2 · OpenRouter",  color: "text-purple-700", bg: "bg-purple-50 border-purple-200" },
  gemini:       { name: "Gemini 2.0 Flash · Google", color: "text-blue-700",   bg: "bg-blue-50 border-blue-200"   },
  github:       { name: "GPT-4o Mini · GitHub",      color: "text-gray-700",   bg: "bg-gray-50 border-gray-200"   },
  groq:         { name: "Llama 3.3 70B · Groq",      color: "text-orange-700", bg: "bg-orange-50 border-orange-200"},
  huggingface:  { name: "Mistral 7B · HuggingFace",  color: "text-yellow-700", bg: "bg-yellow-50 border-yellow-200"},
  pattern:      { name: "ردود محلية (بدون AI)",       color: "text-green-700",  bg: "bg-green-50 border-green-200" },
};

function ModelBadge({ provider }: { provider?: string }) {
  if (!provider) return null;
  const meta = PROVIDER_META[provider];
  if (!meta) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium border ${meta.bg} ${meta.color}`}
      title="النموذج المستخدم للرد"
    >
      <span className="opacity-60">🤖</span>
      {meta.name}
    </span>
  );
}

// ─── Extended message type (backend returns extra fields) ─────────────────────

interface AiMessageExt {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  usedProvider?: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AiPage() {
  const { data: historyRaw, isLoading } = useGetAiHistory();
  const history = (historyRaw ?? []) as AiMessageExt[];
  const chatMutation = useAiChat();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [history, chatMutation.isPending]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || chatMutation.isPending) return;

    const currentMsg = message;
    setMessage("");

    chatMutation.mutate({ data: { message: currentMsg } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetAiHistoryQueryKey() });
      }
    });
  };

  return (
    <div className="h-[calc(100vh-100px)] flex flex-col space-y-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <BotMessageSquare className="w-8 h-8 text-primary" />
          المساعد الذكي
        </h1>
        <p className="text-muted-foreground mt-2">استشر الذكاء الاصطناعي حول استراتيجيات تخطي الحظر وتحسين نصوص الإعلانات</p>
      </div>

      <Card className="flex-1 flex flex-col shadow-sm border-border overflow-hidden">
        <CardContent className="flex-1 overflow-y-auto p-6 space-y-6 bg-muted/10">
          {isLoading ? (
            <div className="flex justify-center items-center h-full">
              <Loader2 className="w-8 h-8 animate-spin text-primary opacity-50" />
            </div>
          ) : history.length === 0 && !chatMutation.isPending ? (
            <div className="flex flex-col justify-center items-center h-full text-center space-y-4 max-w-md mx-auto">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <Sparkles className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-foreground">أهلاً بك في المساعد الذكي</h3>
              <p className="text-muted-foreground text-sm">
                يمكنك سؤالي عن: كيفية صياغة إعلان لا يبدو كـ Spam، طرق تخطي بوتات حماية معينة، أو أوقات النشر المثالية.
              </p>
            </div>
          ) : (
            <>
              {history.map((msg) => (
                <div key={msg.id} className={`flex gap-4 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    msg.role === "user" ? "bg-accent/10 text-accent" : "bg-primary text-primary-foreground shadow-md"
                  }`}>
                    {msg.role === "user" ? <User className="w-5 h-5" /> : <BotMessageSquare className="w-5 h-5" />}
                  </div>
                  <div className={`flex flex-col max-w-[80%] ${msg.role === "user" ? "items-end" : "items-start"}`}>
                    <div className={`px-4 py-3 rounded-2xl ${
                      msg.role === "user"
                        ? "bg-accent text-accent-foreground rounded-tr-sm"
                        : "bg-white border border-border shadow-sm rounded-tl-sm text-foreground/90 leading-relaxed"
                    }`}>
                      <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                    </div>
                    {msg.role === "assistant" && (
                      <ModelBadge provider={msg.usedProvider} />
                    )}
                  </div>
                </div>
              ))}

              {chatMutation.isPending && (
                <div className="flex gap-4 flex-row">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-primary text-primary-foreground shadow-md">
                    <BotMessageSquare className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col items-start gap-1.5">
                    <div className="px-4 py-4 rounded-2xl bg-white border border-border shadow-sm rounded-tl-sm flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-primary/40 animate-bounce" />
                      <span className="w-2 h-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: "150ms" }} />
                      <span className="w-2 h-2 rounded-full bg-primary/80 animate-bounce" style={{ animationDelay: "300ms" }} />
                    </div>
                    <span className="text-[10px] text-muted-foreground px-1">جاري التفكير...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </CardContent>
        <div className="p-4 border-t border-border bg-white">
          <form onSubmit={handleSend} className="flex gap-2 relative">
            <Input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="اكتب سؤالك هنا..."
              className="flex-1 bg-muted/30 border-muted focus-visible:ring-primary/50 text-base py-6 rounded-xl pr-4 pl-14"
              disabled={chatMutation.isPending}
            />
            <Button
              type="submit"
              size="icon"
              className="absolute left-2 top-1.5 bottom-1.5 h-auto w-10 rounded-lg bg-primary hover:bg-primary/90 text-white transition-all shadow-sm disabled:opacity-50"
              disabled={!message.trim() || chatMutation.isPending}
            >
              <Send className="w-4 h-4 mr-1" />
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
