// Genererar src/components/icons.tsx ur en Storybook-dump av CDS ID26-ikoner.
// Kör: node scripts/build-cds-icons.mjs "C:/path/cdsicons.txt"
// Bara ikoner som faktiskt importeras i src/ genereras (upptäcks automatiskt).
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dumpPath = process.argv[2];
if (!dumpPath) {
  console.error('Användning: node scripts/build-cds-icons.mjs "C:/path/cdsicons.txt"');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dump = readFileSync(dumpPath, "utf8");

// --- 1. Parsa dump: namn -> svg-markup ---
const icons = new Map();
for (const seg of dump.split('<div class="css-18qcm6s">').slice(1)) {
  const name = seg.match(/css-c224f2">([^<]+)<\/div>/)?.[1];
  const svg = seg.match(/<svg[\s\S]*?<\/svg>/)?.[0];
  if (name && svg) icons.set(name, svg);
}

// Lucide-namn utan direkt ID26-motsvarighet:
const ALIAS = {
  AlertTriangle: "TriangleAlertIcon",
  BarChart3: "ChartBarIcon",
  CheckCircle2: "CircleCheckIcon",
  Filter: "FunnelIcon",
  Info: "CircleInfoIcon",
  Loader2: "LoaderCircleIcon",
  MoreHorizontal: "EllipsisIcon",
  Trash2: "TrashIcon",
  XCircle: "CircleXIcon",
};

// --- 2. Vilka ikoner används i src/? ---
function* tsFiles(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* tsFiles(p);
    else if (/\.tsx?$/.test(e.name)) yield p;
  }
}
const used = new Map(); // exportnamn -> ID26-namn
const srcOf = new Map();
for (const file of tsFiles(join(root, "src"))) {
  const code = readFileSync(file, "utf8");
  for (const m of code.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']lucide-react["']/gs)) {
    for (const part of m[1].split(",")) {
      const orig = part
        .trim()
        .split(/\s+as\s+/)[0]
        .trim();
      if (!orig) continue;
      used.set(orig, ALIAS[orig] ?? `${orig}Icon`);
      srcOf.set(orig, file.replace(root, ""));
    }
  }
}

// --- 3. Omvandla SVG -> JSX ---
const ATTR = {
  "stroke-linecap": "strokeLinecap",
  "stroke-linejoin": "strokeLinejoin",
  "stroke-miterlimit": "strokeMiterlimit",
  "fill-rule": "fillRule",
  "clip-rule": "clipRule",
  "clip-path": "clipPath",
};
const toJsx = (svg, exportName) => {
  const fill = /WcbqgG_FillBased(?![\w]*StrokeBased)/.test(svg);
  let inner = svg.match(/<svg[^>]*>([\s\S]*)<\/svg>/)?.[1] ?? "";
  inner = inner.replace(/<defs>[\s\S]*?<\/defs>/, ""); // clipvägarna går rakt igenom 24x24 ändå
  inner = inner.replace(/<g clip-path="url\(#[^)]+\)">|<\/g>/g, "");
  inner = inner.replace(/<(\w+)((?:[^>"']|"[^"]*")*)\s*\/?>/g, (_m, tag, attrs) => {
    const kept = [...attrs.matchAll(/([\w-]+)="([^"]*)"/g)]
      .filter(([a]) => a !== "id")
      .map(([a, v]) => ` ${ATTR[a] ?? a}="${v}"`)
      .join("");
    return `<${tag}${kept} />`;
  });
  inner = inner.replace(/<\/path>|<\/rect>|<\/circle>|<\/line>/g, "");
  return fill
    ? `export const ${exportName} = createIcon(\n  <>\n${inner}\n  </>,\n  "${exportName}",\n  "fill",\n);`
    : `export const ${exportName} = createIcon(\n  <>\n${inner}\n  </>,\n  "${exportName}",\n);`;
};

const missing = [];
const blocks = [];
for (const name of [...used.keys()].sort()) {
  const cds = used.get(name);
  const svg = icons.get(cds);
  if (!svg) {
    missing.push(`${name} (letar ${cds})`);
    continue;
  }
  const aliasNote = ALIAS[name] ? ` // ID26: ${cds}` : "";
  blocks.push(`// ${name}${aliasNote} — källa: ${srcOf.get(name)}\n${toJsx(svg, name)}`);
}
if (missing.length) {
  console.error("SAKNAS i CDS-dumpen:\n" + missing.join("\n"));
  process.exit(1);
}

// --- 4. Skriv ikonmodulen + katalog ---
const header = `// Genererad av scripts/build-cds-icons.mjs — redigera inte för hand.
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

function createIcon(children: ReactNode, displayName: string, variant: "stroke" | "fill" = "stroke") {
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
`;

writeFileSync(join(root, "src/components/icons.tsx"), `${header}\n${blocks.join("\n\n")}\n`);
console.log(`Skrev ${blocks.length} ikoner -> src/components/icons.tsx`);

const catalog = [
  "# CDS ID26-ikoner — katalog",
  "",
  `Extraherad ur Storybook-dump (cdsicons.txt). Totalt **${icons.size}** ikoner.`,
  "Användning: lägg till ikonen i `scripts/build-cds-icons.mjs`-körningen (den upptäcker importer i `src/`)",
  'och importera den från `@/components/icons` med Lucide-namn, t.ex. `import { Camera } from "@/components/icons"`.',
  "",
  "## Alla ikoner i CDS ID26",
  "",
  [...icons.keys()]
    .sort()
    .map((n) => `- ${n}`)
    .join("\n"),
  "",
].join("\n");
writeFileSync(join(root, "docs/cds-icons.md"), catalog);
console.log(`Skrev katalog -> docs/cds-icons.md (${icons.size} ikoner)`);
