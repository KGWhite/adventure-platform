import { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import { useAuth } from '../context/AuthContext.js';
import { useNavigation } from '../router/Router.js';
import type { AdventurerProfile, Credential, Rank } from '../types/auth.js';
import { AdminLayout, type AdminTab } from '../layouts/AdminLayout.js';
import { LoadingState, ErrorState } from './common/index.js';
import {
  AdminDashboard,
  AdminAdventurersView,
  AdminRanksView,
  AdminCredentialsView,
  AdminStaffView,
  AdminPromotionsView,
  AdminQuestsView,
  AdminRewardsView,
  AdminShopView,
  AdminPrizesView,
  AdminMazesView,
  type AdminSummaryMetrics,
} from './admin/index.js';

export function AdminView() {
  const { token, apiUrl } = useAuth();
  const { path, navigate } = useNavigation();

  // Resolve initial tab from path
  const resolveTabFromPath = (p: string): AdminTab => {
    if (p.includes('/adventurers')) return 'adventurers';
    if (p.includes('/ranks')) return 'ranks';
    if (p.includes('/credentials')) return 'credentials';
    if (p.includes('/staff')) return 'staff';
    if (p.includes('/quests')) return 'quests';
    if (p.includes('/shop')) return 'shop';
    if (p.includes('/prizes')) return 'prizes';
    if (p.includes('/mazes')) return 'mazes';
    if (p.includes('/promotions')) return 'promotions';
    if (p.includes('/rewards')) return 'rewards';
    return 'dashboard';
  };

  const [currentTab, setCurrentTab] = useState<AdminTab>(() => resolveTabFromPath(path));

  // Sync tab with navigation path changes
  useEffect(() => {
    setCurrentTab(resolveTabFromPath(path));
  }, [path]);

  const handleTabChange = (tab: AdminTab) => {
    setCurrentTab(tab);
    const targetPath = tab === 'dashboard' ? '/admin' : `/admin/${tab}`;
    navigate(targetPath);
  };

  // Data states
  const [metrics, setMetrics] = useState<AdminSummaryMetrics | null>(null);
  const [adventurers, setAdventurers] = useState<AdventurerProfile[]>([]);
  const [ranks, setRanks] = useState<Rank[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setError(null);

    try {
      // Parallel fetch of all available admin domain data
      const [summaryRes, advRes, ranksRes, credsRes] = await Promise.all([
        fetch(`${apiUrl}/api/v1/admin/summary`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiUrl}/api/v1/adventurers`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiUrl}/api/v1/ranks`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiUrl}/api/v1/credentials`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!summaryRes.ok) {
        throw new Error(`無法載入總覽指標 (HTTP ${summaryRes.status})`);
      }

      const summaryData = await summaryRes.json();
      setMetrics(summaryData.metrics);

      if (advRes.ok) {
        const advData = await advRes.json();
        setAdventurers(advData);
      }

      if (ranksRes.ok) {
        const ranksData = await ranksRes.json();
        setRanks(ranksData);
      }

      if (credsRes.ok) {
        const credsData = await credsRes.json();
        setCredentials(credsData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '載入管理後台資料時發生錯誤');
    } finally {
      setIsLoading(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const renderContent = () => {
    if (isLoading && !metrics) {
      return <LoadingState message="載入公會管理控制台資料中..." minHeight={360} />;
    }

    if (error) {
      return (
        <ErrorState
          title="管理資料載入失敗"
          message={error}
          onRetry={loadData}
          retryText="重新整理"
        />
      );
    }

    switch (currentTab) {
      case 'adventurers':
        return (
          <AdminAdventurersView
            adventurers={adventurers}
            ranks={ranks}
            onRefresh={loadData}
            apiUrl={apiUrl}
            token={token}
          />
        );
      case 'ranks':
        return <AdminRanksView ranks={ranks} apiUrl={apiUrl} token={token} onChanged={loadData} />;
      case 'credentials':
        return (
          <AdminCredentialsView
            credentials={credentials}
            adventurers={adventurers}
            onRefresh={loadData}
            apiUrl={apiUrl}
            token={token}
          />
        );
      case 'staff':
        return <AdminStaffView apiUrl={apiUrl} token={token} />;
      case 'quests':
        return <AdminQuestsView apiUrl={apiUrl} token={token} ranks={ranks} />;
      case 'shop':
        return <AdminShopView apiUrl={apiUrl} token={token} ranks={ranks} />;
      case 'prizes':
        return <AdminPrizesView apiUrl={apiUrl} token={token} ranks={ranks} />;
      case 'mazes':
        return <AdminMazesView apiUrl={apiUrl} token={token} />;
      case 'promotions':
        return <AdminPromotionsView apiUrl={apiUrl} token={token} onReviewed={loadData} />;
      case 'rewards':
        return (
          <AdminRewardsView
            apiUrl={apiUrl}
            token={token}
            onOpenQuests={() => handleTabChange('quests')}
          />
        );
      case 'dashboard':
      default:
        return <AdminDashboard metrics={metrics} />;
    }
  };

  return (
    <AdminLayout currentTab={currentTab} onTabChange={handleTabChange}>
      <Box sx={{ width: '100%' }}>{renderContent()}</Box>
    </AdminLayout>
  );
}
