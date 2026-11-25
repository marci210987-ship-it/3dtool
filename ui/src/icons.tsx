import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function IconAuswahl(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 3l14 7-6 2-2 6z" />
    </Svg>
  );
}

export function IconVerschieben(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 2v20M2 12h20" />
      <path d="M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" />
    </Svg>
  );
}

export function IconDrehen(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </Svg>
  );
}

export function IconDuplizieren(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </Svg>
  );
}

export function IconQuader(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </Svg>
  );
}

export function IconZylinder(p: IconProps) {
  return (
    <Svg {...p}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v12c0 1.66 3.13 3 7 3s7-1.34 7-3V6" />
    </Svg>
  );
}

export function IconRohr(p: IconProps) {
  return (
    <Svg {...p}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <ellipse cx="12" cy="6" rx="3" ry="1.2" />
      <path d="M5 6v12c0 1.66 3.13 3 7 3s7-1.34 7-3V6" />
    </Svg>
  );
}

export function IconKugel(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8" />
      <ellipse cx="12" cy="12" rx="8" ry="3" />
    </Svg>
  );
}

export function IconKegel(p: IconProps) {
  return (
    <Svg {...p}>
      <ellipse cx="12" cy="18" rx="7" ry="2.5" />
      <path d="M5 18L10.5 5h3L19 18" />
      <ellipse cx="12" cy="5" rx="1.5" ry="0.6" />
    </Svg>
  );
}

export function IconEllipse(p: IconProps) {
  return (
    <Svg {...p}>
      <ellipse cx="12" cy="12" rx="9" ry="5.5" />
    </Svg>
  );
}

export function IconBohrung(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    </Svg>
  );
}

export function IconLochkreis(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="7" strokeDasharray="2.5 2.5" />
      <circle cx="12" cy="5" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
      <circle cx="12" cy="19" r="1.5" />
      <circle cx="5" cy="12" r="1.5" />
    </Svg>
  );
}

export function IconLangloch(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4" y="8" width="16" height="8" rx="4" />
    </Svg>
  );
}

export function IconVieleck(p: IconProps) {
  return (
    <Svg {...p}>
      <polygon points="12,3 20,9 17,19 7,19 4,9" />
    </Svg>
  );
}

export function IconText(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 6h14M12 6v13M9 19h6" />
    </Svg>
  );
}

export function IconKante(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 20V9a5 5 0 0 1 5-5h11" />
      <path d="M4 14h10v6" strokeDasharray="2.5 2.5" />
    </Svg>
  );
}

export function IconMessen(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 17L17 3l4 4L7 21z" />
      <path d="M7.5 12.5l2 2M10.5 9.5l2 2M13.5 6.5l2 2" />
    </Svg>
  );
}

export function IconUndo(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </Svg>
  );
}

export function IconRedo(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </Svg>
  );
}

export function IconEinpassen(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      <rect x="8.5" y="8.5" width="7" height="7" />
    </Svg>
  );
}

export function IconSpeichern(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </Svg>
  );
}

export function IconOeffnen(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
    </Svg>
  );
}

export function IconExport(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </Svg>
  );
}

export function IconImport(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 15V3M8 11l4 4 4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </Svg>
  );
}

export function IconVollbild(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </Svg>
  );
}
