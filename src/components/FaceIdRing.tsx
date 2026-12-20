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
  const totalTicks = 36;
  const ticks = Array.from({ length: totalTicks }, (_, idx) => {
    const angleDeg = (idx * 360) / totalTicks - 90;
    const rad = (angleDeg * Math.PI) / 180;
    const rOuter = 176;
    const rInner = 160;

    // Map tick angle to a sector
    let sector: ScanSector = 'center';
    for (const seg of SECTOR_ANGLE_RANGES) {
      if (angleDeg >= seg.startDeg && angleDeg < seg.endDeg) {
        sector = seg.sector;
        break;
      }
    }

    const isDone = capturedSectors[sector] || (capturedSectors.center && idx % 3 === 0);
    const isCurrent = activeSector === sector;

    const x1 = 190 + Math.cos(rad) * rInner;
    const y1 = 190 + Math.sin(rad) * rInner;
    const x2 = 190 + Math.cos(rad) * (isCurrent ? rOuter + 4 : rOuter);
    const y2 = 190 + Math.sin(rad) * (isCurrent ? rOuter + 4 : rOuter);

    const stroke = isDone ? '#1BAD21' : isCurrent ? '#0889E9' : '#321811';
    const opacity = isDone || isCurrent ? 1 : 0.25;

    return (
      <line
        key={idx}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={stroke}
        strokeWidth={isDone ? 4.5 : 3}
        strokeLinecap="square"
        opacity={opacity}
      />
    );
  });

  return (
    <svg
      viewBox="0 0 380 380"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-label="Apple Face ID style head tilt progress ring"
    >
      {ticks}
    </svg>
  );
}
