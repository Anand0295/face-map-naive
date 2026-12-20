import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  ChevronRight,
  HelpCircle,
  Layers,
  MessageSquare,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  DEMO_FACE_MAP,
  computeFullFaceAnalysis,
  detectSector,
  extractPoseFromLandmarks,
  getFaceLandmarker,
  type FullFaceMap,
  type ScanSector,
} from './utils/faceLandmarker';
import { FaceIdRing } from './components/FaceIdRing';

type InputMode = 'demo' | 'camera' | 'upload';
type SidebarTab = 'mirror' | 'saved' | 'depth' | 'identity' | 'faq';

const STUDIO_PORTRAIT_URL =
  'https://image.pollinations.ai/prompt/Clean%20front%20facing%20studio%20portrait%20of%20a%20young%20woman%20neutral%20expression%20hair%20tied%20back%20pure%20white%20background%20even%20soft%20lighting?width=640&height=640&nologo=true&seed=77';

function ZoneThumb({ zone }: { zone: 'forehead' | 'eyes' | 'nose' | 'chin' }) {
  return (
    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#F3F4F6] border border-[#E5E7EB] flex items-center justify-center">
      <svg viewBox="0 0 48 48" className="h-11 w-11" aria-hidden="true">
        <ellipse cx="24" cy="25" rx="13" ry="16" fill="#E5E7EB" stroke="#9CA3AF" strokeWidth="1" />
        {zone === 'forehead' && (
          <path d="M12 19 C15 10, 33 10, 36 19 Z" fill="#C084FC" fillOpacity="0.45" />
        )}
        {zone === 'eyes' && (
          <>
            <ellipse cx="18" cy="23" rx="4" ry="2.5" fill="#A855F7" fillOpacity="0.35" stroke="#7E22CE" strokeWidth="0.9" />
            <ellipse cx="30" cy="23" rx="4" ry="2.5" fill="#A855F7" fillOpacity="0.35" stroke="#7E22CE" strokeWidth="0.9" />
          </>
        )}
        {zone === 'nose' && (
          <path d="M24 19 L20 29 L28 29 Z" fill="#A855F7" fillOpacity="0.35" stroke="#7E22CE" strokeWidth="0.9" />
        )}
        {zone === 'chin' && (
          <path d="M14 32 Q24 41 34 32 L30 37 Q24 42 18 37 Z" fill="#A855F7" fillOpacity="0.35" />
        )}
        <circle cx="19" cy="23" r="1.2" fill="#4B5563" />
        <circle cx="29" cy="23" r="1.2" fill="#4B5563" />
        <path d="M20 32 Q24 34 28 32" fill="none" stroke="#6B7280" strokeWidth="1.1" />
      </svg>
    </div>
  );
}

export function App() {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('mirror');
  const [inputMode, setInputMode] = useState<InputMode>('demo');
  const [faceMap, setFaceMap] = useState<FullFaceMap>(DEMO_FACE_MAP);
  const [savedAnalyses, setSavedAnalyses] = useState<Array<{ id: string; time: string; map: FullFaceMap }>>([]);
  const [expandedZone, setExpandedZone] = useState<string | null>(null);

  const [capturedSectors, setCapturedSectors] = useState<Record<ScanSector, boolean>>({
    center: true,
    left: false,
    right: false,
    up: false,
    down: false,
  });
  const [activeSector, setActiveSector] = useState<ScanSector>('center');
  const [demoYaw, setDemoYaw] = useState(0);
  const [demoPitch, setDemoPitch] = useState(0);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [backendUrl, setBackendUrl] = useState('http://localhost:8000');
  const [backendResult, setBackendResult] = useState<{ embedding_dim?: number; depth_points?: number; status: string } | null>(null);
  const [scanStatus, setScanStatus] = useState('Move your head slowly to complete the Face ID circle.');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const stopCamera = () => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const callOption2Backend = async (blob: Blob) => {
    try {
      const form = new FormData();
      form.append('file', blob, 'face.jpg');
      const res = await fetch(`${backendUrl.replace(/\/$/, '')}/analyze`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setBackendResult({
        embedding_dim: data.embedding_dim,
        depth_points: data.depth_points,
        status: `InsightFace (${data.embedding_dim}D) + Depth Anything V2 (${data.depth_points?.toLocaleString()} pts) connected`,
      });
    } catch {
      setBackendResult({
        status: 'Option 2 backend offline — using in-browser 478-point MediaPipe engine.',
      });
    }
  };

  const startLiveCamera = async () => {
    stopCamera();
    setInputMode('camera');
    setSidebarTab('mirror');
    setScanStatus('Loading 478-point FaceLandmarker...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 640 },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const landmarker = await getFaceLandmarker('VIDEO');
      setScanStatus('Move your head slowly to complete the circle.');

      let lastTime = -1;
      const tick = () => {
        const video = videoRef.current;
        const canvas = overlayCanvasRef.current;
        if (!video || !canvas || video.readyState < 2) {
          rafRef.current = requestAnimationFrame(tick);
          return;
        }
        if (video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          const result = landmarker.detectForVideo(video, performance.now());
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (result.faceLandmarks?.[0]) {
              const lm = result.faceLandmarks[0];
              const pose = extractPoseFromLandmarks(lm);
              const sec = detectSector(pose.yawDeg, pose.pitchDeg);
              setActiveSector(sec);
              setCapturedSectors((prev) => (prev[sec] ? prev : { ...prev, [sec]: true }));

              if (sec === 'center') {
                setFaceMap(computeFullFaceAnalysis(lm));
              }

              ctx.fillStyle = '#EF4444';
              for (let i = 0; i < lm.length; i += 2) {
                const px = (1 - lm[i].x) * canvas.width;
                const py = lm[i].y * canvas.height;
                ctx.beginPath();
                ctx.arc(px, py, 1.3, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setScanStatus('Camera unavailable. Use Upload or Demo tilt controls.');
      setInputMode('demo');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    setSidebarTab('mirror');
    const url = URL.createObjectURL(file);
    setUploadedUrl(url);
    setInputMode('upload');
    setScanStatus('Mapping 478 facial landmarks...');

    void callOption2Backend(file);

    const img = new Image();
    img.src = url;
    img.onload = async () => {
      try {
        const landmarker = await getFaceLandmarker('IMAGE');
        const res = landmarker.detect(img);
        if (res.faceLandmarks?.[0]) {
          const lm = res.faceLandmarks[0];
          const computed = computeFullFaceAnalysis(lm);
          setFaceMap(computed);
          const sec = detectSector(computed.yawDeg, computed.pitchDeg);
          setActiveSector(sec);
          setCapturedSectors((prev) => ({ ...prev, [sec]: true }));
          setScanStatus(`Mapped ${lm.length} landmarks (${sec}).`);

          const canvas = overlayCanvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.fillStyle = '#EF4444';
              for (const p of lm) {
                ctx.beginPath();
                ctx.arc(p.x * canvas.width, p.y * canvas.height, 1.3, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      } catch {
        setScanStatus('Photo loaded.');
      }
    };
  };

  const handleDemoTilt = (nextYaw: number, nextPitch: number) => {
    setDemoYaw(nextYaw);
    setDemoPitch(nextPitch);
    const sec = detectSector(nextYaw, nextPitch);
    setActiveSector(sec);
    setCapturedSectors((prev) => ({ ...prev, [sec]: true }));
    setFaceMap((prev) => ({ ...prev, yawDeg: nextYaw, pitchDeg: nextPitch }));
  };

  const totalTicks = 44;
  const filledTicks = Math.round((faceMap.harmonyScore / 100) * totalTicks);
  const getTickColor = (idx: number) => {
    if (idx >= filledTicks) return '#E5E7EB';
    const t = idx / totalTicks;
    if (t < 0.35) return '#7BA6F7';
    if (t < 0.65) return '#C59DF6';
    return '#8ED8CE';
  };

  const navItems: Array<{ id: SidebarTab; label: string; icon: React.ReactNode }> = [
    { id: 'mirror', label: 'AI Face Mirror', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'saved', label: 'Saved Analyses', icon: <Bookmark className="h-4 w-4" /> },
    { id: 'depth', label: '3D Depth Map', icon: <Layers className="h-4 w-4" /> },
    { id: 'identity', label: 'Identity Unlock', icon: <ShieldCheck className="h-4 w-4" /> },
    { id: 'faq', label: 'FAQ', icon: <HelpCircle className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-[1220px] rounded-[26px] bg-white/80 backdrop-blur-md border border-white shadow-[0_24px_70px_rgba(15,23,42,0.08)] p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT SIDEBAR (Matching Screenshot 100%) */}
          <aside className="rounded-2xl bg-white border border-[#F1F3F5] p-4 flex flex-col justify-between lg:col-span-3">
            <div>
              <div className="flex items-center gap-2.5 px-2 pb-6 pt-1">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#111827] text-white">
                  <ScanFace className="h-4 w-4" />
                </div>
                <span className="text-sm font-semibold text-[#111827]">Atelier Face AI</span>
              </div>

              <nav className="flex flex-col gap-1.5">
                {navItems.map((item) => {
                  const active = sidebarTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSidebarTab(item.id)}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-[#EEF2FF] via-[#FDF2F8] to-[#F5F3FF] text-[#111827] font-semibold'
                          : 'text-[#4B5563] hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <span className={active ? 'text-[#7C3AED]' : 'text-[#6B7280]'}>{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="mt-8 px-2 text-[11px] leading-relaxed text-[#9CA3AF]">
              Option 2 Stack: InsightFace ArcFace + Depth Anything V2 + MediaPipe
            </div>
          </aside>

          {/* MAIN WORKSPACE (9 cols) */}
          <main className="lg:col-span-9 flex flex-col">
            {/* Top Header */}
            <header className="mb-5 flex items-center justify-between gap-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111827]">
                  AI Face Mirror
                </h1>
                <p className="text-xs text-[#6B7280]">
                  Upload Your Face · Detect Features
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={startLiveCamera}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    inputMode === 'camera'
                      ? 'bg-[#111827] text-white'
                      : 'bg-white border border-[#E5E7EB] text-[#111827] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Live
                </button>

                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#E5E7EB] px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB] transition cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setInputMode('demo');
                    setCapturedSectors({ center: true, left: false, right: false, up: false, down: false });
                    setDemoYaw(0);
                    setDemoPitch(0);
                  }}
                  className="rounded-full bg-white border border-[#E5E7EB] p-1.5 text-[#111827] hover:bg-[#F9FAFB] cursor-pointer"
                  title="Reset"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>

                <img
                  src={STUDIO_PORTRAIT_URL}
                  alt="Profile"
                  className="h-8 w-8 rounded-full object-cover border border-[#E5E7EB]"
                />
              </div>
            </header>

            {sidebarTab === 'mirror' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 flex-1">
                {/* CENTER: YOUR FACE (6 cols) */}
                <section className="rounded-2xl bg-white border border-[#F1F3F5] p-6 flex flex-col justify-between lg:col-span-6">
                  <div className="text-sm font-medium text-[#111827]">Your Face</div>

                  <div className="relative mx-auto my-4 h-[290px] w-[290px] sm:h-[320px] sm:w-[320px]">
                    <FaceIdRing capturedSectors={capturedSectors} activeSector={activeSector} />

                    <div className="relative h-full w-full p-7">
                      <div className="relative h-full w-full overflow-hidden rounded-full bg-[#F9FAFB] border border-[#E5E7EB]">
                        {inputMode === 'camera' && (
                          <video
                            ref={videoRef}
                            playsInline
                            muted
                            className="h-full w-full -scale-x-100 object-cover"
                          />
                        )}
                        {inputMode === 'upload' && uploadedUrl && (
                          <img src={uploadedUrl} alt="Uploaded face" className="h-full w-full object-cover" />
                        )}
                        {inputMode === 'demo' && (
                          <>
                            <img
                              src={STUDIO_PORTRAIT_URL}
                              alt="Face scan"
                              className="h-full w-full object-cover"
                              style={{
                                transform: `translate(${(demoYaw / 30) * 10}px, ${(demoPitch / 25) * 8}px)`,
                                transition: 'transform 120ms ease-out',
                              }}
                            />
                            <svg viewBox="0 0 300 300" className="pointer-events-none absolute inset-0 h-full w-full">
                              <g
                                stroke="#EF4444"
                                strokeOpacity="0.65"
                                strokeWidth="0.9"
                                fill="none"
                                transform={`translate(${(demoYaw / 30) * 10}, ${(demoPitch / 25) * 8})`}
                              >
                                <polygon points="150,58 98,128 112,202 150,236 188,202 202,128" />
                                <line x1="150" y1="58" x2="150" y2="236" />
                                <line x1="98" y1="128" x2="202" y2="128" />
                                <line x1="112" y1="202" x2="188" y2="202" />
                                <polyline points="118,128 135,120 150,145 165,120 182,128" />
                                <polyline points="130,175 150,165 170,175 150,192 130,175" />
                              </g>
                              <g
                                fill="#FFFFFF"
                                stroke="#EF4444"
                                strokeWidth="1.2"
                                transform={`translate(${(demoYaw / 30) * 10}, ${(demoPitch / 25) * 8})`}
                              >
                                {[
                                  [150, 58],
                                  [98, 128],
                                  [202, 128],
                                  [112, 202],
                                  [188, 202],
                                  [150, 236],
                                  [135, 120],
                                  [165, 120],
                                  [150, 145],
                                  [150, 165],
                                  [130, 175],
                                  [170, 175],
                                ].map(([cx, cy], idx) => (
                                  <circle key={idx} cx={cx} cy={cy} r="2.2" />
                                ))}
                              </g>
                            </svg>
                          </>
                        )}

                        <canvas
                          ref={overlayCanvasRef}
                          width={320}
                          height={320}
                          className="pointer-events-none absolute inset-0 h-full w-full"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-5 gap-1.5">
                      {(['center', 'left', 'right', 'up', 'down'] as ScanSector[]).map((sec) => {
                        const done = capturedSectors[sec];
                        return (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              if (inputMode === 'demo') {
                                const presets: Record<ScanSector, [number, number]> = {
                                  center: [0, 0],
                                  left: [-22, 0],
                                  right: [22, 0],
                                  up: [0, -18],
                                  down: [0, 18],
                                };
                                handleDemoTilt(...presets[sec]);
                              }
                            }}
                            className={`rounded-full py-1 text-[11px] font-medium capitalize transition cursor-pointer ${
                              done
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : activeSector === sec
                                ? 'bg-[#E0F2FE] text-[#0369A1]'
                                : 'bg-[#F3F4F6] text-[#6B7280]'
                            }`}
                          >
                            {sec}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-center text-[11px] text-[#6B7280]">{scanStatus}</p>
                  </div>
                </section>

                {/* RIGHT: ANALYZE RESULT (6 cols) */}
                <section className="rounded-2xl bg-[#F4F6FA] border border-[#EEF0F4] p-5 flex flex-col justify-between lg:col-span-6">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-[#111827]">Analyze Result</span>
                      <span className="rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-1 text-xs font-medium text-[#111827]">
                        Good
                      </span>
                    </div>

                    <div className="mt-2 flex items-baseline gap-1">
                      <span className="text-4xl font-semibold tracking-tight text-[#111827]">
                        {faceMap.harmonyScore}
                      </span>
                      <span className="text-lg font-medium text-[#9CA3AF]">/100</span>
                    </div>

                    <div className="mt-3 flex gap-[3px]">
                      {Array.from({ length: totalTicks }, (_, idx) => (
                        <div
                          key={idx}
                          className="h-4 flex-1 rounded-[2px]"
                          style={{ backgroundColor: getTickColor(idx) }}
                        />
                      ))}
                    </div>

                    <div className="mt-4 flex flex-col gap-2.5">
                      {faceMap.zones.map((zone) => {
                        const isOpen = expandedZone === zone.id;
                        return (
                          <div
                            key={zone.id}
                            className="rounded-2xl bg-white border border-[#F1F3F5] p-3"
                          >
                            <div className="flex items-start gap-3">
                              <ZoneThumb zone={zone.id} />
                              <div className="min-w-0 flex-1">
                                <h2 className="text-sm font-semibold text-[#111827]">{zone.title}</h2>
                                <p className="mt-0.5 text-xs leading-snug text-[#6B7280]">
                                  {zone.summary}
                                </p>
                                {isOpen && (
                                  <p className="mt-2 border-t border-[#F3F4F6] pt-2 text-xs text-[#374151]">
                                    {zone.detail}
                                  </p>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setExpandedZone(isOpen ? null : zone.id)}
                                  className="mt-1 text-xs font-medium text-[#3B82F6] hover:underline cursor-pointer"
                                >
                                  {isOpen ? 'show less' : 'see more'}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bottom Dark Pill Button Matching Screenshot */}
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSavedAnalyses((prev) => [
                          { id: `a-${Date.now()}`, time: new Date().toLocaleTimeString(), map: faceMap },
                          ...prev,
                        ]);
                        setSidebarTab('depth');
                      }}
                      className="w-full rounded-full bg-[#111827] text-white py-3 px-5 text-xs font-medium flex items-center justify-between shadow-[0_8px_24px_rgba(168,85,247,0.22)] hover:bg-[#1F2937] transition cursor-pointer"
                    >
                      <span>View 3D Depth Map &amp; Save Analysis</span>
                      <ChevronRight className="h-4 w-4 text-[#C4B5FD]" />
                    </button>
                  </div>
                </section>
              </div>
            )}

            {sidebarTab === 'saved' && (
              <div className="rounded-2xl bg-white border border-[#F1F3F5] p-6">
                <h2 className="text-base font-semibold">Saved Analyses</h2>
                {savedAnalyses.length === 0 ? (
                  <p className="mt-2 text-xs text-[#6B7280]">No saved scans yet.</p>
                ) : (
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {savedAnalyses.map((s) => (
                      <div key={s.id} className="rounded-xl border border-[#E5E7EB] p-4">
                        <div className="text-xs text-[#6B7280]">{s.time}</div>
                        <div className="mt-1 text-2xl font-semibold">{s.map.harmonyScore}/100</div>
                        <div className="mt-1 text-xs">{s.map.faceShape} · {s.map.landmarkCount} pts</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(sidebarTab === 'depth' || sidebarTab === 'identity') && (
              <div className="rounded-2xl bg-white border border-[#F1F3F5] p-6 space-y-4">
                <h2 className="text-base font-semibold">
                  Option 2 Backend: InsightFace (ArcFace) + Depth Anything V2
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Connect the FastAPI backend (`backend/server.py`) for 512-D ArcFace identity embeddings and 30,000-point Depth Anything V2 3D face depth maps.
                </p>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={backendUrl}
                    onChange={(e) => setBackendUrl(e.target.value)}
                    className="flex-1 rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs"
                    placeholder="http://localhost:8000"
                  />
                </div>
                {backendResult && (
                  <div className="rounded-xl bg-[#F4F6FA] p-3 text-xs text-[#111827]">
                    {backendResult.status}
                  </div>
                )}
              </div>
            )}

            {sidebarTab === 'faq' && (
              <div className="rounded-2xl bg-white border border-[#F1F3F5] p-6 space-y-2">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#7C3AED]" />
                  How Option 2 Face ID Mapping Works
                </h2>
                <p className="text-xs leading-relaxed text-[#6B7280]">
                  In-browser MediaPipe tracks 478 3D landmarks and head tilt angles in real time. When connected to `backend/server.py`, InsightFace (`buffalo_l`) extracts a 512-D ArcFace identity vector and Depth Anything V2 generates a dense 30,000+ point 3D depth map.
                </p>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export default App;
