import React, { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, Upload } from 'lucide-react';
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
import { NaiveDemoPortrait } from './components/NaiveZoneIcon';

type InputMode = 'demo' | 'camera' | 'upload';

const SECTOR_LABELS: Record<ScanSector, string> = {
  center: 'Look Center',
  left: 'Turn Left',
  right: 'Turn Right',
  up: 'Tilt Up',
  down: 'Tilt Down',
};

function ZoneThumb({ zone }: { zone: 'forehead' | 'eyes' | 'nose' | 'chin' }) {
  return (
    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#F2F4F8] border border-[#E5E7EB] flex items-center justify-center">
      <svg viewBox="0 0 48 48" className="h-11 w-11" aria-hidden="true">
        <ellipse cx="24" cy="25" rx="13" ry="16" fill="#E9ECEF" stroke="#6B7280" strokeWidth="1.2" />
        {zone === 'forehead' && (
          <path d="M12 19 C15 10, 33 10, 36 19 Z" fill="#C084FC" fillOpacity="0.45" />
        )}
        {zone === 'eyes' && (
          <>
            <ellipse cx="18" cy="23" rx="4" ry="2.5" fill="#A855F7" fillOpacity="0.35" stroke="#7E22CE" strokeWidth="1" />
            <ellipse cx="30" cy="23" rx="4" ry="2.5" fill="#A855F7" fillOpacity="0.35" stroke="#7E22CE" strokeWidth="1" />
          </>
        )}
        {zone === 'nose' && (
          <path d="M24 19 L20 29 L28 29 Z" fill="#A855F7" fillOpacity="0.35" stroke="#7E22CE" strokeWidth="1" />
        )}
        {zone === 'chin' && (
          <path d="M14 32 Q24 41 34 32 L30 37 Q24 42 18 37 Z" fill="#A855F7" fillOpacity="0.35" />
        )}
        <circle cx="19" cy="23" r="1.3" fill="#4B5563" />
        <circle cx="29" cy="23" r="1.3" fill="#4B5563" />
        <path d="M20 32 Q24 34 28 32" fill="none" stroke="#6B7280" strokeWidth="1.2" />
      </svg>
    </div>
  );
}

export function App() {
  const [inputMode, setInputMode] = useState<InputMode>('demo');
  const [faceMap, setFaceMap] = useState<FullFaceMap>(DEMO_FACE_MAP);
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
  const [scanStatus, setScanStatus] = useState('Tilt head or use angle controls to scan all 5 angles.');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const completedCount = Object.values(capturedSectors).filter(Boolean).length;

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

  const startLiveCamera = async () => {
    stopCamera();
    setInputMode('camera');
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
      setScanStatus('Slowly turn & tilt your head in a circle like Apple Face ID.');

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

              ctx.fillStyle = '#E11D48';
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
      setScanStatus('Camera unavailable. Using interactive Face ID tilt studio.');
      setInputMode('demo');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    const url = URL.createObjectURL(file);
    setUploadedUrl(url);
    setInputMode('upload');
    setScanStatus('Mapping 478 facial landmarks...');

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
          setScanStatus(`Mapped ${lm.length} landmarks (${SECTOR_LABELS[sec]}).`);

          const canvas = overlayCanvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.fillStyle = '#E11D48';
              for (const p of lm) {
                ctx.beginPath();
                ctx.arc(p.x * canvas.width, p.y * canvas.height, 1.3, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        } else {
          setScanStatus('No face detected in photo. Try a clearer front portrait.');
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

  // Segmented pastel tick bar matching the screenshot
  const totalTicks = 44;
  const filledTicks = Math.round((faceMap.harmonyScore / 100) * totalTicks);
  const getTickColor = (idx: number) => {
    if (idx >= filledTicks) return '#E5E7EB';
    const t = idx / totalTicks;
    if (t < 0.35) return '#7BA6F7';
    if (t < 0.65) return '#C59DF6';
    return '#8ED8CE';
  };

  return (
    <div className="min-h-screen p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-[1160px] rounded-[28px] bg-white/85 border border-white shadow-[0_20px_60px_rgba(30,41,59,0.08)] p-6 sm:p-8">
        {/* Top Header */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display-quirky text-2xl sm:text-3xl font-bold text-[#18181B]">
              AI Face Mirror
            </h1>
            <p className="text-xs sm:text-sm text-[#6B7280]">
              Upload Your Face · Detect Features · 478 Landmarks
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startLiveCamera}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                inputMode === 'camera'
                  ? 'bg-[#18181B] text-white'
                  : 'bg-[#F3F4F6] text-[#18181B] hover:bg-[#E5E7EB]'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Live Scan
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] px-3.5 py-2 text-xs font-medium text-[#18181B] hover:bg-[#E5E7EB] transition cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Photo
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] px-3 py-2 text-xs font-medium text-[#18181B] hover:bg-[#E5E7EB] transition cursor-pointer"
              title="Reset to interactive demo"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* 2-Column Layout Matching Screenshot (No Left Sidebar) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT COLUMN: YOUR FACE (6 cols) */}
          <section className="rounded-2xl bg-white border border-[#EEF0F4] p-6 flex flex-col justify-between lg:col-span-6">
            <div className="flex items-center justify-between">
              <span className="font-display-quirky text-base font-semibold text-[#18181B]">
                Your Face
              </span>
              <span className="rounded-full bg-[#F3F4F6] px-3 py-1 text-[11px] font-medium text-[#4B5563]">
                {completedCount}/5 Angles · {faceMap.faceShape}
              </span>
            </div>

            {/* Circular Face + Apple Face ID Ring */}
            <div className="relative mx-auto my-6 h-[310px] w-[310px] sm:h-[340px] sm:w-[340px]">
              <FaceIdRing capturedSectors={capturedSectors} activeSector={activeSector} />

              <div className="absolute inset-7 overflow-hidden rounded-full bg-[#F8FAFC] border border-[#E5E7EB]">
                {inputMode === 'camera' && (
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-full w-full -scale-x-100 object-cover"
                  />
                )}
                {inputMode === 'upload' && uploadedUrl && (
                  <img src={uploadedUrl} alt="Uploaded portrait" className="h-full w-full object-cover" />
                )}
                {inputMode === 'demo' && (
                  <NaiveDemoPortrait yawDeg={demoYaw} pitchDeg={demoPitch} />
                )}

                <canvas
                  ref={overlayCanvasRef}
                  width={320}
                  height={320}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                />
              </div>
            </div>

            {/* Angle Tilt Controls */}
            <div className="space-y-2.5">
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
                      className={`rounded-full py-1.5 text-[11px] font-medium capitalize transition cursor-pointer ${
                        done
                          ? 'bg-[#DCFCE7] text-[#166534]'
                          : activeSector === sec
                          ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                          : 'bg-[#F3F4F6] text-[#4B5563]'
                      }`}
                    >
                      {sec}
                    </button>
                  );
                })}
              </div>

              {inputMode === 'demo' && (
                <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F8FAFC] p-3 border border-[#EEF0F4]">
                  <label className="text-[11px] text-[#4B5563]">
                    Head Yaw ({demoYaw} deg)
                    <input
                      type="range"
                      min={-30}
                      max={30}
                      value={demoYaw}
                      onChange={(e) => handleDemoTilt(Number(e.target.value), demoPitch)}
                      className="mt-1 w-full accent-[#18181B]"
                    />
                  </label>
                  <label className="text-[11px] text-[#4B5563]">
                    Head Pitch ({demoPitch} deg)
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      value={demoPitch}
                      onChange={(e) => handleDemoTilt(demoYaw, Number(e.target.value))}
                      className="mt-1 w-full accent-[#18181B]"
                    />
                  </label>
                </div>
              )}

              <p className="text-center text-[11px] text-[#6B7280]">{scanStatus}</p>
            </div>
          </section>

          {/* RIGHT COLUMN: ANALYZE RESULT (6 cols) */}
          <section className="rounded-2xl bg-[#F6F8FB] border border-[#EEF0F4] p-6 lg:col-span-6">
            <div className="flex items-center justify-between">
              <span className="font-display-quirky text-base font-semibold text-[#18181B]">
                Analyze Result
              </span>
              <span className="rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-1 text-xs font-medium text-[#18181B]">
                {faceMap.harmonyScore >= 80 ? 'Balanced' : 'Mapped'}
              </span>
            </div>

            {/* Big Score */}
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-display-quirky text-5xl font-bold text-[#18181B]">
                {faceMap.harmonyScore}
              </span>
              <span className="font-display-quirky text-2xl font-medium text-[#9CA3AF]">
                /100
              </span>
            </div>

            {/* Vertical Tick Progress Bar */}
            <div className="mt-3 flex gap-[3px]">
              {Array.from({ length: totalTicks }, (_, idx) => (
                <div
                  key={idx}
                  className="h-5 flex-1 rounded-[2px]"
                  style={{ backgroundColor: getTickColor(idx) }}
                />
              ))}
            </div>

            {/* Feature Breakdown Cards (No Bottom AI Surgery Button) */}
            <div className="mt-5 flex flex-col gap-3">
              {faceMap.zones.map((zone) => {
                const isOpen = expandedZone === zone.id;
                return (
                  <div
                    key={zone.id}
                    className="rounded-2xl bg-white border border-[#EEF0F4] p-4"
                  >
                    <div className="flex items-start gap-3.5">
                      <ZoneThumb zone={zone.id} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <h2 className="font-display-quirky text-base font-semibold text-[#18181B]">
                            {zone.title}
                          </h2>
                          <span className="text-xs font-medium text-[#6B7280]">
                            {zone.score}/100
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">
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
          </section>
        </div>
      </div>
    </div>
  );
}

export default App;
