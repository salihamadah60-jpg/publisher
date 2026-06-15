import React from "react";
import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";

import { AppLayout } from "@/components/layout/app-layout";
import DashboardPage from "@/pages/dashboard";
import SessionsPage from "@/pages/sessions";
import GroupsPage from "@/pages/groups";
import BotsPage from "@/pages/bots";
import AdsPage from "@/pages/ads";
import PublishPage from "@/pages/publish";
import AiPage from "@/pages/ai";
import AIKeysPage from "@/pages/ai-keys";
import ScoutPage from "@/pages/scout";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <AppLayout>
      <Switch>
        <Route path="/" component={DashboardPage} />
        <Route path="/sessions" component={SessionsPage} />
        <Route path="/groups" component={GroupsPage} />
        <Route path="/bots" component={BotsPage} />
        <Route path="/ads" component={AdsPage} />
        <Route path="/publish" component={PublishPage} />
        <Route path="/ai" component={AiPage} />
        <Route path="/ai-keys" component={AIKeysPage} />
        <Route path="/scout" component={ScoutPage} />
        <Route component={NotFound} />
      </Switch>
    </AppLayout>
  );
}

function App() {
  return (
    <div dir="rtl">
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </div>
  );
}

export default App;
