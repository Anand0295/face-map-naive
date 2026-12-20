interface NaiveZoneIconProps {
  zone: 'forehead' | 'eyes' | 'nose' | 'chin';
}

export function NaiveZoneIcon({ zone }: NaiveZoneIconProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      className="h-11 w-11 shrink-0 border-2 border-[#321811] bg-[#F6F6F3]"
      aria-hidden="true"
    >
      {/* Simple quirky face base */}
      <circle cx="24" cy="25" r="15" fill="#F9F9A3" stroke="#321811" strokeWidth="2.4" />
      {zone === 'forehead' && (
        <path d="M11 20 C14 10, 34 10, 37 20 Z" fill="#0889E9" stroke="#321811" strokeWidth="2.2" />
      )}
      {zone === 'eyes' && (
        <>
          <circle cx="18" cy="23" r="4" fill="#1BAD21" stroke="#321811" strokeWidth="2" />
          <circle cx="30" cy="23" r="4" fill="#1BAD21" stroke="#321811" strokeWidth="2" />
        </>
      )}
      {zone === 'nose' && (
        <path d="M24 19 L20 29 L28 29 Z" fill="#AA413E" stroke="#321811" strokeWidth="2.2" />
      )}
      {zone === 'chin' && (
        <path d="M14 31 Q24 41 34 31 L30 37 Q24 42 18 37 Z" fill="#C98EB7" stroke="#321811" strokeWidth="2.2" />
      )}
      {/* Minimal ink dots for character */}
      {zone !== 'eyes' && (
        <>
          <circle cx="19" cy="24" r="1.8" fill="#321811" />
          <circle cx="29" cy="24" r="1.8" fill="#321811" />
        </>
      )}
      <path d="M19 32 Q24 35 29 32" fill="none" stroke="#321811" strokeWidth="2" />
    </svg>
  );
}

export function NaiveDemoPortrait({ yawDeg, pitchDeg }: { yawDeg: number; pitchDeg: number }) {
  const dx = (yawDeg / 30) * 14;
  const dy = (pitchDeg / 25) * 12;

  return (
    <svg viewBox="0 0 320 320" className="h-full w-full bg-[#F9F9A3]" aria-label="Interactive Naive Design face">
      {/* Poster background shapes */}
      <circle cx="62" cy="64" r="24" fill="#0889E9" stroke="#321811" strokeWidth="2.5" />
      <rect x="236" y="230" width="44" height="44" fill="#C98EB7" stroke="#321811" strokeWidth="2.5" />
      <path d="M40 265 L75 235 L90 278 Z" fill="#1BAD21" stroke="#321811" strokeWidth="2.5" />

      {/* Neck & shoulders */}
      <path
        d="M110 295 C115 255, 205 255, 210 295"
        fill="#0889E9"
        stroke="#321811"
        strokeWidth="3"
      />
      <rect x="142" y="220" width="36" height="45" fill="#F6F6F3" stroke="#321811" strokeWidth="3" />

      {/* Head */}
      <ellipse cx={160 + dx * 0.35} cy={155 + dy * 0.35} rx="68" ry="82" fill="#F6F6F3" stroke="#321811" strokeWidth="3" />

      {/* Quirky Hair */}
      <path
        d={`M ${94 + dx * 0.35} ${140 + dy * 0.35} C ${95 + dx * 0.35} ${62 + dy * 0.35}, ${225 + dx * 0.35} ${62 + dy * 0.35}, ${226 + dx * 0.35} ${140 + dy * 0.35} Q ${160 + dx * 0.35} ${105 + dy * 0.35} ${94 + dx * 0.35} ${140 + dy * 0.35} Z`}
        fill="#321811"
      />

      {/* Landmark Mesh Lines (Naive Ink Style) */}
      <g stroke="#AA413E" strokeWidth="1.5" strokeDasharray="4 3" fill="none">
        <line x1={160 + dx} y1={85 + dy} x2={160 + dx} y2={232 + dy} />
        <line x1={105 + dx * 0.6} y1={148 + dy} x2={215 + dx * 0.6} y2={148 + dy} />
        <polygon points={`${160 + dx},${90 + dy} ${112 + dx * 0.7},${148 + dy} ${132 + dx * 0.8},${210 + dy} ${160 + dx},${230 + dy} ${188 + dx * 0.8},${210 + dy} ${208 + dx * 0.7},${148 + dy}`} />
      </g>

      {/* Eyes */}
      <ellipse cx={134 + dx} cy={148 + dy} rx="10" ry="7" fill="#FFFFFF" stroke="#321811" strokeWidth="2.5" />
      <ellipse cx={186 + dx} cy={148 + dy} rx="10" ry="7" fill="#FFFFFF" stroke="#321811" strokeWidth="2.5" />
      <circle cx={136 + dx * 1.15} cy={148 + dy * 1.15} r="4" fill="#321811" />
      <circle cx={188 + dx * 1.15} cy={148 + dy * 1.15} r="4" fill="#321811" />

      {/* Nose */}
      <path
        d={`M ${160 + dx} ${148 + dy} L ${153 + dx} ${178 + dy} L ${167 + dx} ${178 + dy}`}
        fill="#F9F9A3"
        stroke="#321811"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Mouth */}
      <path
        d={`M ${142 + dx} ${202 + dy} Q ${160 + dx} ${214 + dy} ${178 + dx} ${202 + dy}`}
        fill="none"
        stroke="#AA413E"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Landmark Dots */}
      {[
        [160 + dx, 90 + dy],
        [134 + dx, 148 + dy],
        [186 + dx, 148 + dy],
        [160 + dx, 178 + dy],
        [160 + dx, 230 + dy],
        [112 + dx * 0.7, 148 + dy],
        [208 + dx * 0.7, 148 + dy],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="3.5" fill="#0889E9" stroke="#321811" strokeWidth="1.5" />
      ))}
    </svg>
  );
}
