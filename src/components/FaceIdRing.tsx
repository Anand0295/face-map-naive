import type { ScanSector } from '../utils/faceLandmarker';

interface FaceIdRingProps {
  capturedSectors: Record<ScanSector, boolean>;
  activeSector: ScanSector;
}

const SECTOR_ANGLE_RANGES: Array<{ sector: ScanSector; startDeg: number; endDeg: number }> = [
  { sector: 'up', startDeg: -135, endDeg: -45 },
  { sector: 'right', startDeg: -45, endDeg: 45 },
  { sector: 'down', startDeg: 45, endDeg: 135 },
  { sector: 'left', startDeg: 135, endDeg: 225 },
];

export function FaceIdRing({ capturedSectors, activeSector }: FaceIdRingProps) {
  const totalTicks = 72;
  const ticks = Array.from({ length: totalTicks }, (_, idx) => {
    const angleDeg = (idx * 360) / totalTicks - 90;
    const rad = (angleDeg * Math.PI) / 180;
    const rInner = 160;
    const rOuterBase = 174;

    let sector: ScanSector = 'center';
    for (const seg of SECTOR_ANGLE_RANGES) {
      if (angleDeg >= seg.startDeg && angleDeg < seg.endDeg) {
        sector = seg.sector;
        break;
      }
    }

    const isDone = capturedSectors[sector];
    const isCurrent = activeSector === sector;

    const rOuter = isDone ? rOuterBase + 3 : isCurrent ? rOuterBase + 5 : rOuterBase;
    const x1 = 190 + Math.cos(rad) * rInner;
    const y1 = 190 + Math.sin(rad) * rInner;
    const x2 = 190 + Math.cos(rad) * rOuter;
    const y2 = 190 + Math.sin(rad) * rOuter;

    const stroke = isDone ? '#22C55E' : isCurrent ? '#06B6D4' : '#CBD5E1';
    const opacity = isDone || isCurrent ? 1 : 0.45;
    const filter = isDone || isCurrent ? 'url(#faceid-glow)' : undefined;

    return (
      <line
        key={idx}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={stroke}
        strokeWidth={isDone || isCurrent ? 3 : 2.2}
        strokeLinecap="round"
        opacity={opacity}
        filter={filter}
      />
    );
  });

  return (
    <svg
      viewBox="0 0 380 380"
      className="pointer-events-none absolute inset-0 h-full w-full z-20"
      aria-label="Apple Face ID glowing progress ring"
    >
      <defs>
        <filter id="faceid-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.8" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Subtle Apple Face ID 3D meridian/equator scan arcs */}
      <ellipse
        cx="190"
        cy="190"
        rx="148"
        ry="34"
        fill="none"
        stroke="#22D3EE"
        strokeWidth="1.5"
        strokeOpacity="0.35"
        filter="url(#faceid-glow)"
      />
      <ellipse
        cx="190"
        cy="190"
        rx="34"
        ry="148"
        fill="none"
        stroke="#22D3EE"
        strokeWidth="1.5"
        strokeOpacity="0.35"
        filter="url(#faceid-glow)"
      />

      {ticks}
    </svg>
  );
}
