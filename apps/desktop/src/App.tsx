import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { AlertTriangle, Home, Loader2, RotateCw } from 'lucide-react';
import { INTERNAL_URLS } from '@octa/shared-config';
import { AddressBar } from './components/AddressBar';
import { PermissionPromptBar } from './components/PermissionPromptBar';
import { TabBar } from './components/TabBar';
import { HomePage } from './pages/HomePage';
import { useBrowserStore } from './stores/useBrowserStore';

// Lazy-load secondary internal views & AI components to minimize startup RAM on 8 GB systems.
const AISidebar = lazy(() =>
  import('./components/AISidebar').then((m) => ({ default: m.AISidebar }))
);
const AISearchPage = lazy(() =>
  import('./pages/AISearchPage').then((m) => ({ default: m.AISearchPage }))
);
const ResearchPage = lazy(() =>
  import('./pages/ResearchPage').then((m) => ({ default: m.ResearchPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage }))
);
const BookmarksPage = lazy(() =>
  import('./pages/BookmarksPage').then((m) => ({ default: m.BookmarksPage }))
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const DownloadsPage = lazy(() =>
  import('./pages/DownloadsPage').then((m) => ({ default: m.DownloadsPage }))
);

function getInternalBase(url: string): string {
  const idx = url.indexOf('?');
  return (idx === -1 ? url : url.slice(0, idx)).toLowerCase();
}

function getQueryParam(url: string): string {
  const idx = url.indexOf('?');
  if (idx === -1) return '';
  return new URLSearchParams(url.slice(idx + 1)).get('q') ?? '';
}

const LazyFallback: React.FC = () => (
  <div className="flex h-full w-full items-center justify-center bg-octa-bg text-xs text-octa-muted">
    <Loader2 className="mr-2 h-4 w-4 animate-spin text-octa-accent" />
    <span>Loading view...</span>
  </div>
);

export const App: React.FC = () => {
  const {
    browser,
    settings,
    bookmarks,
    history,
    searchHistory,
    privacy,
    permissionPrompts,
    aiCore,
    aiSearchResult,
    aiSearchLoading,
    sidebarOpen,
    selectedAssistantTabIds,
    assistantResult,
    assistantLoading,
    ollamaModels,
    liveConversations,
    activeConversationId,
    liveLoading,
    ollamaStatus,
    voiceConfig,
    voiceStatus,
    voiceSpeaking,
    voiceNote,
    downloads,
    lastActionResult,
    autopilotState,
    automationHistory,
    scheduledTasks,
    researchSessions,
    activeResearchSessionId,
    researchLoading,
    researchExportPreview,
    versions,
    metrics,
    init,
    newTab,
    closeTab,
    switchTab,
    navigate,
    goBack,
    goForward,
    reloadOrStop,
    updateSettings,
    setCloudApiKey,
    toggleBookmark,
    refreshPrivacy,
    clearBrowsingData,
    removeSitePermission,
    respondPermissionPrompt,
    refreshAICoreHealth,
    refreshHistory,
    runAISearch,
    clearSearchHistory,
    toggleSidebar,
    toggleAssistantTabSelection,
    runAssistantAnalyze,
    refreshOllamaModels,
    refreshOllamaStatus,
    selectLiveConversation,
    createLiveConversation,
    sendLiveMessage,
    stopLiveResponse,
    clearLiveConversation,
    deleteLiveConversation,
    saveVoiceConfig,
    refreshVoiceStatus,
    transcribeAndSendVoice,
    stopVoiceOutput,
    executeBrowserAction,
    refreshDownloads,
    clearDownloads,
    deleteDownloadFile,
    setAutopilotEnabled,
    startAutopilotTask,
    approveAutopilotStep,
    emergencyStopAutopilot,
    refreshAutomationHistory,
    clearAutomationHistory,
    runIntelligenceCommand,
    createScheduledTask,
    toggleScheduledTask,
    runScheduledTaskNow,
    deleteScheduledTask,
    selectResearchSession,
    createResearchSession,
    deleteResearchSession,
    addTabsToResearchSession,
    toggleResearchSourceExcluded,
    removeResearchSource,
    analyzeResearchSession,
    exportResearchSession,
    saveResearchExportFile,
    hibernateInactiveTabs,
    refreshMetrics
  } = useBrowserStore();

  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void init().then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, [init]);

  useEffect(() => {
    const el = viewportRef.current;
    const api = window.octaAPI;
    if (!el || !api) return;

    const sendBounds = () => {
      const rect = el.getBoundingClientRect();
      void api.browser.setBounds({
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      });
    };

    sendBounds();
    const observer = new ResizeObserver(sendBounds);
    observer.observe(el);
    window.addEventListener('resize', sendBounds);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sendBounds);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        void newTab();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        void closeTab(browser.activeTabId);
      } else if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') || e.key === 'F5') {
        e.preventDefault();
        void reloadOrStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [browser.activeTabId, closeTab, newTab, reloadOrStop]);

  const activeTab =
    browser.tabs.find((t) => t.id === browser.activeTabId) ?? browser.tabs[0];

  const isBookmarked = Boolean(
    activeTab && !activeTab.isInternal && bookmarks.some((b) => b.url === activeTab.url)
  );

  const activePrompt = permissionPrompts[0] ?? null;

  const renderInternalPage = () => {
    if (!activeTab) return null;
    const base = getInternalBase(activeTab.url);
    if (base === INTERNAL_URLS.HOME) {
      return (
        <HomePage
          settings={settings}
          bookmarks={bookmarks}
          searchHistory={searchHistory}
          privacy={privacy}
          aiCore={aiCore}
          onNavigate={(input) => void navigate(input)}
          onNewTab={(url) => void newTab(url)}
          onClearSearchHistory={clearSearchHistory}
        />
      );
    }

    return (
      <Suspense fallback={<LazyFallback />}>
        {(() => {
          switch (base) {
            case INTERNAL_URLS.SEARCH:
              return (
                <AISearchPage
                  initialQuery={getQueryParam(activeTab.url)}
                  settings={settings}
                  result={aiSearchResult}
                  loading={aiSearchLoading}
                  onRunSearch={runAISearch}
                  onNavigateUrl={(url) => void navigate(url)}
                  onOpenNewTab={(url) => void newTab(url)}
                />
              );
            case INTERNAL_URLS.RESEARCH:
              return (
                <ResearchPage
                  sessions={researchSessions}
                  activeSessionId={activeResearchSessionId}
                  tabs={browser.tabs}
                  settings={settings}
                  loading={researchLoading}
                  exportPreview={researchExportPreview}
                  scheduledTasks={scheduledTasks}
                  onSelectSession={selectResearchSession}
                  onCreateSession={createResearchSession}
                  onDeleteSession={deleteResearchSession}
                  onAddTabs={addTabsToResearchSession}
                  onToggleExcluded={toggleResearchSourceExcluded}
                  onRemoveSource={removeResearchSource}
                  onAnalyze={analyzeResearchSession}
                  onExportPreview={exportResearchSession}
                  onSaveExportFile={saveResearchExportFile}
                  onCreateScheduledTask={createScheduledTask}
                  onToggleScheduledTask={toggleScheduledTask}
                  onRunScheduledTaskNow={runScheduledTaskNow}
                  onDeleteScheduledTask={deleteScheduledTask}
                  onOpenNewTab={(url) => void newTab(url)}
                />
              );
            case INTERNAL_URLS.SETTINGS:
              return (
                <SettingsPage
                  settings={settings}
                  aiCore={aiCore}
                  sitePermissions={privacy.sitePermissions}
                  voiceConfig={voiceConfig}
                  voiceStatus={voiceStatus}
                  onUpdateSettings={updateSettings}
                  onSetCloudApiKey={setCloudApiKey}
                  onRefreshAICore={refreshAICoreHealth}
                  onClearBrowsingData={clearBrowsingData}
                  onRemoveSitePermission={removeSitePermission}
                  onHibernateInactive={() => hibernateInactiveTabs(true)}
                  onSaveVoiceConfig={saveVoiceConfig}
                  onRefreshVoiceStatus={refreshVoiceStatus}
                />
              );
            case INTERNAL_URLS.PRIVACY:
              return (
                <PrivacyPage
                  privacy={privacy}
                  aiCore={aiCore}
                  onRefresh={refreshPrivacy}
                  onClearData={clearBrowsingData}
                  onRemoveSitePermission={removeSitePermission}
                />
              );
            case INTERNAL_URLS.BOOKMARKS:
              return (
                <BookmarksPage
                  bookmarks={bookmarks}
                  history={history}
                  onRefreshHistory={refreshHistory}
                  onNavigate={(url) => void navigate(url)}
                  onToggleBookmark={toggleBookmark}
                  onClearData={clearBrowsingData}
                />
              );
            case INTERNAL_URLS.DOWNLOADS:
              return (
                <DownloadsPage
                  downloads={downloads}
                  onRefresh={refreshDownloads}
                  onClear={clearDownloads}
                  onDeleteFile={deleteDownloadFile}
                />
              );
            case INTERNAL_URLS.ABOUT:
              return (
                <AboutPage
                  versions={versions}
                  metrics={metrics}
                  onRefreshMetrics={refreshMetrics}
                  onHibernateInactive={() => hibernateInactiveTabs(true)}
                />
              );
            default:
              return (
                <HomePage
                  settings={settings}
                  bookmarks={bookmarks}
                  searchHistory={searchHistory}
                  privacy={privacy}
                  aiCore={aiCore}
                  onNavigate={(input) => void navigate(input)}
                  onNewTab={(url) => void newTab(url)}
                  onClearSearchHistory={clearSearchHistory}
                />
              );
          }
        })()}
      </Suspense>
    );
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-octa-bg text-octa-text">
      <TabBar
        tabs={browser.tabs}
        activeTabId={browser.activeTabId}
        isMaximized={browser.isMaximized}
        onSelectTab={(id) => void switchTab(id)}
        onCloseTab={(id) => void closeTab(id)}
        onNewTab={() => void newTab()}
        onMinimize={() => void window.octaAPI?.window.minimize()}
        onToggleMaximize={() => void window.octaAPI?.window.toggleMaximize()}
        onCloseWindow={() => void window.octaAPI?.window.close()}
      />

      {activeTab && (
        <AddressBar
          activeTab={activeTab}
          isBookmarked={isBookmarked}
          sidebarOpen={sidebarOpen}
          privacy={privacy}
          aiCore={aiCore}
          onNavigate={(input) => void navigate(input)}
          onBack={() => void goBack()}
          onForward={() => void goForward()}
          onReloadOrStop={() => void reloadOrStop()}
          onToggleBookmark={() => void toggleBookmark(activeTab.url, activeTab.title)}
          onToggleSidebar={() => toggleSidebar()}
        />
      )}

      {activePrompt && (
        <PermissionPromptBar
          prompt={activePrompt}
          onRespond={(id, decision, remember) =>
            void respondPermissionPrompt(id, decision, remember)
          }
        />
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main ref={viewportRef} className="relative min-w-0 flex-1 bg-octa-bg">
          {activeTab?.isInternal ? (
            renderInternalPage()
          ) : activeTab?.lastError ? (
            <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
              <div className="max-w-md rounded-xl border border-octa-border bg-octa-surface p-6">
                <AlertTriangle className="mx-auto h-8 w-8 text-octa-warning" />
                <h2 className="mt-3 text-base font-semibold text-octa-text">
                  Unable to Load Webpage
                </h2>
                <p className="mt-2 break-words font-mono text-xs text-octa-muted">
                  {activeTab.lastError}
                </p>
                <div className="mt-5 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void reloadOrStop()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-octa-accent px-3.5 py-1.5 text-xs font-semibold text-slate-950"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void navigate(INTERNAL_URLS.HOME)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-bg px-3.5 py-1.5 text-xs font-medium text-octa-text"
                  >
                    <Home className="h-3.5 w-3.5" />
                    <span>OCTA Home</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-octa-muted">
              Rendering webpage in isolated Chromium WebContentsView...
            </div>
          )}
        </main>

        {sidebarOpen && (
          <Suspense fallback={<LazyFallback />}>
            <AISidebar
              tabs={browser.tabs}
              activeTab={activeTab}
              settings={settings}
              selectedTabIds={selectedAssistantTabIds}
              result={assistantResult}
              loading={assistantLoading}
              ollamaModels={ollamaModels}
              liveConversations={liveConversations}
              activeConversationId={activeConversationId}
              liveLoading={liveLoading}
              ollamaStatus={ollamaStatus}
              voiceConfig={voiceConfig}
              voiceStatus={voiceStatus}
              voiceSpeaking={voiceSpeaking}
              voiceNote={voiceNote}
              lastActionResult={lastActionResult}
              autopilotState={autopilotState}
              automationHistory={automationHistory}
              onToggleTab={toggleAssistantTabSelection}
              onAnalyze={runAssistantAnalyze}
              onExecuteAction={executeBrowserAction}
              onSetAutopilotEnabled={setAutopilotEnabled}
              onStartAutopilotTask={startAutopilotTask}
              onApproveAutopilotStep={approveAutopilotStep}
              onEmergencyStopAutopilot={emergencyStopAutopilot}
              onRefreshAutomationHistory={refreshAutomationHistory}
              onClearAutomationHistory={clearAutomationHistory}
              onRefreshModels={refreshOllamaModels}
              onRefreshOllamaStatus={refreshOllamaStatus}
              onSelectConversation={selectLiveConversation}
              onCreateConversation={createLiveConversation}
              onSendLiveMessage={sendLiveMessage}
              onRunIntelligenceCommand={runIntelligenceCommand}
              onStopLiveResponse={stopLiveResponse}
              onClearConversation={clearLiveConversation}
              onDeleteConversation={deleteLiveConversation}
              onSaveVoiceConfig={saveVoiceConfig}
              onRefreshVoiceStatus={refreshVoiceStatus}
              onTranscribeAndSendVoice={transcribeAndSendVoice}
              onStopVoiceOutput={stopVoiceOutput}
              onOpenSettings={() => void navigate(INTERNAL_URLS.SETTINGS)}
              onClose={() => toggleSidebar(false)}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
};

export default App;
