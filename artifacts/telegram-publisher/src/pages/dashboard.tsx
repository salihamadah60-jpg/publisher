import React from "react";
import { useGetSessionsStats, useGetGroupsStats, useGetPublishStatus, useGetPublishLogs } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, Users, MessageSquare, AlertCircle } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

interface PublishLogItem {
  id?: string;
  groupName?: string;
  sessionName?: string;
  timestamp?: string;
  status?: string;
}

function LogList({ logs }: { logs: PublishLogItem[] }) {
  return (
    <div className="space-y-4">
      {logs.slice(0, 5).map((log, idx) => (
        <div key={log.id ?? idx} className="flex items-center justify-between p-3 rounded-lg border border-border/50 bg-muted/20">
          <div>
            <p className="font-medium text-sm">{log.groupName}</p>
            <p className="text-xs text-muted-foreground">
              {log.sessionName} • {log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : ""}
            </p>
          </div>
          <Badge variant={log.status === "SUCCESS" ? "default" : "destructive"}>
            {log.status === "SUCCESS" ? "نجاح" : "فشل"}
          </Badge>
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { data: sessionsStats, isLoading: isLoadingSessions } = useGetSessionsStats();
  const { data: groupsStats, isLoading: isLoadingGroups } = useGetGroupsStats();
  const { data: publishStatus, isLoading: isLoadingStatus } = useGetPublishStatus();
  const { data: logs, isLoading: isLoadingLogs } = useGetPublishLogs();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">لوحة القيادة</h1>
        <p className="text-muted-foreground mt-2">نظرة عامة على حالة النظام وعمليات النشر النشطة</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="card-gradient-border shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">الحسابات النشطة</CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            {isLoadingSessions ? <Skeleton className="h-8 w-20" /> : (
              <div className="text-2xl font-bold">{sessionsStats?.active || 0}</div>
            )}
            <p className="text-xs text-muted-foreground mt-1">من إجمالي {sessionsStats?.total || 0} حساب</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">المجموعات المتاحة</CardTitle>
            <MessageSquare className="h-4 w-4 text-secondary" />
          </CardHeader>
          <CardContent>
            {isLoadingGroups ? <Skeleton className="h-8 w-20" /> : (
              <div className="text-2xl font-bold">{groupsStats?.canSend || 0}</div>
            )}
            <p className="text-xs text-muted-foreground mt-1">إجمالي {groupsStats?.total || 0} مجموعة</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">حالة النشر</CardTitle>
            <Activity className="h-4 w-4 text-accent" />
          </CardHeader>
          <CardContent>
            {isLoadingStatus ? <Skeleton className="h-8 w-20" /> : (
              <div className="text-2xl font-bold">
                {publishStatus?.isRunning ? "جاري النشر" : "متوقف"}
              </div>
            )}
            {publishStatus?.isRunning && (
              <div className="mt-2">
                <Progress value={(publishStatus.publishedCount / publishStatus.totalGroups) * 100} className="h-2" />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="shadow-sm border-border">
          <CardHeader>
            <CardTitle className="text-lg">سجل النشر الأخير</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingLogs ? (
              <div className="space-y-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : !Array.isArray(logs) || logs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground flex flex-col items-center">
                <AlertCircle className="h-8 w-8 mb-2 opacity-50" />
                <p>لا توجد سجلات نشر حديثة</p>
              </div>
            ) : (
              <LogList logs={logs as PublishLogItem[]} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
