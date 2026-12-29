import { lazy, Suspense, useCallback, useState } from 'react';
import { QuestionLobby } from './components/QuestionLobby.js';
import { loadQuestionUi } from './questions/registry.js';

type AppViewMode = 'lobby' | 'workspace';

const WorkspaceView = lazy(() =>
  import('./components/WorkspaceView.js').then((m) => ({
    default: m.WorkspaceView,
  })),
);

export function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>('lobby');
  const [lobbyRefreshKey, setLobbyRefreshKey] = useState(0);
  const [loadingQuestionId, setLoadingQuestionId] = useState<string | null>(null);

  const handleSelectQuestion = useCallback(async (questionId: string) => {
    setLoadingQuestionId(questionId);
    try {
      const [, wsMod] = await Promise.all([
        loadQuestionUi(questionId),
        import('./components/WorkspaceView.js'),
      ]);
      wsMod.hydrateStoresForQuestion(questionId);
      setViewMode('workspace');
    } finally {
      setLoadingQuestionId(null);
    }
  }, []);

  const handleReturnToLobby = useCallback(() => {
    setLobbyRefreshKey((k) => k + 1);
    setViewMode('lobby');
  }, []);

  if (viewMode === 'lobby') {
    return (
      <QuestionLobby
        refreshKey={lobbyRefreshKey}
        loadingQuestionId={loadingQuestionId}
        onSelectQuestion={handleSelectQuestion}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="stage-suspense-shell is-fullscreen" role="status">
          <div className="stage-suspense-card">
            <span className="stage-suspense-spinner" aria-hidden="true" />
            <span>正在載入工作區與模擬引擎…</span>
          </div>
        </div>
      }
    >
      <WorkspaceView onReturnToLobby={handleReturnToLobby} />
    </Suspense>
  );
}
