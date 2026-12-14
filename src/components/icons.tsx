// Genererad av scripts/build-cds-icons.mjs — redigera inte för hand.
// CDS ID26-glyfer (dump från Storybook) med Lucide-kompatibelt API:
// props: size (24), strokeWidth (2), color, className + alla SVG-props.
import { forwardRef, type ReactNode, type SVGProps } from "react";
import { cn } from "@/lib/utils";

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  size?: number | string;
  absoluteStrokeWidth?: boolean;
}

export type IconComponent = typeof Check;

function hasA11yProp(props: Record<string, unknown>): boolean {
  return Object.keys(props).some(
    (k) => (k.startsWith("aria-") || k === "role" || k === "title") && props[k] != null,
  );
}

function createIcon(
  children: ReactNode,
  displayName: string,
  variant: "stroke" | "fill" = "stroke",
) {
  const C = forwardRef<SVGSVGElement, IconProps>(
    (
      {
        size = 24,
        color = "currentColor",
        strokeWidth = 2,
        absoluteStrokeWidth,
        className,
        children: extra,
        width,
        height,
        ...rest
      },
      ref,
    ) => {
      const w = width ?? size;
      const h = height ?? size;
      const sw = absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth;
      return (
        <svg
          ref={ref}
          xmlns="http://www.w3.org/2000/svg"
          width={w}
          height={h}
          viewBox="0 0 24 24"
          fill={variant === "fill" ? color : "none"}
          stroke={variant === "fill" ? "none" : color}
          strokeWidth={variant === "fill" ? undefined : sw}
          strokeLinecap="square"
          strokeLinejoin="round"
          className={cn("shrink-0 [&>path]:shrink-0", className)}
          aria-hidden={hasA11yProp(rest) ? undefined : true}
          focusable="false"
          {...rest}
        >
          {children}
          {extra}
        </svg>
      );
    },
  );
  C.displayName = displayName;
  return C;
}

// AlertTriangle // ID26: TriangleAlertIcon — källa: src\routes\ersattningcheck.tsx
export const AlertTriangle = createIcon(
  <>
    <path
      d="M12 8.99998V13M12 17H12.01M21.73 18L13.73 3.99998C13.5556 3.69218 13.3026 3.43617 12.9969 3.25805C12.6912 3.07993 12.3438 2.98608 11.99 2.98608C11.6362 2.98608 11.2887 3.07993 10.9831 3.25805C10.6774 3.43617 10.4244 3.69218 10.25 3.99998L2.24999 18C2.07367 18.3053 1.98122 18.6519 1.982 19.0045C1.98278 19.3571 2.07677 19.7032 2.25444 20.0078C2.43211 20.3124 2.68714 20.5646 2.99369 20.7388C3.30023 20.9131 3.6474 21.0032 3.99999 21H20C20.3509 20.9996 20.6955 20.9069 20.9993 20.7313C21.303 20.5556 21.5552 20.3031 21.7305 19.9991C21.9058 19.6951 21.998 19.3504 21.9979 18.9995C21.9978 18.6486 21.9054 18.3039 21.73 18Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "AlertTriangle",
);

// ArchiveX — källa: src\routes\qr-kundonskemal.tsx
export const ArchiveX = createIcon(
  <>
    <path
      d="M4 8V19C4 19.5304 4.21071 20.0391 4.58579 20.4142C4.96086 20.7893 5.46957 21 6 21H18C18.5304 21 19.0391 20.7893 19.4142 20.4142C19.7893 20.0391 20 19.5304 20 19V8M9.5 17L14.5 12M9.5 12L14.5 17M3 3H21C21.5523 3 22 3.44772 22 4V7C22 7.55228 21.5523 8 21 8H3C2.44772 8 2 7.55228 2 7V4C2 3.44772 2.44772 3 3 3Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ArchiveX",
);

// ArrowDownUp — källa: src\routes\uppgifter.tsx
export const ArrowDownUp = createIcon(
  <>
    <path d="M11 16L7 20L3 16M7 20V4M13 8L17 4L21 8M17 4V20" strokeLinecap="square" />
  </>,
  "ArrowDownUp",
);

// ArrowLeftRight — källa: src\routes\schema.tsx
export const ArrowLeftRight = createIcon(
  <>
    <path d="M8 11L4 7L8 3M4 7H20M16 13L20 17L16 21M20 17H4" strokeLinecap="square" />
  </>,
  "ArrowLeftRight",
);

// ArrowRight — källa: src\routes\quick-login.tsx
export const ArrowRight = createIcon(
  <>
    <path d="M12.7252 20L20.7751 12L12.7252 4M20.2251 12L3.2251 12" />
  </>,
  "ArrowRight",
);

// ArrowUpDown — källa: src\routes\personal.tsx
export const ArrowUpDown = createIcon(
  <>
    <path d="M13 16L17 20L21 16M17 20V4M11 8L7 4L3 8M7 4V20" strokeLinecap="square" />
  </>,
  "ArrowUpDown",
);

// Ban — källa: src\routes\qr-kundonskemal.tsx
export const Ban = createIcon(
  <>
    <path
      d="M4.929 4.929L19.07 19.071M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Ban",
);

// BarChart3 // ID26: ChartBarIcon — källa: src\routes\ersattningcheck.tsx
export const BarChart3 = createIcon(
  <>
    <path
      d="M3 3V19C3 19.5304 3.21071 20.0391 3.58579 20.4142C3.96086 20.7893 4.46957 21 5 21H21M7 16H15M7 11H19M7 6H10"
      strokeLinejoin="round"
    />
  </>,
  "BarChart3",
);

// Box — källa: src\routes\uppgifter.tsx
export const Box = createIcon(
  <>
    <path
      d="M3.3 7.00002L12 12M12 12L20.7 7.00002M12 12V22M21 8.00002C20.9996 7.6493 20.9071 7.30483 20.7315 7.00119C20.556 6.69754 20.3037 6.44539 20 6.27002L13 2.27002C12.696 2.09449 12.3511 2.00208 12 2.00208C11.6489 2.00208 11.304 2.09449 11 2.27002L4 6.27002C3.69626 6.44539 3.44398 6.69754 3.26846 7.00119C3.09294 7.30483 3.00036 7.6493 3 8.00002V16C3.00036 16.3508 3.09294 16.6952 3.26846 16.9989C3.44398 17.3025 3.69626 17.5547 4 17.73L11 21.73C11.304 21.9056 11.6489 21.998 12 21.998C12.3511 21.998 12.696 21.9056 13 21.73L20 17.73C20.3037 17.5547 20.556 17.3025 20.7315 16.9989C20.9071 16.6952 20.9996 16.3508 21 16V8.00002Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Box",
);

// Bug — källa: src\routes\installningar.tsx
export const Bug = createIcon(
  <>
    <path
      d="M12 20V11M12 20C13.5913 20 15.1174 19.3679 16.2426 18.2426C17.3679 17.1174 18 15.5913 18 14V11C18 9.93913 17.5786 8.92172 16.8284 8.17157C16.0783 7.42143 15.0609 7 14 7H10C8.93913 7 7.92172 7.42143 7.17157 8.17157C6.42143 8.92172 6 9.93913 6 11V14C6 15.5913 6.63214 17.1174 7.75736 18.2426C8.88258 19.3679 10.4087 20 12 20ZM14.12 3.88L16 2M21 21C21.0012 19.9712 20.6059 18.9816 19.8964 18.2367C19.1868 17.4918 18.2176 17.0489 17.19 17M21 5C20.9989 5.98215 20.6364 6.92956 19.9818 7.66169C19.3271 8.39383 18.4259 8.85951 17.45 8.97M22 13H18M3 21C2.99884 19.9712 3.39409 18.9816 4.10362 18.2367C4.81315 17.4918 5.78241 17.0489 6.81 17M3 5C3.00113 5.98215 3.36357 6.92956 4.01825 7.66169C4.67293 8.39383 5.57408 8.85951 6.55 8.97M6 13H2M8 2L9.88 3.88M9 7.13V6C9 5.20435 9.31607 4.44129 9.87868 3.87868C10.4413 3.31607 11.2044 3 12 3C12.7956 3 13.5587 3.31607 14.1213 3.87868C14.6839 4.44129 15 5.20435 15 6V7.13"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Bug",
);

// Building2 — källa: src\routes\personal.tsx
export const Building2 = createIcon(
  <>
    <path
      d="M10 12H14M10 8H14M14 21V18C14 17.4696 13.7893 16.9609 13.4142 16.5858C13.0391 16.2107 12.5304 16 12 16C11.4696 16 10.9609 16.2107 10.5858 16.5858C10.2107 16.9609 10 17.4696 10 18V21M6 10H4C3.46957 10 2.96086 10.2107 2.58579 10.5858C2.21071 10.9609 2 11.4696 2 12V19C2 19.5304 2.21071 20.0391 2.58579 20.4142C2.96086 20.7893 3.46957 21 4 21H20C20.5304 21 21.0391 20.7893 21.4142 20.4142C21.7893 20.0391 22 19.5304 22 19V9C22 8.46957 21.7893 7.96086 21.4142 7.58579C21.0391 7.21071 20.5304 7 20 7H18M6 21V5C6 4.46957 6.21071 3.96086 6.58579 3.58579C6.96086 3.21071 7.46957 3 8 3H16C16.5304 3 17.0391 3.21071 17.4142 3.58579C17.7893 3.96086 18 4.46957 18 5V21"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Building2",
);

// Calendar — källa: src\routes\schema.tsx
export const Calendar = createIcon(
  <>
    <path
      d="M8 2V6M16 2V6M3 10H21M5 4H19C20.1046 4 21 4.89543 21 6V20C21 21.1046 20.1046 22 19 22H5C3.89543 22 3 21.1046 3 20V6C3 4.89543 3.89543 4 5 4Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Calendar",
);

// CalendarClock — källa: src\routes\schema.tsx
export const CalendarClock = createIcon(
  <>
    <path
      d="M16 14V16.2L17.6 17.2M16 2V6M21 7.5V6C21 5.46957 20.7893 4.96086 20.4142 4.58579C20.0391 4.21071 19.5304 4 19 4H5C4.46957 4 3.96086 4.21071 3.58579 4.58579C3.21071 4.96086 3 5.46957 3 6V20C3 20.5304 3.21071 21.0391 3.58579 21.4142C3.96086 21.7893 4.46957 22 5 22H8.5M3 10H8M8 2V6M22 16C22 19.3137 19.3137 22 16 22C12.6863 22 10 19.3137 10 16C10 12.6863 12.6863 10 16 10C19.3137 10 22 12.6863 22 16Z"
      strokeLinejoin="round"
    />
  </>,
  "CalendarClock",
);

// CalendarDays — källa: src\routes\uppgifter.tsx
export const CalendarDays = createIcon(
  <>
    <path
      d="M8 2V6M16 2V6M3 10H21M8 14H8.01M12 14H12.01M16 14H16.01M8 18H8.01M12 18H12.01M16 18H16.01M5 4H19C20.1046 4 21 4.89543 21 6V20C21 21.1046 20.1046 22 19 22H5C3.89543 22 3 21.1046 3 20V6C3 4.89543 3.89543 4 5 4Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "CalendarDays",
);

// Camera — källa: src\routes\uppgifter.tsx
export const Camera = createIcon(
  <>
    <path
      d="M13.997 4C14.3578 3.99999 14.7119 4.09759 15.0217 4.28244C15.3316 4.46729 15.5856 4.73251 15.757 5.05L16.243 5.95C16.4144 6.26749 16.6684 6.53271 16.9783 6.71756C17.2881 6.90241 17.6422 7.00001 18.003 7H20C20.5304 7 21.0391 7.21071 21.4142 7.58579C21.7893 7.96086 22 8.46957 22 9V18C22 18.5304 21.7893 19.0391 21.4142 19.4142C21.0391 19.7893 20.5304 20 20 20H4C3.46957 20 2.96086 19.7893 2.58579 19.4142C2.21071 19.0391 2 18.5304 2 18V9C2 8.46957 2.21071 7.96086 2.58579 7.58579C2.96086 7.21071 3.46957 7 4 7H5.997C6.35742 7.00002 6.71115 6.90264 7.02078 6.71817C7.33041 6.53369 7.58444 6.26897 7.756 5.952L8.245 5.048C8.41656 4.73103 8.67059 4.46631 8.98022 4.28183C9.28985 4.09736 9.64358 3.99998 10.004 4H13.997Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M12 16C13.6569 16 15 14.6569 15 13C15 11.3431 13.6569 10 12 10C10.3431 10 9 11.3431 9 13C9 14.6569 10.3431 16 12 16Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Camera",
);

// ChartBar — källa: src\routes\kundrunda.tsx
export const ChartBar = createIcon(
  <>
    <path
      d="M3 3V19C3 19.5304 3.21071 20.0391 3.58579 20.4142C3.96086 20.7893 4.46957 21 5 21H21M7 16H15M7 11H19M7 6H10"
      strokeLinejoin="round"
    />
  </>,
  "ChartBar",
);

// Check — källa: src\routes\ersattningcheck.tsx
export const Check = createIcon(
  <>
    <path d="M20 6L9 17L4 12" strokeLinecap="square" strokeLinejoin="round" />
  </>,
  "Check",
);

// CheckCircle2 // ID26: CircleCheckIcon — källa: src\routes\ersattningcheck.tsx
export const CheckCircle2 = createIcon(
  <>
    <path d="M18 8L10 16L6 12M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z" />
  </>,
  "CheckCircle2",
);

// ChevronDown — källa: src\routes\uppgifter.tsx
export const ChevronDown = createIcon(
  <>
    <path d="M4.00012 7.97498L12.0001 16.025L20.0001 7.97498" />
  </>,
  "ChevronDown",
);

// ChevronLeft — källa: src\routes\schema.tsx
export const ChevronLeft = createIcon(
  <>
    <path d="M16.025 4L7.97498 12L16.025 20" />
  </>,
  "ChevronLeft",
);

// ChevronRight — källa: src\routes\uppgifter.tsx
export const ChevronRight = createIcon(
  <>
    <path d="M7.9751 20L16.0251 12L7.9751 4" />
  </>,
  "ChevronRight",
);

// ChevronUp — källa: src\routes\uppgifter.tsx
export const ChevronUp = createIcon(
  <>
    <path d="M20.0001 16.025L12.0001 7.97501L4.00012 16.025" />
  </>,
  "ChevronUp",
);

// Circle — källa: src\routes\uppgifter.tsx
export const Circle = createIcon(
  <>
    <path
      d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Circle",
);

// CircleAlert — källa: src\routes\schema.tsx
export const CircleAlert = createIcon(
  <>
    <path
      d="M12 8V12M12 16H12.01M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "CircleAlert",
);

// CircleCheck — källa: src\routes\uppgifter.tsx
export const CircleCheck = createIcon(
  <>
    <path d="M18 8L10 16L6 12M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z" />
  </>,
  "CircleCheck",
);

// ClipboardList — källa: src\components\first-time-setup.tsx
export const ClipboardList = createIcon(
  <>
    <path
      d="M16 4H18C18.5304 4 19.0391 4.21071 19.4142 4.58579C19.7893 4.96086 20 5.46957 20 6V20C20 20.5304 19.7893 21.0391 19.4142 21.4142C19.0391 21.7893 18.5304 22 18 22H6C5.46957 22 4.96086 21.7893 4.58579 21.4142C4.21071 21.0391 4 20.5304 4 20V6C4 5.46957 4.21071 4.96086 4.58579 4.58579C4.96086 4.21071 5.46957 4 6 4H8M12 11H16M12 16H16M8 11H8.01M8 16H8.01M9 2H15C15.5523 2 16 2.44772 16 3V5C16 5.55228 15.5523 6 15 6H9C8.44772 6 8 5.55228 8 5V3C8 2.44772 8.44772 2 9 2Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ClipboardList",
);

// Clock — källa: src\routes\uppgifter.tsx
export const Clock = createIcon(
  <>
    <path
      d="M12 6V12L16 14M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Clock",
);

// Coins — källa: src\routes\ersattningcheck.tsx
export const Coins = createIcon(
  <>
    <path
      d="M13.744 17.736C13.4438 18.7286 12.8914 19.6265 12.1408 20.342C11.3902 21.0575 10.467 21.5663 9.46117 21.8187C8.45535 22.0711 7.40129 22.0585 6.40179 21.7821C5.40229 21.5057 4.49149 20.975 3.75821 20.2417C3.02494 19.5085 2.49424 18.5977 2.21786 17.5982C1.94149 16.5987 1.92889 15.5446 2.18128 14.5388C2.43367 13.533 2.94244 12.6097 3.65797 11.8591C4.3735 11.1085 5.27135 10.5562 6.26395 10.256M15 6H16V10M6.13395 14.768L6.99995 14.268L8.99995 17.732M22 8C22 11.3137 19.3137 14 16 14C12.6862 14 9.99995 11.3137 9.99995 8C9.99995 4.68629 12.6862 2 16 2C19.3137 2 22 4.68629 22 8Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Coins",
);

// Copy — källa: src\routes\mallar.tsx
export const Copy = createIcon(
  <>
    <path
      d="M4 16C2.9 16 2 15.1 2 14V4C2 2.9 2.9 2 4 2H14C15.1 2 16 2.9 16 4M10 8H20C21.1046 8 22 8.89543 22 10V20C22 21.1046 21.1046 22 20 22H10C8.89543 22 8 21.1046 8 20V10C8 8.89543 8.89543 8 10 8Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Copy",
);

// CreditCard — källa: src\routes\kundrunda.tsx
export const CreditCard = createIcon(
  <>
    <path
      d="M1.96997 9H22.03M4.96997 15H12.97M3.96997 5H19.97C21.0745 5 21.97 5.89543 21.97 7V17C21.97 18.1046 21.0745 19 19.97 19H3.96997C2.8654 19 1.96997 18.1046 1.96997 17V7C1.96997 5.89543 2.8654 5 3.96997 5Z"
      strokeMiterlimit="10"
    />
  </>,
  "CreditCard",
);

// Delete — källa: src\routes\installningar.tsx
export const Delete = createIcon(
  <>
    <path
      d="M11.9999 9L17.9999 15M17.9999 9L11.9999 15M9.99994 5C9.50302 5.00003 9.02391 5.18504 8.65594 5.519L2.32794 11.259C2.22466 11.3527 2.14213 11.467 2.08565 11.5946C2.02918 11.7221 2 11.86 2 11.9995C2 12.139 2.02918 12.2769 2.08565 12.4044C2.14213 12.532 2.22466 12.6463 2.32794 12.74L8.65594 18.481C9.02391 18.815 9.50302 19 9.99994 19H19.9999C20.5304 19 21.0391 18.7893 21.4142 18.4142C21.7892 18.0391 21.9999 17.5304 21.9999 17V7C21.9999 6.46957 21.7892 5.96086 21.4142 5.58579C21.0391 5.21071 20.5304 5 19.9999 5H9.99994Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Delete",
);

// Download — källa: src\routes\uppgifter.tsx
export const Download = createIcon(
  <>
    <path
      d="M12 15V3M17 10L12 15L7 10M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Download",
);

// ExternalLink — källa: src\routes\uppgifter.tsx
export const ExternalLink = createIcon(
  <>
    <path d="M19.215 15.115V19.115C19.215 20.215 18.315 21.115 17.215 21.115H5.21497C4.11497 21.115 3.21497 20.215 3.21497 19.115V9.11499C3.21497 8.01499 4.11497 7.11499 5.21497 7.11499H8.21497M20.715 7.11499H15.215C13.005 7.11499 11.215 8.90499 11.215 11.115V13.115M16.535 11.335L20.785 7.11501L16.535 2.88501" />
  </>,
  "ExternalLink",
);

// Eye — källa: src\routes\mallar.tsx
export const Eye = createIcon(
  <>
    <path
      d="M2.06202 11.6521C1.97868 11.8766 1.97868 12.1236 2.06202 12.3481C2.87372 14.3163 4.25153 15.9991 6.02079 17.1832C7.79004 18.3674 9.87106 18.9995 12 18.9995C14.129 18.9995 16.21 18.3674 17.9792 17.1832C19.7485 15.9991 21.1263 14.3163 21.938 12.3481C22.0214 12.1236 22.0214 11.8766 21.938 11.6521C21.1263 9.68397 19.7485 8.00116 17.9792 6.81701C16.21 5.63287 14.129 5.00073 12 5.00073C9.87106 5.00073 7.79004 5.63287 6.02079 6.81701C4.25153 8.00116 2.87372 9.68397 2.06202 11.6521Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M12 15.0001C13.6569 15.0001 15 13.657 15 12.0001C15 10.3433 13.6569 9.00012 12 9.00012C10.3432 9.00012 9.00002 10.3433 9.00002 12.0001C9.00002 13.657 10.3432 15.0001 12 15.0001Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Eye",
);

// EyeOff — källa: src\routes\mallar.tsx
export const EyeOff = createIcon(
  <>
    <path
      d="M10.733 5.076C13.0624 4.7984 15.4186 5.29082 17.4419 6.47805C19.4651 7.66528 21.0442 9.48208 21.938 11.651C22.0214 11.8755 22.0214 12.1225 21.938 12.347C21.5705 13.238 21.0848 14.0755 20.494 14.837M14.084 14.158C13.5182 14.7045 12.7604 15.0069 11.9738 15C11.1872 14.9932 10.4348 14.6777 9.87856 14.1215C9.32234 13.5652 9.00683 12.8128 9 12.0262C8.99316 11.2396 9.29554 10.4818 9.84202 9.916M17.479 17.499C16.1525 18.2848 14.6725 18.776 13.1394 18.9394C11.6063 19.1028 10.056 18.9345 8.59365 18.4459C7.13133 17.9573 5.79121 17.1599 4.66423 16.1077C3.53725 15.0556 2.64977 13.7734 2.06202 12.348C1.97868 12.1235 1.97868 11.8765 2.06202 11.652C2.94865 9.50186 4.50869 7.69725 6.50802 6.509M2.00002 2L22 22"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "EyeOff",
);

// FileCode — källa: src\routes\schema.tsx
export const FileCode = createIcon(
  <>
    <path
      d="M14 2H6C5.46957 2 4.96086 2.21072 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8M14 2C14.3166 1.99949 14.6301 2.06161 14.9225 2.18277C15.215 2.30394 15.4806 2.48176 15.704 2.706L19.292 6.294C19.5168 6.51751 19.6952 6.78335 19.8167 7.07616C19.9382 7.36898 20.0005 7.68297 20 8M14 2V7C14 7.26522 14.1054 7.51957 14.2929 7.70711C14.4804 7.89465 14.7348 8 15 8L20 8M10 12.5L8 15L10 17.5M14 12.5L16 15L14 17.5"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "FileCode",
);

// FilePlus — källa: src\routes\schema.tsx
export const FilePlus = createIcon(
  <>
    <path
      d="M14 2H6C5.46957 2 4.96086 2.21072 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8M14 2C14.3166 1.99949 14.6301 2.06161 14.9225 2.18277C15.215 2.30394 15.4806 2.48176 15.704 2.706L19.292 6.294C19.5168 6.51751 19.6952 6.78335 19.8167 7.07616C19.9382 7.36898 20.0005 7.68297 20 8M14 2V7C14 7.26522 14.1054 7.51957 14.2929 7.70711C14.4804 7.89465 14.7348 8 15 8L20 8M9 15H15M12 18V12"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "FilePlus",
);

// FileSpreadsheet — källa: src\routes\ersattningcheck.tsx
export const FileSpreadsheet = createIcon(
  <>
    <path
      d="M14 2H6C5.46957 2 4.96086 2.21072 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8M14 2C14.3166 1.99949 14.6301 2.06161 14.9225 2.18277C15.215 2.30394 15.4806 2.48176 15.704 2.706L19.292 6.294C19.5168 6.51751 19.6952 6.78335 19.8167 7.07616C19.9382 7.36898 20.0005 7.68297 20 8M14 2V7C14 7.26522 14.1054 7.51957 14.2929 7.70711C14.4804 7.89465 14.7348 8 15 8L20 8M8 13H10M14 13H16M8 17H10M14 17H16"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "FileSpreadsheet",
);

// FileText — källa: src\routes\uppgifter.tsx
export const FileText = createIcon(
  <>
    <path
      d="M14 2H6C5.46957 2 4.96086 2.21072 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8M14 2C14.3166 1.99949 14.6301 2.06161 14.9225 2.18277C15.215 2.30394 15.4806 2.48176 15.704 2.706L19.292 6.294C19.5168 6.51751 19.6952 6.78335 19.8167 7.07616C19.9382 7.36898 20.0005 7.68297 20 8M14 2V7C14 7.26522 14.1054 7.51957 14.2929 7.70711C14.4804 7.89465 14.7348 8 15 8L20 8M10 9H8M16 13H8M16 17H8"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "FileText",
);

// Filter // ID26: FunnelIcon — källa: src\routes\ersattningcheck.tsx
export const Filter = createIcon(
  <>
    <path
      d="M10 20C9.99992 20.1858 10.0516 20.368 10.1493 20.5261C10.247 20.6842 10.3868 20.8119 10.553 20.895L12.553 21.895C12.7055 21.9712 12.8749 22.0072 13.0452 21.9994C13.2156 21.9917 13.3811 21.9406 13.526 21.8509C13.671 21.7613 13.7907 21.636 13.8736 21.4871C13.9566 21.3381 14.0001 21.1705 14 21V14C14.0002 13.5044 14.1845 13.0265 14.517 12.659L21.74 4.67C21.8695 4.52656 21.9546 4.34868 21.9851 4.15788C22.0156 3.96708 21.9902 3.77153 21.9119 3.59487C21.8336 3.41822 21.7058 3.26802 21.544 3.16245C21.3822 3.05688 21.1932 3.00046 21 3H3.00001C2.80661 3.00007 2.61739 3.05622 2.45526 3.16164C2.29312 3.26706 2.16503 3.41723 2.08651 3.59396C2.00799 3.7707 1.98239 3.96641 2.01283 4.15739C2.04327 4.34837 2.12843 4.52643 2.25801 4.67L9.48301 12.659C9.81554 13.0265 9.99978 13.5044 10 14V20Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Filter",
);

// GitBranch — källa: src\routes\mallar.tsx
export const GitBranch = createIcon(
  <>
    <path
      d="M15 6C12.6131 6 10.3239 6.94821 8.63604 8.63604C6.94821 10.3239 6 12.6131 6 15M15 6C15 7.65685 16.3431 9 18 9C19.6569 9 21 7.65685 21 6C21 4.34315 19.6569 3 18 3C16.3431 3 15 4.34315 15 6ZM6 15V3M6 15C4.34315 15 3 16.3431 3 18C3 19.6569 4.34315 21 6 21C7.65685 21 9 19.6569 9 18C9 16.3431 7.65685 15 6 15Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "GitBranch",
);

// GitMerge — källa: src\routes\kundrunda.tsx
export const GitMerge = createIcon(
  <>
    <path
      d="M15 18C15 19.6569 16.3431 21 18 21C19.6569 21 21 19.6569 21 18C21 16.3431 19.6569 15 18 15C16.3431 15 15 16.3431 15 18ZM15 18C12.6131 18 10.3239 17.0518 8.63604 15.364C6.94821 13.6761 6 11.3869 6 9M6 9C7.65685 9 9 7.65685 9 6C9 4.34315 7.65685 3 6 3C4.34315 3 3 4.34315 3 6C3 7.65685 4.34315 9 6 9ZM6 9V21"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "GitMerge",
);

// GripVertical — källa: src\routes\uppgifter.tsx
export const GripVertical = createIcon(
  <>
    <path
      d="M9 13C9.55228 13 10 12.5523 10 12C10 11.4477 9.55228 11 9 11C8.44772 11 8 11.4477 8 12C8 12.5523 8.44772 13 9 13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M9 6C9.55228 6 10 5.55228 10 5C10 4.44772 9.55228 4 9 4C8.44772 4 8 4.44772 8 5C8 5.55228 8.44772 6 9 6Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M9 20C9.55228 20 10 19.5523 10 19C10 18.4477 9.55228 18 9 18C8.44772 18 8 18.4477 8 19C8 19.5523 8.44772 20 9 20Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M15 13C15.5523 13 16 12.5523 16 12C16 11.4477 15.5523 11 15 11C14.4477 11 14 11.4477 14 12C14 12.5523 14.4477 13 15 13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M15 6C15.5523 6 16 5.55228 16 5C16 4.44772 15.5523 4 15 4C14.4477 4 14 4.44772 14 5C14 5.55228 14.4477 6 15 6Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M15 20C15.5523 20 16 19.5523 16 19C16 18.4477 15.5523 18 15 18C14.4477 18 14 18.4477 14 19C14 19.5523 14.4477 20 15 20Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "GripVertical",
);

// HardDrive — källa: src\routes\installningar.tsx
export const HardDrive = createIcon(
  <>
    <path
      d="M10.01 16H12M21.946 12.013H2.054M6.01 16H8M2.212 11.577C2.07261 11.8551 2.00002 12.1619 2 12.473V18C2 18.5304 2.21071 19.0391 2.58579 19.4142C2.96086 19.7893 3.46957 20 4 20H20C20.5304 20 21.0391 19.7893 21.4142 19.4142C21.7893 19.0391 22 18.5304 22 18V12.473C22 12.1619 21.9274 11.8551 21.788 11.577L18.55 5.11C18.3844 4.77679 18.1292 4.49637 17.813 4.30028C17.4967 4.10419 17.1321 4.0002 16.76 4H7.24C6.86792 4.0002 6.50326 4.10419 6.18704 4.30028C5.87083 4.49637 5.61558 4.77679 5.45 5.11L2.212 11.577Z"
      strokeLinejoin="round"
    />
  </>,
  "HardDrive",
);

// Hash — källa: src\routes\uppgifter.tsx
export const Hash = createIcon(
  <>
    <path d="M4 9H20M4 15H20M10 3L8 21M16 3L14 21" strokeLinecap="square" strokeLinejoin="round" />
  </>,
  "Hash",
);

// History — källa: src\routes\mallar.tsx
export const History = createIcon(
  <>
    <path
      d="M3 12C3 13.78 3.52784 15.5201 4.51677 17.0001C5.50571 18.4802 6.91131 19.6337 8.55585 20.3149C10.2004 20.9961 12.01 21.1743 13.7558 20.8271C15.5016 20.4798 17.1053 19.6226 18.364 18.364C19.6226 17.1053 20.4798 15.5016 20.8271 13.7558C21.1743 12.01 20.9961 10.2004 20.3149 8.55585C19.6337 6.91131 18.4802 5.50571 17.0001 4.51677C15.5201 3.52784 13.78 3 12 3C9.48395 3.00947 7.06897 3.99122 5.26 5.74L3 8M8 8H3V3M12 7V12L16 14"
      strokeLinejoin="round"
    />
  </>,
  "History",
);

// Hop — källa: src\components\app-shell.tsx
export const Hop = createIcon(
  <>
    <path
      d="M10.82 16.12C12.51 16.72 14.73 16.91 16 16.97C16.55 17 17 16.55 16.97 16C16.91 14.73 16.71 12.5 16.12 10.82M15.62 16.95C15.82 17.8 16.24 19.71 16.12 21.23C16.1119 21.3371 16.0814 21.4412 16.0306 21.5358C15.9798 21.6304 15.9097 21.7133 15.825 21.7792C15.7402 21.8452 15.6426 21.8926 15.5384 21.9186C15.4343 21.9446 15.3258 21.9484 15.22 21.93C13.8069 21.6551 12.4355 21.1979 11.14 20.57M16.13 21.05C17.78 21.68 19.81 21.89 21 21.96C21.1284 21.9689 21.2572 21.9501 21.3777 21.905C21.4982 21.8599 21.6076 21.7895 21.6986 21.6985C21.7895 21.6076 21.86 21.4981 21.9051 21.3776C21.9502 21.2571 21.9689 21.1284 21.96 21C21.89 19.3425 21.587 17.7031 21.06 16.13M16.94 15.62C17.8 15.82 19.71 16.24 21.23 16.12C21.3371 16.1118 21.4413 16.0814 21.5358 16.0306C21.6304 15.9797 21.7133 15.9097 21.7793 15.825C21.8452 15.7402 21.8927 15.6426 21.9186 15.5384C21.9446 15.4342 21.9485 15.3258 21.93 15.22C21.6551 13.8069 21.1979 12.4354 20.57 11.14M17.99 5.52C19.2342 6.8743 20.2934 8.38746 21.14 10.02C21.1938 10.1382 21.218 10.2676 21.2106 10.3972C21.2032 10.5268 21.1643 10.6527 21.0974 10.7639C21.0304 10.8752 20.9374 10.9684 20.8264 11.0357C20.7154 11.103 20.5896 11.1422 20.46 11.15C18.13 11.35 15.16 10.83 12.19 9.58M4.93003 4.93L3.00003 3C2.93351 2.93482 2.88066 2.85703 2.84458 2.77117C2.80851 2.68532 2.78992 2.59313 2.78992 2.5C2.78992 2.40687 2.80851 2.31468 2.84458 2.22883C2.88066 2.14297 2.93351 2.06518 3.00003 2M9.58003 12.18C10.82 15.16 11.35 18.13 11.15 20.46C11.1422 20.5896 11.103 20.7153 11.0357 20.8264C10.9685 20.9374 10.8752 21.0304 10.764 21.0973C10.6527 21.1643 10.5269 21.2031 10.3973 21.2106C10.2677 21.218 10.1382 21.1938 10.02 21.14C8.38749 20.2933 6.87432 19.2341 5.52003 17.99M11.5 6.5C13.14 6.5 16.5 6.12 18.21 5.43C18.73 5.23 18.76 4.61 18.33 4.26C16.4104 2.69378 13.9777 1.89593 11.5033 2.02104C9.02894 2.14616 6.68911 3.18534 4.93724 4.93722C3.18537 6.68909 2.14619 9.02891 2.02107 11.5033C1.89595 13.9776 2.69381 16.4103 4.26003 18.33C4.61003 18.76 5.22003 18.73 5.43003 18.21C6.12003 16.5 6.50003 13.14 6.50003 11.5C7.84003 11.95 9.60003 12.4 11.38 12.12C11.5645 12.0902 11.7347 12.0023 11.866 11.8693C11.9972 11.7363 12.0827 11.5649 12.11 11.38C12.41 9.24 11.96 7.88 11.5 6.5Z"
      strokeLinejoin="round"
    />
  </>,
  "Hop",
);

// Image — källa: src\routes\uppgifter.tsx
export const Image = createIcon(
  <>
    <path
      d="M21 15L17.914 11.914C17.5389 11.5391 17.0303 11.3284 16.5 11.3284C15.9697 11.3284 15.4611 11.5391 15.086 11.914L6 21M5 3H19C20.1046 3 21 3.89543 21 5V19C21 20.1046 20.1046 21 19 21H5C3.89543 21 3 20.1046 3 19V5C3 3.89543 3.89543 3 5 3ZM11 9C11 10.1046 10.1046 11 9 11C7.89543 11 7 10.1046 7 9C7 7.89543 7.89543 7 9 7C10.1046 7 11 7.89543 11 9Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Image",
);

// ImagePlus — källa: src\routes\uppgifter.tsx
export const ImagePlus = createIcon(
  <>
    <path
      d="M16 5H22M19 2V8M21 11.5V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H12.5M21 15L17.914 11.914C17.5389 11.5391 17.0303 11.3284 16.5 11.3284C15.9697 11.3284 15.4611 11.5391 15.086 11.914L6 21M11 9C11 10.1046 10.1046 11 9 11C7.89543 11 7 10.1046 7 9C7 7.89543 7.89543 7 9 7C10.1046 7 11 7.89543 11 9Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ImagePlus",
);

// Info // ID26: CircleInfoIcon — källa: src\routes\kundrunda.tsx
export const Info = createIcon(
  <>
    <path
      d="M12 16V12M12 8H12.01M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Info",
);

// KeyRound — källa: src\routes\login.tsx
export const KeyRound = createIcon(
  <>
    <path d="M16.5 7.99992C16.7761 7.99992 17 7.77606 17 7.49992C17 7.22377 16.7761 6.99992 16.5 6.99992C16.2239 6.99992 16 7.22377 16 7.49992C16 7.77606 16.2239 7.99992 16.5 7.99992Z" />
    <path
      d="M2.586 17.4139C2.2109 17.7889 2.00011 18.2975 2 18.8279V20.9999C2 21.2651 2.10536 21.5195 2.29289 21.707C2.48043 21.8946 2.73478 21.9999 3 21.9999H6C6.26522 21.9999 6.51957 21.8946 6.70711 21.707C6.89464 21.5195 7 21.2651 7 20.9999V19.9999C7 19.7347 7.10536 19.4803 7.29289 19.2928C7.48043 19.1053 7.73478 18.9999 8 18.9999H9C9.26522 18.9999 9.51957 18.8946 9.70711 18.707C9.89464 18.5195 10 18.2651 10 17.9999V16.9999C10 16.7347 10.1054 16.4803 10.2929 16.2928C10.4804 16.1053 10.7348 15.9999 11 15.9999H11.172C11.7024 15.9998 12.211 15.789 12.586 15.4139L13.4 14.5999C14.7898 15.0841 16.3028 15.0822 17.6915 14.5947C19.0801 14.1071 20.2622 13.1628 21.0444 11.916C21.8265 10.6693 22.1624 9.19409 21.9971 7.73165C21.8318 6.26922 21.1751 4.90617 20.1344 3.86549C19.0937 2.8248 17.7307 2.1681 16.2683 2.00281C14.8058 1.83751 13.3306 2.17341 12.0839 2.95556C10.8372 3.7377 9.89279 4.91979 9.40525 6.30844C8.91771 7.69708 8.91585 9.21008 9.4 10.5999L2.586 17.4139Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M16.5 7.99992C16.7761 7.99992 17 7.77606 17 7.49992C17 7.22377 16.7761 6.99992 16.5 6.99992C16.2239 6.99992 16 7.22377 16 7.49992C16 7.77606 16.2239 7.99992 16.5 7.99992Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "KeyRound",
);

// Keyboard — källa: src\components\keyboard-shortcuts.tsx
export const Keyboard = createIcon(
  <>
    <path
      d="M10 8H10.01M12 12H12.01M14 8H14.01M16 12H16.01M18 8H18.01M6 8H6.01M7 16H17M8 12H8.01M4 4H20C21.1046 4 22 4.89543 22 6V18C22 19.1046 21.1046 20 20 20H4C2.89543 20 2 19.1046 2 18V6C2 4.89543 2.89543 4 4 4Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Keyboard",
);

// Layers — källa: src\routes\mallar.tsx
export const Layers = createIcon(
  <>
    <path
      d="M2 12C1.99953 12.1913 2.05392 12.3786 2.15672 12.5399C2.25952 12.7012 2.40642 12.8297 2.58 12.91L11.18 16.82C11.4392 16.9374 11.7205 16.9981 12.005 16.9981C12.2895 16.9981 12.5708 16.9374 12.83 16.82L21.41 12.92C21.587 12.8404 21.737 12.7111 21.8418 12.5477C21.9466 12.3844 22.0015 12.1941 22 12M2 17C1.99953 17.1913 2.05392 17.3786 2.15672 17.5399C2.25952 17.7012 2.40642 17.8297 2.58 17.91L11.18 21.82C11.4392 21.9374 11.7205 21.9981 12.005 21.9981C12.2895 21.9981 12.5708 21.9374 12.83 21.82L21.41 17.92C21.587 17.8404 21.737 17.7111 21.8418 17.5477C21.9466 17.3844 22.0015 17.1941 22 17M12.83 2.17999C12.5694 2.06114 12.2864 1.99963 12 1.99963C11.7136 1.99963 11.4306 2.06114 11.17 2.17999L2.6 6.07999C2.42255 6.15823 2.27168 6.28639 2.16577 6.44885C2.05985 6.61131 2.00346 6.80106 2.00346 6.99499C2.00346 7.18893 2.05985 7.37868 2.16577 7.54113C2.27168 7.70359 2.42255 7.83175 2.6 7.90999L11.18 11.82C11.4406 11.9388 11.7236 12.0003 12.01 12.0003C12.2964 12.0003 12.5794 11.9388 12.84 11.82L21.42 7.91999C21.5975 7.84175 21.7483 7.71359 21.8542 7.55113C21.9602 7.38868 22.0165 7.19893 22.0165 7.00499C22.0165 6.81106 21.9602 6.6213 21.8542 6.45885C21.7483 6.29639 21.5975 6.16823 21.42 6.08999L12.83 2.17999Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Layers",
);

// LayoutDashboard — källa: src\routes\ersattningcheck.tsx
export const LayoutDashboard = createIcon(
  <>
    <path
      d="M9 3H4C3.44772 3 3 3.44772 3 4V11C3 11.5523 3.44772 12 4 12H9C9.55228 12 10 11.5523 10 11V4C10 3.44772 9.55228 3 9 3Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M20 3H15C14.4477 3 14 3.44772 14 4V7C14 7.55228 14.4477 8 15 8H20C20.5523 8 21 7.55228 21 7V4C21 3.44772 20.5523 3 20 3Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M20 12H15C14.4477 12 14 12.4477 14 13V20C14 20.5523 14.4477 21 15 21H20C20.5523 21 21 20.5523 21 20V13C21 12.4477 20.5523 12 20 12Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M9 16H4C3.44772 16 3 16.4477 3 17V20C3 20.5523 3.44772 21 4 21H9C9.55228 21 10 20.5523 10 20V17C10 16.4477 9.55228 16 9 16Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "LayoutDashboard",
);

// LayoutGrid — källa: src\routes\schema.tsx
export const LayoutGrid = createIcon(
  <>
    <path
      d="M9 3H4C3.44772 3 3 3.44772 3 4V9C3 9.55228 3.44772 10 4 10H9C9.55228 10 10 9.55228 10 9V4C10 3.44772 9.55228 3 9 3Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M20 3H15C14.4477 3 14 3.44772 14 4V9C14 9.55228 14.4477 10 15 10H20C20.5523 10 21 9.55228 21 9V4C21 3.44772 20.5523 3 20 3Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M20 14H15C14.4477 14 14 14.4477 14 15V20C14 20.5523 14.4477 21 15 21H20C20.5523 21 21 20.5523 21 20V15C21 14.4477 20.5523 14 20 14Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M9 14H4C3.44772 14 3 14.4477 3 15V20C3 20.5523 3.44772 21 4 21H9C9.55228 21 10 20.5523 10 20V15C10 14.4477 9.55228 14 9 14Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "LayoutGrid",
);

// Link — källa: src\routes\kundonskemal.tsx
export const Link = createIcon(
  <>
    <path
      d="M9.99996 13C10.4294 13.5741 10.9773 14.0491 11.6065 14.3929C12.2357 14.7367 12.9315 14.9411 13.6466 14.9923C14.3617 15.0435 15.0795 14.9403 15.7513 14.6897C16.4231 14.4392 17.0331 14.047 17.54 13.54L20.54 10.54C21.4507 9.59695 21.9547 8.33394 21.9433 7.02296C21.9319 5.71198 21.4061 4.45791 20.479 3.53087C19.552 2.60383 18.2979 2.07799 16.987 2.0666C15.676 2.0552 14.413 2.55918 13.47 3.46997L11.75 5.17997M14 11C13.5705 10.4258 13.0226 9.95078 12.3934 9.60703C11.7642 9.26327 11.0684 9.05885 10.3533 9.00763C9.63816 8.95641 8.92037 9.0596 8.24861 9.31018C7.57685 9.56077 6.96684 9.9529 6.45996 10.46L3.45996 13.46C2.54917 14.403 2.04519 15.666 2.05659 16.977C2.06798 18.288 2.59382 19.542 3.52086 20.4691C4.4479 21.3961 5.70197 21.9219 7.01295 21.9333C8.32393 21.9447 9.58694 21.4408 10.53 20.53L12.24 18.82"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Link",
);

// Link2 — källa: src\routes\uppgifter.tsx
export const Link2 = createIcon(
  <>
    <path
      d="M9 17H7C5.67392 17 4.40215 16.4732 3.46447 15.5355C2.52678 14.5979 2 13.3261 2 12C2 10.6739 2.52678 9.40215 3.46447 8.46447C4.40215 7.52678 5.67392 7 7 7H9M15 7H17C18.3261 7 19.5979 7.52678 20.5355 8.46447C21.4732 9.40215 22 10.6739 22 12C22 13.3261 21.4732 14.5979 20.5355 15.5355C19.5979 16.4732 18.3261 17 17 17H15M8 12H16"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Link2",
);

// List — källa: src\routes\schema.tsx
export const List = createIcon(
  <>
    <path
      d="M3 5H3.01M3 12H3.01M3 19H3.01M8 5H21M8 12H21M8 19H21"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "List",
);

// ListChecks — källa: src\routes\uppgifter.tsx
export const ListChecks = createIcon(
  <>
    <path
      d="M13 5H21M13 12H21M13 19H21M3 17L5 19L9 15M3 7L5 9L9 5"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ListChecks",
);

// Loader — källa: src\components\import-dialog.tsx
export const Loader = createIcon(
  <>
    <path
      d="M12 2V6M16.2 7.8L19.1 4.9M18 12H22M16.2 16.2L19.1 19.1M12 18V22M4.9 19.1L7.8 16.2M2 12H6M4.9 4.9L7.8 7.8"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Loader",
);

// Loader2 // ID26: LoaderCircleIcon — källa: src\routes\ersattningcheck.tsx
export const Loader2 = createIcon(
  <>
    <path
      d="M21 12C20.9999 13.9005 20.3981 15.7523 19.2809 17.2899C18.1637 18.8274 16.5885 19.9719 14.7809 20.5591C12.9733 21.1464 11.0262 21.1463 9.21864 20.559C7.41109 19.9716 5.83588 18.8271 4.71876 17.2895C3.60165 15.7518 2.99999 13.9 3 11.9994C3.00001 10.0989 3.60171 8.24706 4.71884 6.70945C5.83598 5.17184 7.4112 4.02736 9.21877 3.44003C11.0263 2.8527 12.9734 2.85267 14.781 3.43995"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Loader2",
);

// Lock — källa: src\routes\schema.tsx
export const Lock = createIcon(
  <>
    <path
      d="M7 11V7C7 5.67392 7.52678 4.40215 8.46447 3.46447C9.40215 2.52678 10.6739 2 12 2C13.3261 2 14.5979 2.52678 15.5355 3.46447C16.4732 4.40215 17 5.67392 17 7V11M5 11H19C20.1046 11 21 11.8954 21 13V20C21 21.1046 20.1046 22 19 22H5C3.89543 22 3 21.1046 3 20V13C3 11.8954 3.89543 11 5 11Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Lock",
);

// LogOut — källa: src\components\app-shell.tsx
export const LogOut = createIcon(
  <>
    <path
      d="M16 7L21 12L16 17M21 12H9M9 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H9"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "LogOut",
);

// Mail — källa: src\routes\personal.tsx
export const Mail = createIcon(
  <>
    <path
      d="M22 7L13.009 12.727C12.7039 12.9042 12.3573 12.9976 12.0045 12.9976C11.6517 12.9976 11.3051 12.9042 11 12.727L2 7M4 4H20C21.1046 4 22 4.89543 22 6V18C22 19.1046 21.1046 20 20 20H4C2.89543 20 2 19.1046 2 18V6C2 4.89543 2.89543 4 4 4Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Mail",
);

// MapPin — källa: src\routes\personal.tsx
export const MapPin = createIcon(
  <>
    <path
      d="M12.601 21.799C14.461 20.193 20 14.993 20 10C20 7.87827 19.1571 5.84344 17.6569 4.34315C16.1566 2.84285 14.1217 2 12 2C9.87827 2 7.84344 2.84285 6.34315 4.34315C4.84285 5.84344 4 7.87827 4 10C4 14.993 9.539 20.193 11.399 21.799C11.5723 21.9293 11.7832 21.9998 12 21.9998C12.2168 21.9998 12.4277 21.9293 12.601 21.799Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M12 13C13.6569 13 15 11.6569 15 10C15 8.34315 13.6569 7 12 7C10.3431 7 9 8.34315 9 10C9 11.6569 10.3431 13 12 13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "MapPin",
);

// MoreHorizontal // ID26: EllipsisIcon — källa: src\components\app-shell.tsx
export const MoreHorizontal = createIcon(
  <>
    <path
      d="M12 13C12.5523 13 13 12.5523 13 12C13 11.4477 12.5523 11 12 11C11.4477 11 11 11.4477 11 12C11 12.5523 11.4477 13 12 13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M19 13C19.5523 13 20 12.5523 20 12C20 11.4477 19.5523 11 19 11C18.4477 11 18 11.4477 18 12C18 12.5523 18.4477 13 19 13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
    <path
      d="M5 13C5.55228 13 6 12.5523 6 12C6 11.4477 5.55228 11 5 11C4.44772 11 4 11.4477 4 12C4 12.5523 4.44772 13 5 13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "MoreHorizontal",
);

// MoveHorizontal — källa: src\routes\uppgifter.tsx
export const MoveHorizontal = createIcon(
  <>
    <path d="M18 16L22 12L18 8M22 12H2M6 16L2 12L6 8" strokeLinejoin="round" />
  </>,
  "MoveHorizontal",
);

// Navigation — källa: src\components\app-shell.tsx
export const Navigation = createIcon(
  <>
    <path d="M3 11L22 2L13 21L11 13L3 11Z" strokeLinejoin="round" />
  </>,
  "Navigation",
);

// Package — källa: src\routes\qr-kundonskemal.tsx
export const Package = createIcon(
  <>
    <path
      d="M12 21.9999V11.9999M12 11.9999L3.29 6.9999M12 11.9999L20.71 6.9999M7.5 4.2699L16.5 9.4199M11 21.7299C11.304 21.9054 11.6489 21.9979 12 21.9979C12.3511 21.9979 12.696 21.9054 13 21.7299L20 17.7299C20.3037 17.5545 20.556 17.3024 20.7315 16.9987C20.9071 16.6951 20.9996 16.3506 21 15.9999V7.9999C20.9996 7.64918 20.9071 7.30471 20.7315 7.00106C20.556 6.69742 20.3037 6.44526 20 6.2699L13 2.2699C12.696 2.09437 12.3511 2.00195 12 2.00195C11.6489 2.00195 11.304 2.09437 11 2.2699L4 6.2699C3.69626 6.44526 3.44398 6.69742 3.26846 7.00106C3.09294 7.30471 3.00036 7.64918 3 7.9999V15.9999C3.00036 16.3506 3.09294 16.6951 3.26846 16.9987C3.44398 17.3024 3.69626 17.5545 4 17.7299L11 21.7299Z"
      strokeLinejoin="round"
    />
  </>,
  "Package",
);

// Pencil — källa: src\routes\uppgifter.tsx
export const Pencil = createIcon(
  <>
    <path
      d="M15.0001 5.00001L19.0001 9.00001M21.1741 6.81201C21.7028 6.28344 21.9998 5.56648 21.9999 4.81887C22 4.07125 21.7031 3.35422 21.1746 2.82551C20.646 2.29681 19.929 1.99973 19.1814 1.99963C18.4338 1.99954 17.7168 2.29644 17.1881 2.82501L3.84206 16.174C3.60988 16.4055 3.43817 16.6905 3.34206 17.004L2.02106 21.356C1.99521 21.4425 1.99326 21.5344 2.01541 21.6219C2.03756 21.7094 2.08298 21.7892 2.14685 21.853C2.21073 21.9168 2.29068 21.9621 2.37821 21.9841C2.46575 22.0061 2.55762 22.004 2.64406 21.978L6.99706 20.658C7.31023 20.5628 7.59523 20.3921 7.82706 20.161L21.1741 6.81201Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Pencil",
);

// Phone — källa: src\routes\personal.tsx
export const Phone = createIcon(
  <>
    <path
      d="M13.832 16.568C14.0385 16.6628 14.2712 16.6845 14.4917 16.6294C14.7122 16.5744 14.9073 16.4458 15.045 16.265L15.4 15.8C15.5863 15.5516 15.8279 15.35 16.1056 15.2111C16.3833 15.0723 16.6895 15 17 15H20C20.5304 15 21.0391 15.2107 21.4142 15.5858C21.7893 15.9609 22 16.4696 22 17V20C22 20.5304 21.7893 21.0391 21.4142 21.4142C21.0391 21.7893 20.5304 22 20 22C15.2261 22 10.6477 20.1036 7.27208 16.7279C3.89642 13.3523 2 8.7739 2 4C2 3.46957 2.21071 2.96086 2.58579 2.58579C2.96086 2.21071 3.46957 2 4 2H7C7.53043 2 8.03914 2.21071 8.41421 2.58579C8.78929 2.96086 9 3.46957 9 4V7C9 7.31049 8.92771 7.61672 8.78885 7.89443C8.65 8.17214 8.44839 8.41371 8.2 8.6L7.732 8.951C7.54842 9.09118 7.41902 9.29059 7.36579 9.51535C7.31256 9.74012 7.33878 9.97638 7.44 10.184C8.80668 12.9599 11.0544 15.2048 13.832 16.568Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Phone",
);

// Plus — källa: src\routes\uppgifter.tsx
export const Plus = createIcon(
  <>
    <path d="M5 12H19M12 5V19" strokeLinecap="square" strokeLinejoin="round" />
  </>,
  "Plus",
);

// QrCode — källa: src\routes\uppgifter.tsx
export const QrCode = createIcon(
  <>
    <path
      d="M21 16H18C17.4696 16 16.9609 16.2107 16.5858 16.5858C16.2107 16.9609 16 17.4696 16 18V21M21 21V21.01M12 7V10C12 10.5304 11.7893 11.0391 11.4142 11.4142C11.0391 11.7893 10.5304 12 10 12H7M3 12H3.01M12 3H12.01M12 16V16.01M16 12H17M21 12V12.01M12 21V20M4 3H7C7.55228 3 8 3.44772 8 4V7C8 7.55228 7.55228 8 7 8H4C3.44772 8 3 7.55228 3 7V4C3 3.44772 3.44772 3 4 3ZM17 3H20C20.5523 3 21 3.44772 21 4V7C21 7.55228 20.5523 8 20 8H17C16.4477 8 16 7.55228 16 7V4C16 3.44772 16.4477 3 17 3ZM4 16H7C7.55228 16 8 16.4477 8 17V20C8 20.5523 7.55228 21 7 21H4C3.44772 21 3 20.5523 3 20V17C3 16.4477 3.44772 16 4 16Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "QrCode",
);

// RefreshCw — källa: src\routes\schema.tsx
export const RefreshCw = createIcon(
  <>
    <path
      d="M3 12C3 9.61305 3.94821 7.32387 5.63604 5.63604C7.32387 3.94821 9.61305 3 12 3C14.516 3.00947 16.931 3.99122 18.74 5.74L21 8M16 8H21V3M21 12C21 14.3869 20.0518 16.6761 18.364 18.364C16.6761 20.0518 14.3869 21 12 21C9.48395 20.9905 7.06897 20.0088 5.26 18.26L3 16M3 21V16H8"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "RefreshCw",
);

// Repeat — källa: src\routes\uppgifter.tsx
export const Repeat = createIcon(
  <>
    <path
      d="M17 10L21 6L17 2M21 6H7C5.93913 6 4.92172 6.42143 4.17157 7.17157C3.42143 7.92172 3 8.93913 3 10V11M7 14L3 18L7 22M3 18H17C18.0609 18 19.0783 17.5786 19.8284 16.8284C20.5786 16.0783 21 15.0609 21 14V13"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Repeat",
);

// RotateCcw — källa: src\routes\ersattningcheck.tsx
export const RotateCcw = createIcon(
  <>
    <path
      d="M3 12C3 13.78 3.52784 15.5201 4.51677 17.0001C5.50571 18.4802 6.91131 19.6337 8.55585 20.3149C10.2004 20.9961 12.01 21.1743 13.7558 20.8271C15.5016 20.4798 17.1053 19.6226 18.364 18.364C19.6226 17.1053 20.4798 15.5016 20.8271 13.7558C21.1743 12.01 20.9961 10.2004 20.3149 8.55585C19.6337 6.91131 18.4802 5.50571 17.0001 4.51677C15.5201 3.52784 13.78 3 12 3C9.48395 3.00947 7.06897 3.99122 5.26 5.74L3 8M8 8H3V3"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "RotateCcw",
);

// ScanBarcode — källa: src\routes\installningar.tsx
export const ScanBarcode = createIcon(
  <>
    <path
      d="M3 7V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H7M17 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V7M21 17V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H17M7 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V17M8 7V17M12 7V17M17 7V17"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ScanBarcode",
);

// ScanLine — källa: src\routes\kundonskemal.tsx
export const ScanLine = createIcon(
  <>
    <path
      d="M3 7V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H7M17 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V7M21 17V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H17M7 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V17M7 12H17"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ScanLine",
);

// Search — källa: src\routes\uppgifter.tsx
export const Search = createIcon(
  <>
    <path
      d="M15.86 15.86L21.14 21.14M17.86 10.36C17.86 14.5021 14.5021 17.86 10.36 17.86C6.21785 17.86 2.85999 14.5021 2.85999 10.36C2.85999 6.21785 6.21785 2.85999 10.36 2.85999C14.5021 2.85999 17.86 6.21785 17.86 10.36Z"
      strokeMiterlimit="10"
    />
  </>,
  "Search",
);

// Send — källa: src\routes\ersattningcheck.tsx
export const Send = createIcon(
  <>
    <path
      d="M10.9136 13.0853C10.7225 12.8945 10.4947 12.7444 10.2441 12.6441L2.31405 9.46406C2.21937 9.42606 2.13857 9.36002 2.08251 9.27478C2.02644 9.18955 1.9978 9.0892 2.00041 8.98722C2.00302 8.88523 2.03677 8.78648 2.09712 8.70423C2.15747 8.62197 2.24155 8.56015 2.33805 8.52706L21.338 2.02706C21.4267 1.99505 21.5225 1.98894 21.6145 2.00945C21.7064 2.02995 21.7907 2.07622 21.8573 2.14283C21.9239 2.20945 21.9702 2.29366 21.9907 2.38561C22.0112 2.47756 22.0051 2.57345 21.973 2.66206L15.473 21.6621C15.44 21.7586 15.3781 21.8426 15.2959 21.903C15.2136 21.9633 15.1149 21.9971 15.0129 21.9997C14.9109 22.0023 14.8106 21.9737 14.7253 21.9176C14.6401 21.8615 14.574 21.7807 14.536 21.6861L11.356 13.7541C11.2552 13.5036 11.1047 13.2761 10.9136 13.0853ZM10.9136 13.0853L21.854 2.14706"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Send",
);

// Settings — källa: src\routes\ersattningcheck.tsx
export const Settings = createIcon(
  <>
    <path
      d="M9.67106 4.13591C9.72616 3.55625 9.99539 3.01795 10.4262 2.62619C10.8569 2.23442 11.4183 2.01733 12.0006 2.01733C12.5828 2.01733 13.1442 2.23442 13.575 2.62619C14.0057 3.01795 14.275 3.55625 14.3301 4.13591C14.3632 4.51036 14.486 4.87133 14.6882 5.18825C14.8904 5.50517 15.1659 5.76872 15.4915 5.95658C15.8171 6.14445 16.1832 6.25111 16.5588 6.26753C16.9343 6.28395 17.3083 6.20964 17.6491 6.05091C18.1782 5.81069 18.7777 5.77593 19.3311 5.95339C19.8844 6.13086 20.3519 6.50786 20.6426 7.01101C20.9333 7.51417 21.0263 8.10748 20.9037 8.67548C20.7811 9.24348 20.4515 9.74552 19.9791 10.0839C19.6714 10.2998 19.4203 10.5865 19.247 10.9199C19.0736 11.2533 18.9831 11.6236 18.9831 11.9994C18.9831 12.3752 19.0736 12.7455 19.247 13.0789C19.4203 13.4123 19.6714 13.6991 19.9791 13.9149C20.4515 14.2533 20.7811 14.7553 20.9037 15.3233C21.0263 15.8913 20.9333 16.4846 20.6426 16.9878C20.3519 17.491 19.8844 17.868 19.3311 18.0454C18.7777 18.2229 18.1782 18.1881 17.6491 17.9479C17.3083 17.7892 16.9343 17.7149 16.5588 17.7313C16.1832 17.7477 15.8171 17.8544 15.4915 18.0422C15.1659 18.2301 14.8904 18.4936 14.6882 18.8106C14.486 19.1275 14.3632 19.4885 14.3301 19.8629C14.275 20.4426 14.0057 20.9809 13.575 21.3726C13.1442 21.7644 12.5828 21.9815 12.0006 21.9815C11.4183 21.9815 10.8569 21.7644 10.4262 21.3726C9.99539 20.9809 9.72616 20.4426 9.67106 19.8629C9.638 19.4883 9.51516 19.1272 9.31293 18.8102C9.11069 18.4931 8.83503 18.2295 8.50929 18.0416C8.18355 17.8537 7.81733 17.7471 7.44164 17.7308C7.06595 17.7145 6.69186 17.789 6.35106 17.9479C5.82195 18.1881 5.22239 18.2229 4.66906 18.0454C4.11573 17.868 3.64823 17.491 3.35754 16.9878C3.06685 16.4846 2.97377 15.8913 3.09642 15.3233C3.21907 14.7553 3.54866 14.2533 4.02106 13.9149C4.32868 13.6991 4.57979 13.4123 4.75315 13.0789C4.92651 12.7455 5.01701 12.3752 5.01701 11.9994C5.01701 11.6236 4.92651 11.2533 4.75315 10.9199C4.57979 10.5865 4.32868 10.2998 4.02106 10.0839C3.54932 9.74535 3.22031 9.2435 3.09796 8.67589C2.97561 8.10828 3.06867 7.51545 3.35904 7.01262C3.64942 6.50979 4.11637 6.13288 4.66915 5.95515C5.22193 5.77741 5.82104 5.81154 6.35006 6.05091C6.69082 6.20964 7.0648 6.28395 7.44036 6.26753C7.81592 6.25111 8.18199 6.14445 8.5076 5.95658C8.8332 5.76872 9.10875 5.50517 9.31093 5.18825C9.5131 4.87133 9.63594 4.51036 9.66906 4.13591M15.0001 11.9999C15.0001 13.6568 13.6569 14.9999 12.0001 14.9999C10.3432 14.9999 9.00006 13.6568 9.00006 11.9999C9.00006 10.3431 10.3432 8.99991 12.0001 8.99991C13.6569 8.99991 15.0001 10.3431 15.0001 11.9999Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Settings",
);

// Shield — källa: src\routes\personal.tsx
export const Shield = createIcon(
  <>
    <path
      d="M20 13C20 18 16.5 20.5 12.34 21.95C12.1222 22.0238 11.8855 22.0202 11.67 21.94C7.5 20.5 4 18 4 13V5.99996C4 5.73474 4.10536 5.48039 4.29289 5.29285C4.48043 5.10532 4.73478 4.99996 5 4.99996C7 4.99996 9.5 3.79996 11.24 2.27996C11.4519 2.09896 11.7214 1.99951 12 1.99951C12.2786 1.99951 12.5481 2.09896 12.76 2.27996C14.51 3.80996 17 4.99996 19 4.99996C19.2652 4.99996 19.5196 5.10532 19.7071 5.29285C19.8946 5.48039 20 5.73474 20 5.99996V13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Shield",
);

// ShieldCheck — källa: src\routes\uppgifter.tsx
export const ShieldCheck = createIcon(
  <>
    <path
      d="M9 12L11 14L15 9.99996M20 13C20 18 16.5 20.5 12.34 21.95C12.1222 22.0238 11.8855 22.0202 11.67 21.94C7.5 20.5 4 18 4 13V5.99996C4 5.73474 4.10536 5.48039 4.29289 5.29285C4.48043 5.10532 4.73478 4.99996 5 4.99996C7 4.99996 9.5 3.79996 11.24 2.27996C11.4519 2.09896 11.7214 1.99951 12 1.99951C12.2786 1.99951 12.5481 2.09896 12.76 2.27996C14.51 3.80996 17 4.99996 19 4.99996C19.2652 4.99996 19.5196 5.10532 19.7071 5.29285C19.8946 5.48039 20 5.73474 20 5.99996V13Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ShieldCheck",
);

// ShoppingCart — källa: src\routes\qr-kundonskemal.tsx
export const ShoppingCart = createIcon(
  <>
    <path d="M5.96154 7.00007H18.9225C20.3698 7.00007 21.3379 8.48977 20.7501 9.81235L18.5279 14.8123C18.2069 15.5346 17.4906 16.0001 16.7003 16.0001H8.7825C7.76662 16.0001 6.91213 15.2385 6.79568 14.2293L5.70432 4.77075C5.58787 3.76157 4.73338 3 3.7175 3H2M7 21C6.44772 21 6 20.5523 6 20C6 19.4477 6.44772 19 7 19C7.55228 19 8 19.4477 8 20C8 20.5523 7.55228 21 7 21ZM16 21C15.4477 21 15 20.5523 15 20C15 19.4477 15.4477 19 16 19C16.5523 19 17 19.4477 17 20C17 20.5523 16.5523 21 16 21Z" />
  </>,
  "ShoppingCart",
);

// Sparkles — källa: src\routes\schema.tsx
export const Sparkles = createIcon(
  <>
    <path
      d="M20 1.99995V5.99995M22 3.99995H18M11.017 2.81395C11.0598 2.58456 11.1815 2.37737 11.3611 2.22827C11.5406 2.07917 11.7666 1.99756 12 1.99756C12.2333 1.99756 12.4593 2.07917 12.6389 2.22827C12.8184 2.37737 12.9401 2.58456 12.983 2.81395L14.034 8.37195C14.1086 8.7671 14.3006 9.13057 14.585 9.41492C14.8693 9.69928 15.2328 9.89131 15.628 9.96595L21.186 11.017C21.4153 11.0598 21.6225 11.1815 21.7716 11.3611C21.9207 11.5406 22.0023 11.7666 22.0023 12C22.0023 12.2333 21.9207 12.4593 21.7716 12.6389C21.6225 12.8184 21.4153 12.9401 21.186 12.983L15.628 14.034C15.2328 14.1086 14.8693 14.3006 14.585 14.585C14.3006 14.8693 14.1086 15.2328 14.034 15.628L12.983 21.186C12.9401 21.4153 12.8184 21.6225 12.6389 21.7716C12.4593 21.9207 12.2333 22.0023 12 22.0023C11.7666 22.0023 11.5406 21.9207 11.3611 21.7716C11.1815 21.6225 11.0598 21.4153 11.017 21.186L9.96595 15.628C9.89131 15.2328 9.69928 14.8693 9.41492 14.585C9.13057 14.3006 8.7671 14.1086 8.37195 14.034L2.81395 12.983C2.58456 12.9401 2.37737 12.8184 2.22827 12.6389C2.07917 12.4593 1.99756 12.2333 1.99756 12C1.99756 11.7666 2.07917 11.5406 2.22827 11.3611C2.37737 11.1815 2.58456 11.0598 2.81395 11.017L8.37195 9.96595C8.7671 9.89131 9.13057 9.69928 9.41492 9.41492C9.69928 9.13057 9.89131 8.7671 9.96595 8.37195L11.017 2.81395ZM5.99995 20C5.99995 21.1045 5.10452 22 3.99995 22C2.89538 22 1.99995 21.1045 1.99995 20C1.99995 18.8954 2.89538 18 3.99995 18C5.10452 18 5.99995 18.8954 5.99995 20Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Sparkles",
);

// Store — källa: src\routes\quick-login.tsx
export const Store = createIcon(
  <>
    <path
      d="M15 21V16C15 15.7348 14.8946 15.4804 14.7071 15.2929C14.5195 15.1054 14.2652 15 14 15H9.99995C9.73474 15 9.48038 15.1054 9.29285 15.2929C9.10531 15.4804 8.99995 15.7348 8.99995 16V21M17.774 10.31C17.5655 10.1104 17.288 9.99904 16.9995 9.99904C16.7109 9.99904 16.4334 10.1104 16.225 10.31C15.76 10.7535 15.142 11.001 14.4995 11.001C13.8569 11.001 13.2389 10.7535 12.774 10.31C12.5655 10.1107 12.2883 9.99952 12 9.99952C11.7116 9.99952 11.4344 10.1107 11.226 10.31C10.7609 10.7538 10.1428 11.0014 9.49995 11.0014C8.85712 11.0014 8.23899 10.7538 7.77395 10.31C7.56549 10.1104 7.28804 9.99904 6.99945 9.99904C6.71087 9.99904 6.43342 10.1104 6.22495 10.31C5.7758 10.7386 5.18323 10.9848 4.56258 11.0005C3.94193 11.0163 3.33762 10.8006 2.86726 10.3954C2.3969 9.99015 2.09415 9.42439 2.01794 8.80824C1.94173 8.19209 2.0975 7.56962 2.45495 7.062L5.34395 2.878C5.52726 2.60751 5.77405 2.38605 6.06273 2.233C6.35141 2.07994 6.6732 1.99994 6.99995 2H17C17.3257 1.99988 17.6466 2.07934 17.9347 2.23149C18.2228 2.38364 18.4694 2.60386 18.653 2.873L21.548 7.065C21.9055 7.57303 22.0611 8.19597 21.9844 8.81244C21.9077 9.42891 21.6042 9.99475 21.1331 10.3997C20.662 10.8046 20.057 11.0197 19.436 11.0029C18.815 10.9861 18.2225 10.7388 17.774 10.309M3.99995 10.95V19C3.99995 19.5304 4.21067 20.0391 4.58574 20.4142C4.96081 20.7893 5.46952 21 5.99995 21H18C18.5304 21 19.0391 20.7893 19.4142 20.4142C19.7892 20.0391 20 19.5304 20 19V10.95"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Store",
);

// Table — källa: src\routes\ersattningcheck.tsx
export const Table = createIcon(
  <>
    <path
      d="M12 3V21M3 9H21M3 15H21M5 3H19C20.1046 3 21 3.89543 21 5V19C21 20.1046 20.1046 21 19 21H5C3.89543 21 3 20.1046 3 19V5C3 3.89543 3.89543 3 5 3Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Table",
);

// Timer — källa: src\routes\schema.tsx
export const Timer = createIcon(
  <>
    <path
      d="M10 2H14M12 14L15 11M20 14C20 18.4183 16.4183 22 12 22C7.58172 22 4 18.4183 4 14C4 9.58172 7.58172 6 12 6C16.4183 6 20 9.58172 20 14Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Timer",
);

// Trash2 // ID26: TrashIcon — källa: src\routes\uppgifter.tsx
export const Trash2 = createIcon(
  <>
    <path
      d="M19 5.88501L18.12 20.125C18.05 21.175 17.18 22.005 16.12 22.005H7.88C6.82 22.005 5.95 21.185 5.88 20.125L5 5.88501M10 8.995V18.995M14 8.995V18.995M3 5.995H21M10 1.995H14C15.1046 1.995 16 2.89043 16 3.995C16 5.09956 15.1046 5.995 14 5.995H10C8.89543 5.995 8 5.09956 8 3.995C8 2.89043 8.89543 1.995 10 1.995Z"
      strokeMiterlimit="10"
    />
  </>,
  "Trash2",
);

// TrendingDown — källa: src\routes\ersattningcheck.tsx
export const TrendingDown = createIcon(
  <>
    <path d="M22 11V17H16M22 17L13.5 8.5L8.5 13.5L2 7" strokeLinejoin="round" />
  </>,
  "TrendingDown",
);

// TrendingUp — källa: src\routes\ersattningcheck.tsx
export const TrendingUp = createIcon(
  <>
    <path d="M22 13V7H16M22 7L13.5 15.5L8.5 10.5L2 17" strokeLinejoin="round" />
  </>,
  "TrendingUp",
);

// TriangleAlert — källa: src\routes\uppgifter.tsx
export const TriangleAlert = createIcon(
  <>
    <path
      d="M12 8.99998V13M12 17H12.01M21.73 18L13.73 3.99998C13.5556 3.69218 13.3026 3.43617 12.9969 3.25805C12.6912 3.07993 12.3438 2.98608 11.99 2.98608C11.6362 2.98608 11.2887 3.07993 10.9831 3.25805C10.6774 3.43617 10.4244 3.69218 10.25 3.99998L2.24999 18C2.07367 18.3053 1.98122 18.6519 1.982 19.0045C1.98278 19.3571 2.07677 19.7032 2.25444 20.0078C2.43211 20.3124 2.68714 20.5646 2.99369 20.7388C3.30023 20.9131 3.6474 21.0032 3.99999 21H20C20.3509 20.9996 20.6955 20.9069 20.9993 20.7313C21.303 20.5556 21.5552 20.3031 21.7305 19.9991C21.9058 19.6951 21.998 19.3504 21.9979 18.9995C21.9978 18.6486 21.9054 18.3039 21.73 18Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "TriangleAlert",
);

// Truck — källa: src\routes\uppgifter.tsx
export const Truck = createIcon(
  <>
    <path
      d="M14 18V6C14 5.46957 13.7893 4.96086 13.4142 4.58579C13.0391 4.21071 12.5304 4 12 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V17C2 17.2652 2.10536 17.5196 2.29289 17.7071C2.48043 17.8946 2.73478 18 3 18H5M5 18C5 19.1046 5.89543 20 7 20C8.10457 20 9 19.1046 9 18M5 18C5 16.8954 5.89543 16 7 16C8.10457 16 9 16.8954 9 18M15 18H9M15 18C15 19.1046 15.8954 20 17 20C18.1046 20 19 19.1046 19 18M15 18C15 16.8954 15.8954 16 17 16C18.1046 16 19 16.8954 19 18M19 18H21C21.2652 18 21.5196 17.8946 21.7071 17.7071C21.8946 17.5196 22 17.2652 22 17V13.35C21.9996 13.1231 21.922 12.903 21.78 12.726L18.3 8.376C18.2065 8.25888 18.0878 8.16428 17.9528 8.0992C17.8178 8.03412 17.6699 8.00021 17.52 8H14"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Truck",
);

// Upload — källa: src\routes\schema.tsx
export const Upload = createIcon(
  <>
    <path
      d="M12 3V15M7 8L12 3L17 8M21 15V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V15"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Upload",
);

// User — källa: src\routes\installningar.tsx
export const User = createIcon(
  <>
    <path
      d="M17 13C19.21 13 21 14.79 21 17V21H3V17C3 14.79 4.79 13 7 13H17Z"
      strokeMiterlimit="10"
    />
    <path
      d="M12 13C14.7614 13 17 10.7614 17 8C17 5.23858 14.7614 3 12 3C9.23858 3 7 5.23858 7 8C7 10.7614 9.23858 13 12 13Z"
      strokeMiterlimit="10"
    />
  </>,
  "User",
);

// UserCog — källa: src\routes\personal.tsx
export const UserCog = createIcon(
  <>
    <path
      d="M10 15H6C4.93913 15 3.92172 15.4214 3.17157 16.1716C2.42143 16.9217 2 17.9391 2 19V21M14.305 16.53L15.228 16.148M15.228 13.852L14.305 13.469M16.852 12.228L16.469 11.305M16.852 17.772L16.469 18.696M19.148 12.228L19.531 11.305M19.53 18.696L19.148 17.772M20.772 13.852L21.696 13.469M20.772 16.148L21.696 16.531M21 15C21 16.6569 19.6569 18 18 18C16.3431 18 15 16.6569 15 15C15 13.3431 16.3431 12 18 12C19.6569 12 21 13.3431 21 15ZM13 7C13 9.20914 11.2091 11 9 11C6.79086 11 5 9.20914 5 7C5 4.79086 6.79086 3 9 3C11.2091 3 13 4.79086 13 7Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "UserCog",
);

// UserPlus — källa: src\routes\schema.tsx
export const UserPlus = createIcon(
  <>
    <path
      d="M16 21V19C16 17.9391 15.5786 16.9217 14.8284 16.1716C14.0783 15.4214 13.0609 15 12 15H6C4.93913 15 3.92172 15.4214 3.17157 16.1716C2.42143 16.9217 2 17.9391 2 19V21M19 8V14M22 11H16M13 7C13 9.20914 11.2091 11 9 11C6.79086 11 5 9.20914 5 7C5 4.79086 6.79086 3 9 3C11.2091 3 13 4.79086 13 7Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "UserPlus",
);

// UserRound — källa: src\routes\index.tsx
export const UserRound = createIcon(
  <>
    <path
      d="M12 13C14.7614 13 17 10.7614 17 8C17 5.23858 14.7614 3 12 3C9.23858 3 7 5.23858 7 8C7 10.7614 9.23858 13 12 13ZM12 13C14.1217 13 16.1566 13.8429 17.6569 15.3431C19.1571 16.8434 20 18.8783 20 21M12 13C9.87827 13 7.84344 13.8429 6.34315 15.3431C4.84285 16.8434 4 18.8783 4 21"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "UserRound",
);

// Users — källa: src\routes\uppgifter.tsx
export const Users = createIcon(
  <>
    <path
      d="M16 21V19C16 17.9391 15.5786 16.9217 14.8284 16.1716C14.0783 15.4214 13.0609 15 12 15H6C4.93913 15 3.92172 15.4214 3.17157 16.1716C2.42143 16.9217 2 17.9391 2 19V21M16 3.128C16.8578 3.35037 17.6174 3.85126 18.1597 4.55206C18.702 5.25286 18.9962 6.11389 18.9962 7C18.9962 7.88611 18.702 8.74714 18.1597 9.44794C17.6174 10.1487 16.8578 10.6496 16 10.872M22 21V19C21.9993 18.1137 21.7044 17.2528 21.1614 16.5523C20.6184 15.8519 19.8581 15.3516 19 15.13M13 7C13 9.20914 11.2091 11 9 11C6.79086 11 5 9.20914 5 7C5 4.79086 6.79086 3 9 3C11.2091 3 13 4.79086 13 7Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Users",
);

// Wifi — källa: src\routes\installningar.tsx
export const Wifi = createIcon(
  <>
    <path
      d="M12 20H12.01M2 8.82003C4.75011 6.36025 8.31034 5.00037 12 5.00037C15.6897 5.00037 19.2499 6.36025 22 8.82003M5 12.859C6.86929 11.0268 9.38247 10.0005 12 10.0005C14.6175 10.0005 17.1307 11.0268 19 12.859M8.5 16.429C9.43464 15.5129 10.6912 14.9997 12 14.9997C13.3088 14.9997 14.5654 15.5129 15.5 16.429"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Wifi",
);

// WifiOff — källa: src\routes\installningar.tsx
export const WifiOff = createIcon(
  <>
    <path
      d="M12 20H12.01M8.5 16.429C9.43464 15.5129 10.6912 14.9997 12 14.9997C13.3088 14.9997 14.5654 15.5129 15.5 16.429M5 12.859C6.41803 11.4689 8.21781 10.5325 10.17 10.169M19 12.859C18.3979 12.2688 17.7235 11.757 16.993 11.336M2 8.82C3.2366 7.71408 4.64809 6.82095 6.177 6.177M22 8.82C20.4747 7.45581 18.6864 6.41814 16.7452 5.77083C14.8039 5.12352 12.7508 4.88025 10.712 5.056M2 2L22 22"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "WifiOff",
);

// X — källa: src\routes\uppgifter.tsx
export const X = createIcon(
  <>
    <path d="M20.5 3.5L12 12M12 12L3.5 20.5M12 12L3.5 3.5M12 12L20.5 20.5" />
  </>,
  "X",
);

// XCircle // ID26: CircleXIcon — källa: src\routes\ersattningcheck.tsx
export const XCircle = createIcon(
  <>
    <path d="M17 7L7 17M7 7L17 17M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z" />
  </>,
  "XCircle",
);

// Zap — källa: src\routes\uppgifter.tsx
export const Zap = createIcon(
  <>
    <path
      d="M3.0946 13.4317L13.7338 2.05652L12.1761 9.57144L20.9055 10.5684L10.2663 21.9435L11.824 14.4286L3.0946 13.4317Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "Zap",
);

// ZapOff — källa: src\components\camera-scanner.tsx
export const ZapOff = createIcon(
  <>
    <path
      d="M10.513 4.856L13.7337 2.0565L12.603 6.947M15.656 10L20.9055 10.5683C20.9055 10.5683 19.675 12.769 19.06 13.403M16.273 16.273C15.3424 17.2319 10.2663 21.9435 10.2663 21.9435L11.8239 14.4286L3.09455 13.4317L7.727 7.727M2 2L22 22"
      strokeLinejoin="round"
    />
  </>,
  "ZapOff",
);

// ZoomIn — källa: src\routes\uppgifter.tsx
export const ZoomIn = createIcon(
  <>
    <path
      d="M21 21L16.65 16.65M11 8V14M8 11H14M19 11C19 15.4183 15.4183 19 11 19C6.58172 19 3 15.4183 3 11C3 6.58172 6.58172 3 11 3C15.4183 3 19 6.58172 19 11Z"
      strokeLinecap="square"
      strokeLinejoin="round"
    />
  </>,
  "ZoomIn",
);
