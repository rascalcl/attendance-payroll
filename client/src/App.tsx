import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import AttendancePage from "./pages/AttendancePage";
import AttendanceRecordsPage from "./pages/AttendanceRecordsPage";
import EmployeesPage from "./pages/EmployeesPage";
import MonthlySummaryPage from "./pages/MonthlySummaryPage";
import PayslipPage from "./pages/PayslipPage";
import SettingsPage from "./pages/SettingsPage";
import MyPage from "./pages/MyPage";
import ShiftPage from "./pages/ShiftPage";
import WageSettingsPage from "./pages/WageSettingsPage";
import BottomNav from "./components/BottomNav";
import PageHeader from "./components/PageHeader";
import { useAuth } from "./_core/hooks/useAuth";
import PreviewBannerFixed from "./components/PreviewBannerFixed";

function AppLayout() {
  const { user, isAuthenticated } = useAuth();
  const isPreview = (user as any)?.isPreviewMode === true;

  if (!isAuthenticated) {
    return (
      <Switch>
        <Route path="/" component={Home} />
        <Route component={Home} />
      </Switch>
    );
  }

  return (
    <div className="app-container">
      {/* プレビュー中は最上部にバナーを固定表示 */}
      <PreviewBannerFixed />
      {/* プレビューバナー分のスペーサー */}
      {isPreview && <div style={{ height: "28px" }} />}
      <PageHeader />
      <div className="page-content">
        <Switch>
          <Route path="/" component={AttendancePage} />
          <Route path="/attendance" component={AttendancePage} />
          <Route path="/records" component={AttendanceRecordsPage} />
          <Route path="/employees" component={EmployeesPage} />
          <Route path="/summary" component={MonthlySummaryPage} />
          <Route path="/payslip" component={PayslipPage} />
          <Route path="/settings" component={SettingsPage} />
          <Route path="/wage-settings" component={WageSettingsPage} />
          <Route path="/mypage" component={MyPage} />
          <Route path="/shift" component={ShiftPage} />
          <Route path="/404" component={NotFound} />
          <Route component={NotFound} />
        </Switch>
      </div>
      <BottomNav />
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <AppLayout />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
