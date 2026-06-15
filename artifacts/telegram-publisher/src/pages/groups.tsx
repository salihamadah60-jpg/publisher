import React, { useState } from "react";
import { useListGroups, useAddGroup, useDeleteGroup, getListGroupsQueryKey, useListSessions } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Trash2, Plus, ShieldAlert, CheckCircle2, Clock, User, Filter } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function GroupsPage() {
  const { data: groups, isLoading } = useListGroups();
  const { data: sessions } = useListSessions();
  const deleteGroup = useDeleteGroup();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [filterSessionId, setFilterSessionId] = useState("__all__");

  const sessionList = Array.isArray(sessions) ? sessions : [];
  const groupList = Array.isArray(groups) ? groups : [];

  const filteredGroups = filterSessionId === "__all__"
    ? groupList
    : groupList.filter(g => (g.memberSessions ?? []).includes(filterSessionId));

  const handleDelete = (id: string) => {
    deleteGroup.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "تم الحذف بنجاح" });
        queryClient.invalidateQueries({ queryKey: getListGroupsQueryKey() });
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">المجموعات</h1>
          <p className="text-muted-foreground mt-2">إدارة المجموعات المستهدفة للنشر</p>
        </div>
        <AddGroupDialog />
      </div>

      {/* Session Filter */}
      <div className="flex items-center gap-3 bg-white border border-border rounded-xl px-4 py-3 shadow-sm">
        <Filter className="w-4 h-4 text-muted-foreground shrink-0" />
        <Label className="text-sm font-medium shrink-0">تصفية حسب الحساب:</Label>
        <Select value={filterSessionId} onValueChange={setFilterSessionId}>
          <SelectTrigger className="w-64 h-8 text-sm">
            <SelectValue placeholder="اختر حساباً" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">
              <span className="flex items-center gap-2">
                <span>كل الحسابات</span>
                <Badge variant="secondary" className="text-[10px] px-1.5">{groupList.length}</Badge>
              </span>
            </SelectItem>
            {sessionList.map(s => {
              const count = groupList.filter(g => (g.memberSessions ?? []).includes(s.id)).length;
              return (
                <SelectItem key={s.id} value={s.id}>
                  <span className="flex items-center gap-2">
                    <User className="w-3 h-3" />
                    <span>{s.sessionName}</span>
                    <Badge variant="secondary" className="text-[10px] px-1.5">{count}</Badge>
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        {filterSessionId !== "__all__" && (
          <span className="text-sm text-muted-foreground">
            يعرض <strong>{filteredGroups.length}</strong> من {groupList.length} مجموعة
          </span>
        )}
      </div>

      <div className="bg-white rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="text-xs text-muted-foreground bg-muted/30 border-b border-border">
              <tr>
                <th className="px-6 py-4 font-medium">اسم المجموعة / المعرف</th>
                <th className="px-6 py-4 font-medium">حالة النشر</th>
                <th className="px-6 py-4 font-medium">بوتات الحماية</th>
                <th className="px-6 py-4 font-medium">الحسابات المرتبطة</th>
                <th className="px-6 py-4 font-medium">آخر نشر</th>
                <th className="px-6 py-4 font-medium text-left">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr><td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">جاري التحميل...</td></tr>
              ) : filteredGroups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                    {filterSessionId === "__all__" ? "لا توجد مجموعات" : "لا توجد مجموعات لهذا الحساب"}
                  </td>
                </tr>
              ) : filteredGroups.map((group) => {
                const linkedSessions = sessionList.filter(s => (group.memberSessions ?? []).includes(s.id));
                return (
                  <tr key={group.id} className="hover:bg-muted/10 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                          <MessageSquare className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="font-medium text-foreground">{group.groupName || group.groupUsername || "بدون اسم"}</div>
                          <div className="text-xs text-muted-foreground mt-0.5" dir="ltr">{group.groupUsername}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {group.canSendMessages ? (
                        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 gap-1.5 px-2 py-1">
                          <CheckCircle2 className="w-3 h-3" /> متاح للنشر
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 gap-1.5 px-2 py-1">
                          <ShieldAlert className="w-3 h-3" /> مغلق / محظور
                        </Badge>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1">
                        {group.adminBots && group.adminBots.length > 0 ? (
                          group.adminBots.map((bot, i) => (
                            <Badge key={i} variant="secondary" className="text-[10px] px-1.5 bg-muted">@{bot}</Badge>
                          ))
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1">
                        {linkedSessions.length > 0 ? (
                          linkedSessions.map(s => (
                            <Badge key={s.id} variant="outline" className={`text-[10px] px-1.5 gap-1 ${
                              s.accountType === "SCOUT"
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-purple-50 text-purple-700 border-purple-200"
                            }`}>
                              <User className="w-2.5 h-2.5" />
                              {s.sessionName}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-muted-foreground text-xs">غير مرتبطة</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
                        <Clock className="w-3.5 h-3.5" />
                        {group.lastPosted ? new Date(group.lastPosted).toLocaleString('ar-SA') : "لم يتم النشر بعد"}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-left">
                      <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" onClick={() => handleDelete(group.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AddGroupDialog() {
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [groupUsername, setGroupUsername] = useState("");

  const addGroupMutation = useAddGroup();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleAdd = () => {
    addGroupMutation.mutate({ data: { groupId, groupUsername, groupName: "مجموعة جديدة", canSendMessages: true } }, {
      onSuccess: () => {
        toast({ title: "تم بنجاح", description: "تمت إضافة المجموعة" });
        queryClient.invalidateQueries({ queryKey: getListGroupsQueryKey() });
        setOpen(false);
        setGroupId("");
        setGroupUsername("");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
          <Plus className="ml-2 w-4 h-4" /> إضافة مجموعة
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]" dir="rtl">
        <DialogHeader>
          <DialogTitle>إضافة مجموعة جديدة</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>معرف المجموعة (Username)</Label>
            <Input value={groupUsername} onChange={e => setGroupUsername(e.target.value)} placeholder="@group_name" dir="ltr" className="text-right" />
          </div>
          <div className="space-y-2">
            <Label>أو معرف المجموعة الرقمي (ID)</Label>
            <Input value={groupId} onChange={e => setGroupId(e.target.value)} placeholder="-100xxxxxxx" dir="ltr" className="text-right" />
          </div>
          <Button className="w-full mt-4" onClick={handleAdd} disabled={(!groupId && !groupUsername) || addGroupMutation.isPending}>
            {addGroupMutation.isPending ? "جاري الإضافة..." : "حفظ المجموعة"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
