/** @jsxImportSource @opentui/react */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatModelAuth, ChatModelProvider } from "@di-framework/ai";
import { useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/react";
import {
  SUBSCRIPTION_PROVIDERS,
  buildQuickTimelineFallback,
  formatRouteLabel,
  resolveModelConfig,
  type BriefingResult,
  type ResolvedModelConfig,
} from "./briefing-agent.ts";
import { startIsolatedBriefing, type IsolatedBriefingHandle } from "./briefing-worker.ts";
import { BriefingView } from "./components/BriefingView.tsx";
import { fetchPrayerOfTheDay, withPrayerWait, type PrayerOfTheDay } from "./prayer-client.ts";
import { ExplorerView } from "./components/ExplorerView.tsx";
import { TimelineModal } from "./components/TimelineModal.tsx";
import { agentColor, copyToClipboard, wrapLines } from "./format.ts";
import { filterByTimeWindow, groupByProject } from "./loader.ts";
import { ALL_AGENTS, type AgentId, type ProjectGroup, type SessionRecord, type TimeWindow } from "./types.ts";

export interface AppProps {
  sessions: SessionRecord[];
  initialProvider?: ChatModelProvider;
  initialAuth?: ChatModelAuth;
  initialModel?: string;
}

export function MorningBriefingApp({
  sessions,
  initialProvider,
  initialAuth,
  initialModel,
}: AppProps) {
  const renderer = useRenderer();
  const { width, height } = useTerminalDimensions();

  const [timeWindow, setTimeWindow] = useState<TimeWindow>("24h");
  const [agentFilter, setAgentFilter] = useState<AgentId | "all">("all");
  const [focusPane, setFocusPane] = useState<"projects" | "sessions">("projects");
  const [viewMode, setViewMode] = useState<"explorer" | "briefing">("explorer");
  const [projectIdx, setProjectIdx] = useState(0);
  const [sessionIdx, setSessionIdx] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const [modelConfig, setModelConfig] = useState<ResolvedModelConfig>(() =>
    resolveModelConfig({ provider: initialProvider, auth: initialAuth, model: initialModel })
  );
  const routeLabel = formatRouteLabel(modelConfig);

  // Startup welcome timeline modal state (visible immediately on first launch)
  const [showTimelineModal, setShowTimelineModal] = useState(true);
  const [modalScroll, setModalScroll] = useState(0);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineStatus, setTimelineStatus] = useState<string>("");
  const [timelineAiText, setTimelineAiText] = useState<string | null>(null);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const timelineRunIdRef = useRef(0);
  const timelineHandleRef = useRef<IsolatedBriefingHandle | null>(null);

  // Full briefing view state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<string>("");
  const [aiToolTrace, setAiToolTrace] = useState<string[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [activeBriefing, setActiveBriefing] = useState<BriefingResult | null>(null);
  const [briefingScroll, setBriefingScroll] = useState(0);
  const briefingCacheRef = useRef<Map<string, BriefingResult>>(new Map());
  const activeRunIdRef = useRef(0);
  const briefingHandleRef = useRef<IsolatedBriefingHandle | null>(null);
  const [prayer, setPrayer] = useState<PrayerOfTheDay | null>(null);

  const loadPrayer = useCallback(async () => {
    try {
      setPrayer(await fetchPrayerOfTheDay());
    } catch {
      setPrayer(null);
    }
  }, []);

  useEffect(() => {
    void loadPrayer();
  }, [loadPrayer]);

  const cancelAllWorkers = useCallback(() => {
    timelineHandleRef.current?.cancel();
    timelineHandleRef.current = null;
    briefingHandleRef.current?.cancel();
    briefingHandleRef.current = null;
  }, []);

  useEffect(() => () => cancelAllWorkers(), [cancelAllWorkers]);

  const referenceNow = useMemo(
    () => (sessions.length > 0 ? Math.max(...sessions.map((s) => s.updatedAt)) : Date.now()),
    [sessions]
  );

  const filteredSessions = useMemo(() => {
    const byTime = filterByTimeWindow(sessions, timeWindow, referenceNow);
    return agentFilter === "all" ? byTime : byTime.filter((s) => s.agent === agentFilter);
  }, [sessions, timeWindow, agentFilter, referenceNow]);

  const projects = useMemo(() => groupByProject(filteredSessions), [filteredSessions]);
  const quickTimelineText = useMemo(
    () => buildQuickTimelineFallback(projects, filteredSessions),
    [projects, filteredSessions]
  );

  const safeProjectIdx = Math.min(projectIdx, Math.max(0, projects.length - 1));
  const selectedProject = projects[safeProjectIdx];
  const projectSessions = selectedProject?.sessions ?? [];
  const safeSessionIdx = Math.min(sessionIdx, Math.max(0, projectSessions.length - 1));
  const selectedSession = projectSessions[safeSessionIdx];

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const runStartupTimeline = useCallback(
    async (cfg: ResolvedModelConfig) => {
      if (projects.length === 0) return;
      timelineHandleRef.current?.cancel();

      const runId = ++timelineRunIdRef.current;
      const label = formatRouteLabel(cfg);
      setTimelineLoading(true);
      setTimelineError(null);
      setTimelineStatus(`Synthesizing natural-language timeline via ${label}…`);

      const handle = startIsolatedBriefing(
        {
          projects,
          sessions: filteredSessions,
          timeWindow,
          mode: "timeline",
          provider: cfg.provider,
          auth: cfg.auth,
          model: cfg.model,
        },
        (p) => {
          if (timelineRunIdRef.current !== runId) return;
          setTimelineStatus(p.step);
        }
      );
      timelineHandleRef.current = handle;

      try {
        const result = await handle.promise;
        if (timelineRunIdRef.current !== runId) return;
        setTimelineAiText(result.markdown);
        setTimelineLoading(false);
        setTimelineStatus(`Synthesized via ${label} (${result.toolTrace.length} tool calls)`);
      } catch (err) {
        if (timelineRunIdRef.current !== runId) return;
        setTimelineLoading(false);
        setTimelineError(err instanceof Error ? err.message : String(err));
        setTimelineStatus(`Showing instant local timeline (${label} unavailable)`);
      }
    },
    [projects, filteredSessions, timeWindow]
  );

  const didAutoRunRef = useRef(false);
  useEffect(() => {
    if (didAutoRunRef.current) return;
    didAutoRunRef.current = true;
    void runStartupTimeline(modelConfig);
  }, [modelConfig, runStartupTimeline]);

  const triggerBriefing = useCallback(
    async (targetProject?: ProjectGroup, forceRefresh = false) => {
      const cacheKey = targetProject
        ? `project:${targetProject.projectPath}:${timeWindow}:${agentFilter}:${routeLabel}`
        : `all:${timeWindow}:${agentFilter}:${routeLabel}`;

      setShowTimelineModal(false);
      setViewMode("briefing");
      setBriefingScroll(0);
      setAiError(null);

      if (!forceRefresh) {
        const cached = briefingCacheRef.current.get(cacheKey);
        if (cached) {
          setActiveBriefing(cached);
          setAiToolTrace(cached.toolTrace);
          setAiLoading(false);
          setAiStatus("Loaded cached briefing (press Shift+R to regenerate)");
          return;
        }
      }

      briefingHandleRef.current?.cancel();
      const runId = ++activeRunIdRef.current;
      void loadPrayer();
      setAiLoading(true);
      setAiToolTrace([]);
      setAiStatus(
        targetProject
          ? `Running ${routeLabel} on ${targetProject.projectName}…`
          : `Running ${routeLabel} across ${projects.length} projects…`
      );

      const handle = startIsolatedBriefing(
        {
          projects,
          sessions: filteredSessions,
          timeWindow,
          selectedProject: targetProject,
          provider: modelConfig.provider,
          auth: modelConfig.auth,
          model: modelConfig.model,
        },
        (p) => {
          if (activeRunIdRef.current !== runId) return;
          setAiStatus(p.step);
          setAiToolTrace(p.toolTrace);
        }
      );
      briefingHandleRef.current = handle;

      try {
        const result = await handle.promise;
        if (activeRunIdRef.current !== runId) return;
        briefingCacheRef.current.set(cacheKey, result);
        setActiveBriefing(result);
        setAiToolTrace(result.toolTrace);
        setAiLoading(false);
        setAiStatus(
          `Ready · ${result.toolTrace.length} tool calls via ${formatRouteLabel({
            provider: result.provider,
            auth: result.auth,
            model: result.model,
          })}`
        );
      } catch (err) {
        if (activeRunIdRef.current !== runId) return;
        setAiLoading(false);
        setAiError(err instanceof Error ? err.message : String(err));
      }
    },
    [projects, filteredSessions, timeWindow, agentFilter, modelConfig, routeLabel, loadPrayer]
  );

  const modalWidth = Math.max(54, Math.min(width - 4, Math.floor(width * 0.84)));
  const modalHeight = Math.max(14, Math.min(height - 4, Math.floor(height * 0.8)));
  const modalLeft = Math.max(1, Math.floor((width - modalWidth) / 2));
  const modalTop = Math.max(1, Math.floor((height - modalHeight) / 2));
  const modalContentWidth = Math.max(36, modalWidth - 6);
  const modalViewportHeight = Math.max(6, modalHeight - 8);
  const modalText = timelineAiText ?? quickTimelineText;
  const modalLines = useMemo(
    () => withPrayerWait(wrapLines(modalText, modalContentWidth), prayer, timelineLoading, modalContentWidth),
    [modalText, modalContentWidth, prayer, timelineLoading]
  );

  // The prayer block comes and goes with the loading state, so a stale offset would point at the wrong lines.
  useEffect(() => {
    setModalScroll(0);
  }, [timelineLoading]);

  const briefingWrapWidth = Math.max(40, width - 6);
  const briefingLines = useMemo(
    () => (activeBriefing ? wrapLines(activeBriefing.markdown, briefingWrapWidth) : []),
    [activeBriefing, briefingWrapWidth]
  );
  const briefingViewportHeight = Math.max(8, height - 11);

  useKeyboard((key) => {
    if (key.name === "q" || (key.ctrl && key.name === "c")) {
      cancelAllWorkers();
      renderer.destroy();
      process.exit(0);
    }

    if (showTimelineModal) {
      if (key.name === "return" || key.name === "enter" || key.name === "escape" || key.name === "t") {
        setShowTimelineModal(false);
        return;
      }
      const maxModalScroll = Math.max(0, modalLines.length - modalViewportHeight);
      if (key.name === "down" || key.name === "j") return setModalScroll((s) => Math.min(maxModalScroll, s + 1));
      if (key.name === "up" || key.name === "k") return setModalScroll((s) => Math.max(0, s - 1));
      if (key.name === "pagedown" || key.name === "d")
        return setModalScroll((s) => Math.min(maxModalScroll, s + Math.max(3, Math.floor(modalViewportHeight / 2))));
      if (key.name === "pageup" || key.name === "u")
        return setModalScroll((s) => Math.max(0, s - Math.max(3, Math.floor(modalViewportHeight / 2))));
      if (key.name === "p") {
        const idx = SUBSCRIPTION_PROVIDERS.indexOf(modelConfig.provider);
        const nextCfg: ResolvedModelConfig = {
          provider: SUBSCRIPTION_PROVIDERS[(idx + 1) % SUBSCRIPTION_PROVIDERS.length]!,
          auth: "subscription",
        };
        setModelConfig(nextCfg);
        setModalScroll(0);
        void runStartupTimeline(nextCfg);
        return;
      }
      if (key.name === "r" && key.shift) {
        setModalScroll(0);
        void runStartupTimeline(modelConfig);
        return;
      }
      if (key.name === "y" && copyToClipboard(modalText)) showToast("Copied timeline to clipboard");
      return;
    }

    if (key.name === "t") {
      setModalScroll(0);
      setShowTimelineModal(true);
      return;
    }
    if (key.name === "p") {
      setModelConfig((prev) => {
        const idx = SUBSCRIPTION_PROVIDERS.indexOf(prev.provider);
        const next: ResolvedModelConfig = {
          provider: SUBSCRIPTION_PROVIDERS[(idx + 1) % SUBSCRIPTION_PROVIDERS.length]!,
          auth: "subscription",
        };
        showToast(`Switched AI route → ${formatRouteLabel(next)}`);
        return next;
      });
      return;
    }
    if (key.name === "b") return void triggerBriefing(undefined, false);
    if (key.name === "r" && !key.shift && selectedProject) return void triggerBriefing(selectedProject, false);
    if (key.name === "r" && key.shift && viewMode === "briefing")
      return void triggerBriefing(activeBriefing?.scope === "project" ? selectedProject : undefined, true);
    if (key.name === "escape" || key.name === "v") return setViewMode((m) => (m === "briefing" ? "explorer" : "briefing"));

    if (viewMode === "briefing") {
      const maxScroll = Math.max(0, briefingLines.length - briefingViewportHeight);
      if (key.name === "down" || key.name === "j") return setBriefingScroll((s) => Math.min(maxScroll, s + 1));
      if (key.name === "up" || key.name === "k") return setBriefingScroll((s) => Math.max(0, s - 1));
      if (key.name === "pagedown" || key.name === "d")
        return setBriefingScroll((s) => Math.min(maxScroll, s + Math.max(4, Math.floor(briefingViewportHeight / 2))));
      if (key.name === "pageup" || key.name === "u")
        return setBriefingScroll((s) => Math.max(0, s - Math.max(4, Math.floor(briefingViewportHeight / 2))));
      if (key.name === "y" && activeBriefing && copyToClipboard(activeBriefing.markdown))
        showToast("Copied briefing to clipboard");
      return;
    }

    const windowMap: Record<string, TimeWindow> = { "1": "12h", "2": "24h", "3": "48h", "4": "all" };
    if (key.name && windowMap[key.name]) {
      setTimeWindow(windowMap[key.name]!);
      setProjectIdx(0);
      setSessionIdx(0);
      return;
    }
    if (key.name === "a") {
      const cycle: Array<AgentId | "all"> = ["all", ...ALL_AGENTS];
      setAgentFilter(cycle[(cycle.indexOf(agentFilter) + 1) % cycle.length]!);
      setProjectIdx(0);
      setSessionIdx(0);
      return;
    }
    if (key.name === "tab" || key.name === "h" || key.name === "l" || key.name === "left" || key.name === "right") {
      setFocusPane((prev) => (prev === "projects" ? "sessions" : "projects"));
      return;
    }
    if (key.name === "c" && selectedProject && selectedProject.projectPath !== "(unknown workspace)") {
      const cmd = `cd "${selectedProject.projectPath}"`;
      showToast(copyToClipboard(cmd) ? `Copied: ${cmd}` : cmd);
      return;
    }

    const delta = key.name === "down" || key.name === "j" ? 1 : key.name === "up" || key.name === "k" ? -1 : 0;
    if (delta !== 0) {
      if (focusPane === "projects") {
        setProjectIdx((i) => Math.max(0, Math.min(Math.max(0, projects.length - 1), i + delta)));
        setSessionIdx(0);
      } else {
        setSessionIdx((i) => Math.max(0, Math.min(Math.max(0, projectSessions.length - 1), i + delta)));
      }
    }
  });

  const leftWidth = Math.max(32, Math.floor(width * 0.36));
  const rightWidth = Math.max(40, width - leftWidth - 2);
  const bodyHeight = Math.max(12, height - 6);

  return (
    <box flexDirection="column" width={width} height={height} overflow="hidden" backgroundColor="#0F1419">
      <box
        height={3}
        flexShrink={0}
        overflow="hidden"
        border
        borderColor="#30363D"
        paddingLeft={1}
        paddingRight={1}
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
      >
        <text fg="#F0F6FC">
          <strong>am-prayer</strong>{" "}
          <span fg="#8B949E">
            · {projects.length} proj · {filteredSessions.length} sess ·{" "}
          </span>
          <span fg={modelConfig.auth === "subscription" ? "#58D68D" : "#F4D03F"}>
            {modelConfig.provider}:{modelConfig.auth === "subscription" ? "sub" : "api"}
          </span>
        </text>
        <text fg="#8B949E">
          <span fg={timeWindow === "12h" ? "#58A6FF" : "#8B949E"}>[1]12h</span>{" "}
          <span fg={timeWindow === "24h" ? "#58A6FF" : "#8B949E"}>[2]24h</span>{" "}
          <span fg={timeWindow === "48h" ? "#58A6FF" : "#8B949E"}>[3]48h</span>{" "}
          <span fg={timeWindow === "all" ? "#58A6FF" : "#8B949E"}>[4]All</span>{" "}
          |{" "}
          <span fg={agentFilter === "all" ? "#F0F6FC" : agentColor(agentFilter)}>
            {agentFilter.toUpperCase()}
          </span>
        </text>
      </box>

      {viewMode === "briefing" ? (
        <BriefingView
          width={width}
          wrapWidth={briefingWrapWidth}
          viewportHeight={briefingViewportHeight}
          routeLabel={routeLabel}
          targetTitle={activeBriefing?.targetLabel ?? (selectedProject ? selectedProject.projectName : "All Projects")}
          loading={aiLoading}
          status={aiStatus}
          toolTrace={aiToolTrace}
          error={aiError}
          activeBriefing={activeBriefing}
          prayer={prayer}
          lines={briefingLines}
          scroll={briefingScroll}
        />
      ) : (
        <ExplorerView
          leftWidth={leftWidth}
          rightWidth={rightWidth}
          bodyHeight={bodyHeight}
          focusPane={focusPane}
          modalOpen={showTimelineModal}
          referenceNow={referenceNow}
          projects={projects}
          selectedProjectIdx={safeProjectIdx}
          selectedProject={selectedProject}
          projectSessions={projectSessions}
          selectedSessionIdx={safeSessionIdx}
          selectedSession={selectedSession}
        />
      )}

      <box
        height={3}
        flexShrink={0}
        overflow="hidden"
        border
        borderColor="#30363D"
        paddingLeft={1}
        paddingRight={1}
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
      >
        {viewMode === "briefing" ? (
          <text fg="#8B949E">
            ↑/↓/u/d: scroll · t: timeline · b: brief all · r: project · p: provider · R: refresh · y: copy · Esc: back · q: quit
          </text>
        ) : (
          <text fg="#8B949E">
            <span fg="#58A6FF">[t] Timeline</span> · <span fg="#58A6FF">[b] Brief All</span> · <span fg="#58A6FF">[r] Project</span> · <span fg="#58D68D">[p] {modelConfig.provider}</span> · Tab · 1-4 · c: cd · q: quit
          </text>
        )}
        {toast ? <text fg="#58D68D">{toast}</text> : null}
      </box>

      {showTimelineModal ? (
        <TimelineModal
          left={modalLeft}
          top={modalTop}
          width={modalWidth}
          height={modalHeight}
          contentWidth={modalContentWidth}
          viewportHeight={modalViewportHeight}
          timeWindow={timeWindow}
          providerLabel={modelConfig.provider}
          routeLabel={routeLabel}
          loading={timelineLoading}
          hasAiText={Boolean(timelineAiText)}
          status={timelineStatus}
          error={timelineError}
          lines={modalLines}
          scroll={modalScroll}
        />
      ) : null}
    </box>
  );
}
