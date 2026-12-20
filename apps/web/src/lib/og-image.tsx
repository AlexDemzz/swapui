/* oxlint-disable shadcn/no-inline-styles -- Satori renders inline style objects to SVG, not DOM CSS classes. */
import interRegularData from "@fontsource/inter/files/inter-latin-400-normal.woff?inline";
import interMediumData from "@fontsource/inter/files/inter-latin-500-normal.woff?inline";
import interSemiBoldData from "@fontsource/inter/files/inter-latin-600-normal.woff?inline";
import jetbrainsMonoMediumData from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff?inline";
import { Resvg, initWasm as initResvg } from "@resvg/resvg-wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm?module";
import layoutWasm from "satori/layout.wasm?module";
import type { Font } from "satori/standalone";
import satori, { init as initSatori } from "satori/standalone";

import { installCommand } from "./frontends";
import type { Frontend } from "./frontends";
import { OG_HEIGHT, OG_WIDTH, truncateText } from "./og-meta";

// Matches apps/web/public/og.png (brand/og.html) and packages/ui/src/styles/globals.css (.dark).
const BG = "#09090b";
const SURFACE = "#141417";
const FOREGROUND = "#fcfcfc";
const MUTED_LIGHT = "#d4d4d8";
const MUTED = "#a1a1aa";
const SUBTLE = "#71717a";
const CTA_TEXT = "#18181b";
const FALLBACK_MARK_FILL = "rgba(255, 255, 255, 0.16)";

// Exact vector paths from brand/swapui-lockup.svg.
const LOCKUP_MARK_D =
  "M35 1.4 57 14.102Q60 15.834 60 19.298V44.702Q60 48.166 57 49.898L35 62.6Q32 64.332 29 62.6L7 49.898Q4 48.166 4 44.702L4 19.298Q4 15.834 7 14.102L29 1.4Q32 -0.332 35 1.4ZM8 23.917V44.702Q8 45.856 9 46.434L27 56.826Q28.732 57.826 29.732 56.094Q30 55.63 30 55.094V34.309Q30 33.155 29 32.577L11 22.185Q10.134 21.685 9.451 21.868Q8.768 22.051 8.268 22.917Q8 23.381 8 23.917ZM31 4.865 13 15.257Q12.134 15.757 11.951 16.44Q11.768 17.123 12.268 17.989Q12.536 18.453 13 18.721L31 29.113Q32 29.691 33 29.113L51 18.721Q51.866 18.221 52.049 17.538Q52.232 16.855 51.732 15.989Q51.464 15.525 51 15.257L33 4.865Q32 4.287 31 4.865Z";
const LOCKUP_WORD_D =
  "M218 13Q87 13 2 -78L93 -161Q150 -97 215 -97Q250 -97 268.5 -112.5Q287 -128 287 -151Q287 -165 280.5 -175.0Q274 -185 253.5 -194.0Q233 -203 192 -212Q122 -229 88.0 -254.0Q54 -279 43.0 -310.0Q32 -341 32 -374Q32 -442 83.5 -487.5Q135 -533 226 -533Q289 -533 334.0 -514.0Q379 -495 419 -443L321 -368Q302 -398 278.5 -411.0Q255 -424 229 -424Q201 -424 182.5 -413.0Q164 -402 164 -378Q164 -365 176.0 -352.5Q188 -340 234 -328Q310 -309 350.0 -283.5Q390 -258 405.0 -226.0Q420 -194 420 -155Q420 -107 393.5 -69.0Q367 -31 321.5 -9.0Q276 13 218 13Z M595 0 433 -520H591L658 -225Q662 -206 666.5 -185.5Q671 -165 674 -146Q680 -186 691 -226L767 -520H922L1003 -226Q1014 -186 1020 -146Q1023 -165 1027.5 -185.5Q1032 -206 1036 -225L1108 -520H1255L1093 0H947L862 -296Q850 -335 844 -374Q841 -355 837.0 -335.0Q833 -315 828 -296L750 0Z M1492 13Q1421 13 1362.5 -23.5Q1304 -60 1269.5 -121.5Q1235 -183 1235 -258Q1235 -314 1255.0 -363.5Q1275 -413 1310.0 -450.5Q1345 -488 1391.5 -509.5Q1438 -531 1492 -531Q1560 -531 1598.0 -505.5Q1636 -480 1657 -438V-520H1791V0H1660V-85Q1639 -41 1600.5 -14.0Q1562 13 1492 13ZM1514 -109Q1559 -109 1591.5 -129.5Q1624 -150 1642.0 -184.0Q1660 -218 1660 -258Q1660 -299 1642.0 -333.0Q1624 -367 1591.5 -388.0Q1559 -409 1514 -409Q1471 -409 1438.5 -388.5Q1406 -368 1388.0 -334.0Q1370 -300 1370 -259Q1370 -220 1388.0 -185.5Q1406 -151 1438.5 -130.0Q1471 -109 1514 -109Z M1856 200V-520H1989V-436Q2010 -479 2048.5 -505.0Q2087 -531 2155 -531Q2209 -531 2255.5 -509.5Q2302 -488 2337.0 -450.5Q2372 -413 2392.0 -363.5Q2412 -314 2412 -258Q2412 -183 2377.5 -121.5Q2343 -60 2285.0 -23.5Q2227 13 2155 13Q2088 13 2050.0 -11.5Q2012 -36 1991 -77V200ZM2133 -109Q2176 -109 2208.5 -130.0Q2241 -151 2259.0 -185.5Q2277 -220 2277 -259Q2277 -300 2259.0 -334.0Q2241 -368 2208.5 -388.5Q2176 -409 2133 -409Q2089 -409 2056.0 -388.0Q2023 -367 2005.0 -333.0Q1987 -299 1987 -258Q1987 -218 2005.0 -184.0Q2023 -150 2056.0 -129.5Q2089 -109 2133 -109Z M2750 13Q2665 13 2601.0 -21.5Q2537 -56 2502.0 -117.5Q2467 -179 2467 -259V-700H2607V-274Q2607 -200 2642.5 -157.5Q2678 -115 2750 -115Q2822 -115 2857.5 -157.5Q2893 -200 2893 -274V-700H3033V-259Q3033 -179 2998.0 -117.5Q2963 -56 2899.5 -21.5Q2836 13 2750 13Z M3098 0V-700H3238V0Z";

const decodeDataUri = (dataUri: string): ArrayBuffer => {
  const base64 = dataUri.slice(dataUri.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.codePointAt(index) ?? 0;
  }
  return bytes.buffer;
};

let fontsCache: Font[] | undefined;
const getFonts = (): Font[] => {
  fontsCache ??= [
    {
      name: "Inter",
      data: decodeDataUri(interRegularData),
      weight: 400,
      style: "normal",
    },
    {
      name: "Inter",
      data: decodeDataUri(interMediumData),
      weight: 500,
      style: "normal",
    },
    {
      name: "Inter",
      data: decodeDataUri(interSemiBoldData),
      weight: 600,
      style: "normal",
    },
    {
      name: "JetBrains Mono",
      data: decodeDataUri(jetbrainsMonoMediumData),
      weight: 500,
      style: "normal",
    },
  ];
  return fontsCache;
};

const WASM_READY = Symbol.for("swapui.og.wasmReady");

const initResvgOnce = async () => {
  try {
    await initResvg(resvgWasm);
  } catch (error: unknown) {
    if (
      !(error instanceof Error && error.message.includes("Already initialized"))
    ) {
      throw error;
    }
  }
};

const initAllWasm = async () => {
  await Promise.all([initSatori(layoutWasm), initResvgOnce()]);
};

const ensureWasm = () => {
  const scope = globalThis as Record<symbol, Promise<void> | undefined>;
  scope[WASM_READY] ??= initAllWasm();
  return scope[WASM_READY];
};

export const bytesToDataUri = (bytes: Uint8Array, contentType: string) => {
  const chunkSize = 0x80_00;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCodePoint(
      ...bytes.subarray(offset, offset + chunkSize)
    );
  }
  return `data:${contentType};base64,${btoa(binary)}`;
};

const titleFontSize = (title: string) => {
  if (title.length <= 16) {
    return 54;
  }
  if (title.length <= 28) {
    return 44;
  }
  if (title.length <= 44) {
    return 38;
  }
  return 32;
};

const descriptionLimit = (title: string) => {
  if (title.length <= 20) {
    return 112;
  }
  if (title.length <= 40) {
    return 88;
  }
  return 76;
};

const commandFontSize = (commandLength: number) => {
  if (commandLength <= 34) {
    return 17;
  }
  if (commandLength <= 46) {
    return 15.5;
  }
  return 14;
};

const clipCommand = (command: string, maxLength: number) =>
  command.length <= maxLength ? command : `${command.slice(0, maxLength - 1)}…`;

export type OgCardItem = Pick<
  Frontend,
  "slug" | "title" | "description" | "authorHandle"
>;

const OgCard = ({
  item,
  coverDataUri,
}: {
  item: OgCardItem;
  coverDataUri: string | null;
}) => {
  const title = truncateText(item.title, 66);
  const description = truncateText(item.description, descriptionLimit(title));
  const authorHandle = clipCommand(item.authorHandle, 39);
  const fullCommand = installCommand(item.slug);
  const showInstallHint = fullCommand.length <= 34;
  const commandSize = commandFontSize(fullCommand.length);
  // 55 chars fits SLUG_MAX (40) cleanly at 14px mono without truncating real slugs.
  const command = clipCommand(fullCommand, 58);

  return (
    <div
      style={{
        width: OG_WIDTH,
        height: OG_HEIGHT,
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        boxSizing: "border-box",
        backgroundColor: BG,
        backgroundImage:
          "radial-gradient(circle at 74% 46%, rgba(255, 255, 255, 0.075) 0%, rgba(255, 255, 255, 0.015) 42%, rgba(9, 9, 11, 0) 70%)",
        color: FOREGROUND,
        fontFamily: "Inter",
        // Extra bottom padding keeps the CTA above X/Twitter's bottom-left card title pill.
        padding: "48px 48px 64px 52px",
        gap: 40,
        overflow: "hidden",
      }}
    >
      {/* Left column: brand lockup, badge, title, author, summary and primary CTA. */}
      <div
        style={{
          width: 460,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <svg
            width={154}
            height={35}
            viewBox="0 -700 4025 918.75"
            fill={FOREGROUND}
            style={{ flexShrink: 0 }}
          >
            <path
              transform="translate(-43.75 -700) scale(10.9375)"
              fillRule="evenodd"
              d={LOCKUP_MARK_D}
            />
            <path transform="translate(775.5 0)" d={LOCKUP_WORD_D} />
          </svg>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 14,
            minWidth: 0,
          }}
        >
          <div
            style={{
              fontSize: titleFontSize(title),
              fontWeight: 600,
              lineHeight: 1.08,
              letterSpacing: "-0.025em",
              color: FOREGROUND,
              overflowWrap: "break-word",
              wordBreak: "break-word",
            }}
          >
            {title}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              fontSize: authorHandle.length > 24 ? 17 : 20,
              fontWeight: 400,
              color: SUBTLE,
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            <span style={{ flexShrink: 0 }}>by</span>
            <span
              style={{
                color: MUTED_LIGHT,
                fontWeight: 500,
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              @{authorHandle}
            </span>
          </div>

          {description ? (
            <div
              style={{
                fontSize: 21,
                fontWeight: 400,
                lineHeight: 1.4,
                color: MUTED,
                marginTop: 2,
                overflowWrap: "break-word",
                wordBreak: "break-word",
              }}
            >
              {description}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 10,
            height: 54,
            padding: "0 24px 0 26px",
            borderRadius: 999,
            backgroundColor: FOREGROUND,
            color: CTA_TEXT,
            fontSize: 21,
            fontWeight: 600,
            letterSpacing: "-0.015em",
            whiteSpace: "nowrap",
          }}
        >
          <span>Install on swapui.com</span>
          <svg
            width={20}
            height={20}
            viewBox="0 0 24 24"
            fill="none"
            stroke={CTA_TEXT}
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </div>
      </div>

      {/* Right column: uncropped 16:10 item preview + one-command install strip. */}
      <div
        style={{
          width: 600,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 16,
        }}
      >
        <div
          style={{
            width: 600,
            height: 375,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 16,
            overflow: "hidden",
            backgroundColor: SURFACE,
            border: "1px solid rgba(255, 255, 255, 0.14)",
            boxShadow: "0 28px 72px rgba(0, 0, 0, 0.72)",
          }}
        >
          {coverDataUri ? (
            <img
              src={coverDataUri}
              alt=""
              width={600}
              height={375}
              style={{
                width: 600,
                height: 375,
                objectFit: "cover",
              }}
            />
          ) : (
            <svg
              width={96}
              height={96}
              viewBox="0 0 64 64"
              fill={FALLBACK_MARK_FILL}
            >
              <path fillRule="evenodd" d={LOCKUP_MARK_D} />
            </svg>
          )}
        </div>

        <div
          style={{
            width: 600,
            height: 50,
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            boxSizing: "border-box",
            padding: "0 18px",
            gap: 14,
            borderRadius: 12,
            backgroundColor: SURFACE,
            border: "1px solid rgba(255, 255, 255, 0.1)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minWidth: 0,
              fontFamily: "JetBrains Mono",
              fontSize: commandSize,
              fontWeight: 500,
              color: FOREGROUND,
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            <span style={{ color: SUBTLE, flexShrink: 0 }}>$</span>
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {command}
            </span>
          </div>
          {showInstallHint ? (
            <span
              style={{
                fontFamily: "Inter",
                fontSize: 14,
                fontWeight: 500,
                color: SUBTLE,
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              1-command install
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export const renderItemOgPng = async (
  item: OgCardItem,
  coverDataUri: string | null
): Promise<Uint8Array> => {
  await ensureWasm();
  const svg = await satori(<OgCard item={item} coverDataUri={coverDataUri} />, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: getFonts(),
  });
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: OG_WIDTH },
  });
  try {
    const rendered = resvg.render();
    try {
      return rendered.asPng();
    } finally {
      rendered.free();
    }
  } finally {
    resvg.free();
  }
};
