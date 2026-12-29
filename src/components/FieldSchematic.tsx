export function FieldSchematic({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Outer pitch boundary */}
      <rect x="10" y="10" width="400" height="200" stroke="currentColor" strokeWidth="1.5" />
      {/* Center line */}
      <line x1="210" y1="10" x2="210" y2="210" stroke="currentColor" strokeWidth="1.2" />
      {/* 25-yard lines */}
      <line
        x1="110"
        y1="10"
        x2="110"
        y2="210"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      <line
        x1="310"
        y1="10"
        x2="310"
        y2="210"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      {/* Left shooting circle (D) */}
      <path d="M 10 58 A 52 52 0 0 1 10 162" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M 10 42 A 68 68 0 0 1 10 178"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="3 4"
      />
      {/* Right shooting circle (D) */}
      <path d="M 410 58 A 52 52 0 0 0 410 162" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M 410 42 A 68 68 0 0 0 410 178"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="3 4"
      />
      {/* Penalty spots */}
      <circle cx="38" cy="110" r="2.2" fill="currentColor" />
      <circle cx="382" cy="110" r="2.2" fill="currentColor" />
      <circle cx="210" cy="110" r="3" stroke="currentColor" strokeWidth="1.2" />
      {/* Tactical arrow vector */}
      <path
        d="M 132 145 Q 210 115 298 102"
        stroke="#E11D2E"
        strokeWidth="1.6"
        strokeDasharray="5 3"
      />
      <circle cx="132" cy="145" r="3.5" fill="#E11D2E" />
      <circle cx="298" cy="102" r="4" stroke="#E11D2E" strokeWidth="1.6" />
    </svg>
  );
}
