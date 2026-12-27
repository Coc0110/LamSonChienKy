import React, { useEffect, useRef, useState } from 'react';
import { Activity, Copy, Check, Play, X } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useGameStore } from '../../store/gameStore';

interface PerfSnapshot {
  fps: number;
  avgFps: number;
  onePercentLow: number;
  avgFrameMs: number;
  p99FrameMs: number;
  jsHeapUsedMB: number | null;
  jsHeapTotalMB: number | null;
  domNodes: number;
  loadTimeMs: number | null;
  domReadyMs: number | null;
  gpuRenderer: string;
  hardwareCores: number;
  deviceMemoryGB: number | null;
  viewport: string;
}

interface RecordedSampleSummary {
  scene: string;
  durationSec: number;
  frames: number;
  avgFps: number;
  onePercentLow: number;
  avgFrameMs: number;
  p99FrameMs: number;
  jsHeapUsedMB: number | null;
  loadTimeMs: number | null;
  gpuRenderer: string;
  viewport: string;
  userAgent: string;
  capturedAt: string;
}

function detectWebGLRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    if (!gl || !('getExtension' in gl)) return 'Không hỗ trợ WebGL';
    const webgl = gl as WebGLRenderingContext;
    const ext = webgl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = webgl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof renderer === 'string' && renderer.trim()) return renderer.trim();
    }
    const fallback = webgl.getParameter(webgl.RENDERER);
    return typeof fallback === 'string' ? fallback : 'WebGL Generic';
  } catch {
    return 'Không xác định';
  }
}

function getNavigationTimings(): { loadTimeMs: number | null; domReadyMs: number | null } {
  try {
    const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const nav = entries[0];
    if (!nav) return { loadTimeMs: null, domReadyMs: null };
    return {
      loadTimeMs: nav.loadEventEnd > 0 ? Math.round(nav.loadEventEnd - nav.startTime) : null,
      domReadyMs:
        nav.domContentLoadedEventEnd > 0
          ? Math.round(nav.domContentLoadedEventEnd - nav.startTime)
          : null,
    };
  } catch {
    return { loadTimeMs: null, domReadyMs: null };
  }
}

function getHeapMB(): { used: number | null; total: number | null } {
  const perf = performance as Performance & {
    memory?: { usedJSHeapSize: number; totalJSHeapSize: number };
  };
  if (!perf.memory) return { used: null, total: null };
  return {
    used: Math.round((perf.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10,
    total: Math.round((perf.memory.totalJSHeapSize / (1024 * 1024)) * 10) / 10,
  };
}

function computeFrameStats(deltas: number[]): {
  avgFps: number;
  onePercentLow: number;
  avgFrameMs: number;
  p99FrameMs: number;
} {
  if (deltas.length === 0) {
    return { avgFps: 0, onePercentLow: 0, avgFrameMs: 0, p99FrameMs: 0 };
  }
  const sum = deltas.reduce((acc, v) => acc + v, 0);
  const avgFrameMs = sum / deltas.length;
  const sorted = [...deltas].sort((a, b) => b - a); // longest frames first
  const p99Idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * 0.01)));
  const p99FrameMs = sorted[p99Idx];
  const top1Count = Math.max(1, Math.ceil(sorted.length * 0.01));
  const avgSlowest =
    sorted.slice(0, top1Count).reduce((acc, v) => acc + v, 0) / top1Count;
  return {
    avgFps: avgFrameMs > 0 ? Math.round((1000 / avgFrameMs) * 10) / 10 : 0,
    onePercentLow: avgSlowest > 0 ? Math.round((1000 / avgSlowest) * 10) / 10 : 0,
    avgFrameMs: Math.round(avgFrameMs * 100) / 100,
    p99FrameMs: Math.round(p99FrameMs * 100) / 100,
  };
}

export const PerformanceProfilerOverlay: React.FC = () => {
  const isOpen = useUIStore((s) => s.isPerfProfilerOpen);
  const setOpen = useUIStore((s) => s.setPerfProfilerOpen);
  const showMainMenu = useUIStore((s) => s.showMainMenu);
  const activeRegion3D = useUIStore((s) => s.activeRegion3D);
  const isWarRoomOpen = useUIStore((s) => s.isWarRoomOpen);
  const regionLayouts = useGameStore((s) => s.regionLayouts);
  const inkStreamsCount = useGameStore((s) => s.inkStreams.length);

  const [snap, setSnap] = useState<PerfSnapshot>(() => {
    const nav = getNavigationTimings();
    const heap = getHeapMB();
    const navExt = navigator as Navigator & { deviceMemory?: number };
    return {
      fps: 0,
      avgFps: 0,
      onePercentLow: 0,
      avgFrameMs: 0,
      p99FrameMs: 0,
      jsHeapUsedMB: heap.used,
      jsHeapTotalMB: heap.total,
      domNodes: 0,
      loadTimeMs: nav.loadTimeMs,
      domReadyMs: nav.domReadyMs,
      gpuRenderer: detectWebGLRenderer(),
      hardwareCores: navigator.hardwareConcurrency || 0,
      deviceMemoryGB: typeof navExt.deviceMemory === 'number' ? navExt.deviceMemory : null,
      viewport: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x`,
    };
  });

  const [isRecording, setIsRecording] = useState(false);
  const [recordCountdown, setRecordCountdown] = useState(0);
  const [recordedSummary, setRecordedSummary] = useState<RecordedSampleSummary | null>(null);
  const [copied, setCopied] = useState(false);

  const recordingRef = useRef<{
    active: boolean;
    startTs: number;
    deltas: number[];
    scene: string;
  }>({ active: false, startTs: 0, deltas: [], scene: '' });

  const sceneLabel = showMainMenu
    ? 'Trang chủ'
    : isWarRoomOpen
      ? `Sa bàn Vệt mực 2D (${inkStreamsCount} dòng)`
      : activeRegion3D
        ? `Bản Doanh 3D (${
            (regionLayouts[activeRegion3D.cityId]?.buildings ?? []).filter(
              (b) => b.status !== 'destroyed'
            ).length
          } công trình)`
        : 'Bản đồ Chiến lược 2D';

  useEffect(() => {
    if (!isOpen) return;

    const deltas: number[] = [];
    let lastTs = performance.now();
    let lastUiUpdate = lastTs;
    let rafId = 0;

    const loop = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      if (dt > 0.5 && dt < 1000) {
        deltas.push(dt);
        if (deltas.length > 240) deltas.shift();
        if (recordingRef.current.active) {
          recordingRef.current.deltas.push(dt);
          const elapsed = (now - recordingRef.current.startTs) / 1000;
          if (elapsed >= 10) {
            const stats = computeFrameStats(recordingRef.current.deltas);
            const heap = getHeapMB();
            const nav = getNavigationTimings();
            setRecordedSummary({
              scene: recordingRef.current.scene,
              durationSec: 10,
              frames: recordingRef.current.deltas.length,
              avgFps: stats.avgFps,
              onePercentLow: stats.onePercentLow,
              avgFrameMs: stats.avgFrameMs,
              p99FrameMs: stats.p99FrameMs,
              jsHeapUsedMB: heap.used,
              loadTimeMs: nav.loadTimeMs,
              gpuRenderer: detectWebGLRenderer(),
              viewport: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x`,
              userAgent: navigator.userAgent,
              capturedAt: new Date().toLocaleString('vi-VN'),
            });
            recordingRef.current.active = false;
            setIsRecording(false);
            setRecordCountdown(0);
          } else {
            setRecordCountdown(Math.max(1, Math.ceil(10 - elapsed)));
          }
        }
      }

      if (now - lastUiUpdate >= 350) {
        lastUiUpdate = now;
        const recent = deltas.slice(-20);
        const instantAvg =
          recent.length > 0 ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
        const stats = computeFrameStats(deltas);
        const heap = getHeapMB();
        const nav = getNavigationTimings();
        setSnap((prev) => ({
          ...prev,
          fps: instantAvg > 0 ? Math.round(1000 / instantAvg) : 0,
          avgFps: stats.avgFps,
          onePercentLow: stats.onePercentLow,
          avgFrameMs: stats.avgFrameMs,
          p99FrameMs: stats.p99FrameMs,
          jsHeapUsedMB: heap.used,
          jsHeapTotalMB: heap.total,
          domNodes: document.getElementsByTagName('*').length,
          loadTimeMs: nav.loadTimeMs ?? prev.loadTimeMs,
          domReadyMs: nav.domReadyMs ?? prev.domReadyMs,
          viewport: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x`,
        }));
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  if (!isOpen) return null;

  const startTenSecondRecord = () => {
    setRecordedSummary(null);
    recordingRef.current = {
      active: true,
      startTs: performance.now(),
      deltas: [],
      scene: sceneLabel,
    };
    setIsRecording(true);
    setRecordCountdown(10);
  };

  const copySummary = async () => {
    const payload = recordedSummary ?? {
      scene: sceneLabel,
      avgFps: snap.avgFps,
      onePercentLow: snap.onePercentLow,
      avgFrameMs: snap.avgFrameMs,
      p99FrameMs: snap.p99FrameMs,
      jsHeapUsedMB: snap.jsHeapUsedMB,
      loadTimeMs: snap.loadTimeMs,
      gpuRenderer: snap.gpuRenderer,
      cores: snap.hardwareCores,
      ramGB: snap.deviceMemoryGB,
      viewport: snap.viewport,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const isSoftwareRenderer = /swiftshader|llvmpipe|software/i.test(snap.gpuRenderer);

  return (
    <div
      className="fixed bottom-3 right-3 z-[3000] w-[320px] rounded-lg border border-amber-500/50 bg-[#14110e]/92 p-3 text-[#f5ecd8] shadow-2xl font-standard text-[11px] select-text backdrop-blur-xs"
      role="region"
      aria-label="Bảng đo hiệu năng thực tế"
    >
      <div className="flex items-center justify-between border-b border-amber-500/25 pb-1.5">
        <div className="flex items-center gap-1.5 font-bold text-amber-300">
          <Activity className="h-3.5 w-3.5" />
          <span>Đo Hiệu Năng Thực Tế (Ctrl+Shift+P)</span>
        </div>
        <button
          type="button"
          data-plain-btn=""
          onClick={() => setOpen(false)}
          className="rounded p-0.5 text-amber-200/70 hover:bg-white/10 hover:text-white cursor-pointer"
          aria-label="Đóng bảng đo hiệu năng"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded bg-black/45 px-2 py-1.5 border border-white/10">
          <div className="text-[10px] text-stone-400">FPS thực</div>
          <div
            className={`text-base font-bold ${
              snap.fps >= 55 ? 'text-emerald-400' : snap.fps >= 30 ? 'text-amber-300' : 'text-red-400'
            }`}
          >
            {snap.fps}
          </div>
        </div>
        <div className="rounded bg-black/45 px-2 py-1.5 border border-white/10">
          <div className="text-[10px] text-stone-400">TB / 1% Low</div>
          <div className="text-xs font-bold text-amber-200 mt-0.5">
            {snap.avgFps} / {snap.onePercentLow}
          </div>
        </div>
        <div className="rounded bg-black/45 px-2 py-1.5 border border-white/10">
          <div className="text-[10px] text-stone-400">Frame (ms)</div>
          <div className="text-xs font-bold text-sky-300 mt-0.5">
            {snap.avgFrameMs} <span className="text-[9px] text-stone-400">(p99:{snap.p99FrameMs})</span>
          </div>
        </div>
      </div>

      <div className="mt-2 space-y-1 text-[10.5px] leading-tight text-stone-300">
        <div className="flex justify-between gap-2">
          <span className="text-stone-400">Cảnh hiện tại:</span>
          <span className="font-semibold text-amber-100 truncate">{sceneLabel}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-stone-400">JS Heap / DOM:</span>
          <span>
            {snap.jsHeapUsedMB !== null ? `${snap.jsHeapUsedMB} / ${snap.jsHeapTotalMB} MB` : 'N/A'} ·{' '}
            {snap.domNodes} nodes
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-stone-400">Tải trang (DOM / Load):</span>
          <span>
            {snap.domReadyMs ?? '—'} ms / {snap.loadTimeMs ?? '—'} ms
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-stone-400">CPU / RAM / Khung hình:</span>
          <span>
            {snap.hardwareCores}T · {snap.deviceMemoryGB ?? '?'}GB · {snap.viewport}
          </span>
        </div>
        <div className="pt-0.5">
          <span className="text-stone-400">GPU WebGL: </span>
          <span className={isSoftwareRenderer ? 'text-red-400 font-semibold' : 'text-emerald-300'}>
            {snap.gpuRenderer}
          </span>
        </div>
      </div>

      {recordedSummary && (
        <div className="mt-2 rounded border border-emerald-500/40 bg-emerald-950/50 p-2 text-[10px] text-emerald-100 space-y-0.5">
          <div className="font-bold text-emerald-300">
            Mẫu 10 giây ({recordedSummary.scene}): {recordedSummary.frames} khung hình
          </div>
          <div>
            TB: <strong>{recordedSummary.avgFps} FPS</strong> · 1% Low:{' '}
            <strong>{recordedSummary.onePercentLow} FPS</strong> · p99:{' '}
            <strong>{recordedSummary.p99FrameMs} ms</strong> · Heap:{' '}
            <strong>{recordedSummary.jsHeapUsedMB ?? 'N/A'} MB</strong>
          </div>
        </div>
      )}

      <div className="mt-2.5 flex gap-1.5">
        <button
          type="button"
          data-plain-btn=""
          disabled={isRecording}
          onClick={startTenSecondRecord}
          className="flex-1 flex items-center justify-center gap-1 rounded bg-amber-700 hover:bg-amber-600 disabled:opacity-60 px-2 py-1.5 text-[11px] font-bold text-white cursor-pointer"
        >
          <Play className="h-3 w-3" />
          <span>{isRecording ? `Đang đo (${recordCountdown}s)...` : 'Ghi mẫu 10 giây'}</span>
        </button>
        <button
          type="button"
          data-plain-btn=""
          onClick={copySummary}
          className="flex items-center justify-center gap-1 rounded border border-amber-500/40 bg-black/50 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Đã chép' : 'Chép JSON'}</span>
        </button>
      </div>
    </div>
  );
};
