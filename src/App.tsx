import React, { useEffect, useRef, useState } from 'react';
import { Camera, Download, HelpCircle, Layers, RotateCcw, ScanFace, Upload } from 'lucide-react';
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
import { NaiveDemoPortrait, NaiveZoneIcon } from './components/NaiveZoneIcon';

type InputMode = 'demo' | 'camera' | 'upload';
type NavTab = 'mirror' | 'saved' | 'guide';

const SECTOR_LABELS: Record<ScanSector, string> = {
  center: 'Look Center',
  left: 'Turn Left',
  right: 'Turn Right',
  up: 'Tilt Up',
  down: 'Tilt Down',
};

export function App() {
  const [navTab, setNavTab] = useState<NavTab>('mirror');
  const [inputMode, setInputMode] = useState<InputMode>('demo');
  const [faceMap, setFaceMap] = useState<FullFaceMap>(DEMO_FACE_MAP);
  const [savedScans, setSavedScans] = useState<Array<{ id: string; time: string; map: FullFaceMap }>>([]);
  const [expandedZone, setExpandedZone] = useState<string | null>(null);

  // Apple Face ID style 5-sector tilt state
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
  const [scanStatus, setScanStatus] = useState('Tilt your head or drag sliders to complete all 5 Face ID angles.');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const completedCount = Object.values(capturedSectors).filter(Boolean).length;
  const allSectorsDone = completedCount === 5;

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
    setScanStatus('Loading 478-point 3D FaceLandmarker...');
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
      setScanStatus('Turn & tilt your head slowly in a circle like Apple Face ID.');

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

              // Draw Naive Design crisp ink landmark dots
              ctx.fillStyle = '#0889E9';
              ctx.strokeStyle = '#321811';
              ctx.lineWidth = 1;
              for (let i = 0; i < lm.length; i += 2) {
                const px = (1 - lm[i].x) * canvas.width;
                const py = lm[i].y * canvas.height;
                ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setScanStatus('Camera unavailable or denied. Using interactive Face ID tilt studio.');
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
    setScanStatus('Mapping all 478 facial landmarks...');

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
              ctx.fillStyle = '#0889E9';
              for (const p of lm) {
                ctx.fillRect(p.x * canvas.width - 1.5, p.y * canvas.height - 1.5, 3, 3);
              }
            }
          }
        } else {
          setScanStatus('No face detected in photo. Try a clearer front portrait.');
        }
      } catch {
        setScanStatus('Loaded photo. Landmark model initializing.');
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

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(faceMap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'face_map_478.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveScan = () => {
    setSavedScans((prev) => [
      { id: `scan-${Date.now()}`, time: new Date().toLocaleTimeString(), map: faceMap },
      ...prev,
    ]);
    setNavTab('saved');
  };

  // Segmented flat-color tick bar (inspired by screenshot)
  const tickColors = ['#0889E9', '#1BAD21', '#F9F9A3', '#AA413E', '#C98EB7'];
  const filledTicks = Math.round((faceMap.harmonyScore / 100) * 32);

  return (
    <div className="min-h-screen bg-[#F6F6F3] text-[#321811] p-4 md:p-6">
      <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT SIDEBAR (2 cols) */}
        <aside className="naive-box flex flex-col justify-between p-4 lg:col-span-2">
          <div>
            <div className="flex items-center gap-2.5 pb-5 border-b-2 border-[#321811]">
              <div className="flex h-8 w-8 items-center justify-center border-2 border-[#321811] bg-[#F9F9A3]">
                <ScanFace className="h-5 w-5 text-[#321811]" />
              </div>
              <span className="font-display-quirky text-xl font-bold tracking-tight">
                FaceMap
              </span>
            </div>

            <nav className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setNavTab('mirror')}
                className={`flex items-center gap-2.5 border-2 px-3 py-2.5 text-left text-xs font-bold cursor-pointer ${
                  navTab === 'mirror'
                    ? 'border-[#321811] bg-[#F9F9A3]'
                    : 'border-transparent hover:border-[#321811]'
                }`}
              >
                <ScanFace className="h-4 w-4" />
                Face Mirror
              </button>

              <button
                type="button"
                onClick={() => setNavTab('saved')}
                className={`flex items-center gap-2.5 border-2 px-3 py-2.5 text-left text-xs font-bold cursor-pointer ${
                  navTab === 'saved'
                    ? 'border-[#321811] bg-[#F9F9A3]'
                    : 'border-transparent hover:border-[#321811]'
                }`}
              >
                <Layers className="h-4 w-4" />
                Saved Scans ({savedScans.length})
              </button>

              <button
                type="button"
                onClick={() => setNavTab('guide')}
                className={`flex items-center gap-2.5 border-2 px-3 py-2.5 text-left text-xs font-bold cursor-pointer ${
                  navTab === 'guide'
                    ? 'border-[#321811] bg-[#F9F9A3]'
                    : 'border-transparent hover:border-[#321811]'
                }`}
              >
                <HelpCircle className="h-4 w-4" />
                478-Point Guide
              </button>
            </nav>
          </div>

          <div className="mt-6 border-t-2 border-[#321811] pt-4">
            <div className="font-mono-naive text-[10px] uppercase text-[#321811]/70">
              NAIVE DESIGN // ARCHIVE
            </div>
            <div className="mt-1 text-xs font-bold">100% In-Browser 3D Mesh</div>
          </div>
        </aside>

        {/* MAIN CONTENT AREA (10 cols) */}
        <main className="lg:col-span-10">
          {/* Top Title Header */}
          <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display-quirky text-3xl font-bold tracking-tight">
                AI Face Mirror &amp; 3D Landmarks
              </h1>
              <p className="text-xs font-medium text-[#321811]/75">
                Rotate &amp; tilt your head like Apple Face ID to map all 478 facial coordinates.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startLiveCamera}
                className={`naive-offset-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold cursor-pointer ${
                  inputMode === 'camera' ? 'bg-[#1BAD21] text-white' : 'bg-[#0889E9] text-white'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                Live Face ID Cam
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
                className="naive-offset-btn inline-flex items-center gap-1.5 bg-[#F9F9A3] px-3.5 py-2 text-xs font-bold text-[#321811] cursor-pointer"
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
                className="naive-offset-btn inline-flex items-center gap-1.5 bg-white px-3 py-2 text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Demo
              </button>
            </div>
          </header>

          {navTab === 'mirror' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* CENTER STAGE: YOUR FACE + APPLE FACE ID RING (6 cols) */}
              <section className="naive-box flex flex-col justify-between p-5 lg:col-span-6">
                <div className="flex items-center justify-between">
                  <span className="font-display-quirky text-lg font-bold">Your Face</span>
                  <span
                    className={`border-2 border-[#321811] px-2.5 py-0.5 font-mono-naive text-[11px] font-bold ${
                      allSectorsDone ? 'bg-[#1BAD21] text-white' : 'bg-[#F9F9A3] text-[#321811]'
                    }`}
                  >
                    {completedCount}/5 ANGLES MAPPED
                  </span>
                </div>

                {/* Circular Face ID Stage */}
                <div className="relative mx-auto my-5 h-[330px] w-[330px] sm:h-[360px] sm:w-[360px]">
                  <FaceIdRing capturedSectors={capturedSectors} activeSector={activeSector} />

                  <div className="absolute inset-7 overflow-hidden rounded-full border-[3px] border-[#321811] bg-[#F9F9A3]">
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

                {/* Sector Pills (Apple Face ID Tilt Checklist) */}
                <div className="space-y-3">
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
                          className={`border-2 border-[#321811] py-1.5 font-mono-naive text-[10px] font-bold uppercase cursor-pointer ${
                            done
                              ? 'bg-[#1BAD21] text-white'
                              : activeSector === sec
                              ? 'bg-[#0889E9] text-white'
                              : 'bg-[#F6F6F3] text-[#321811]'
                          }`}
                        >
                          {sec}
                        </button>
                      );
                    })}
                  </div>

                  {inputMode === 'demo' && (
                    <div className="grid grid-cols-2 gap-3 border-2 border-[#321811] bg-[#F6F6F3] p-2.5">
                      <label className="text-[11px] font-bold">
                        Head Yaw ({demoYaw} deg)
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          value={demoYaw}
                          onChange={(e) => handleDemoTilt(Number(e.target.value), demoPitch)}
                          className="mt-1 w-full accent-[#0889E9]"
                        />
                      </label>
                      <label className="text-[11px] font-bold">
                        Head Pitch ({demoPitch} deg)
                        <input
                          type="range"
                          min={-25}
                          max={25}
                          value={demoPitch}
                          onChange={(e) => handleDemoTilt(demoYaw, Number(e.target.value))}
                          className="mt-1 w-full accent-[#0889E9]"
                        />
                      </label>
                    </div>
                  )}

                  <div className="font-mono-naive border-2 border-[#321811] bg-[#F9F9A3] px-3 py-2 text-[11px] font-bold">
                    {scanStatus}
                  </div>
                </div>
              </section>

              {/* RIGHT PANEL: ANALYZE RESULT (6 cols) */}
              <section className="naive-box flex flex-col justify-between p-5 lg:col-span-6">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-display-quirky text-lg font-bold">Analyze Result</span>
                    <span className="border-2 border-[#321811] bg-[#F9F9A3] px-3 py-0.5 text-xs font-bold">
                      {faceMap.faceShape} · {faceMap.landmarkCount} pts
                    </span>
                  </div>

                  {/* Big Score + Badge */}
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-display-quirky text-5xl font-bold leading-none">
                      {faceMap.harmonyScore}
                    </span>
                    <span className="font-display-quirky text-2xl font-bold text-[#321811]/55">
                      /100
                    </span>
                  </div>

                  {/* Flat Primary Segmented Tick Bar */}
                  <div className="mt-3 flex gap-1">
                    {Array.from({ length: 32 }, (_, idx) => {
                      const active = idx < filledTicks;
                      const bg = active ? tickColors[idx % tickColors.length] : '#E6E6DF';
                      return (
                        <div
                          key={idx}
                          className="h-4 flex-1 border border-[#321811]"
                          style={{ backgroundColor: bg }}
                        />
                      );
                    })}
                  </div>

                  {/* 4 Feature Cards (Forehead, Eyes, Nose, Jaw & Chin) */}
                  <div className="mt-4 flex flex-col gap-3">
                    {faceMap.zones.map((zone) => {
                      const isOpen = expandedZone === zone.id;
                      return (
                        <div key={zone.id} className="naive-box p-3">
                          <div className="flex items-start gap-3">
                            <NaiveZoneIcon zone={zone.id} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between">
                                <span className="font-display-quirky text-base font-bold">
                                  {zone.title}
                                </span>
                                <span
                                  className="border-2 border-[#321811] px-2 py-0.5 font-mono-naive text-[11px] font-bold text-white"
                                  style={{ backgroundColor: zone.color }}
                                >
                                  {zone.score}/100
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-snug text-[#321811]/85">
                                {zone.summary}
                              </p>
                              {isOpen && (
                                <p className="mt-2 border-t-2 border-[#321811] pt-2 text-xs text-[#321811]">
                                  {zone.detail}
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() => setExpandedZone(isOpen ? null : zone.id)}
                                className="mt-1.5 text-xs font-bold text-[#0889E9] underline cursor-pointer"
                              >
                                {isOpen ? 'hide details' : 'see more'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleSaveScan}
                    className="naive-offset-btn bg-[#F9F9A3] py-3 text-xs font-bold text-[#321811] cursor-pointer"
                  >
                    Save Scan
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="naive-offset-btn inline-flex items-center justify-center gap-2 bg-[#321811] py-3 text-xs font-bold text-[#F6F6F3] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export 478 Landmarks
                  </button>
                </div>
              </section>
            </div>
          )}

          {navTab === 'saved' && (
            <div className="naive-box p-6">
              <h2 className="font-display-quirky text-2xl font-bold">Saved Face Scans</h2>
              {savedScans.length === 0 ? (
                <p className="mt-2 text-sm text-[#321811]/75">
                  No scans saved yet. Complete a scan in Face Mirror and click Save Scan.
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {savedScans.map((s) => (
                    <div key={s.id} className="naive-box-yellow p-4">
                      <div className="font-mono-naive text-xs font-bold">{s.time}</div>
                      <div className="font-display-quirky mt-1 text-3xl font-bold">
                        {s.map.harmonyScore}/100
                      </div>
                      <div className="mt-1 text-xs font-bold">
                        Shape: {s.map.faceShape} · {s.map.landmarkCount} landmarks
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {navTab === 'guide' && (
            <div className="naive-box p-6 space-y-3">
              <h2 className="font-display-quirky text-2xl font-bold">
                How Full 478-Point Face Mapping Works
              </h2>
              <p className="text-sm leading-relaxed">
                FaceMap uses MediaPipe FaceLandmarker directly inside your browser to extract 478 3D facial coordinates (x, y, z). As you tilt your head Left, Right, Up, and Down like Apple Face ID, each sector of the progress ring locks in green and computes proportion scores for Forehead, Eyes, Nose, and Jaw &amp; Chin.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
