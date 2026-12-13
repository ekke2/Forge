import { cn } from "@/lib/utils";

interface ForgeMarkProps extends React.SVGProps<SVGSVGElement> {
  /** Render the spark — the "." of "F.". Defaults to true. */
  spark?: boolean;
  /** Class for the spark path. Defaults to the current text colour. */
  sparkClassName?: string;
}

/**
 * The Forge mark: a geometric "F" struck from a bar of metal, with a spark
 * flying off — read together as "F.". The original paths are kept intact;
 * only the colouring is themed. Drawn in `currentColor` so it adapts to any
 * surface.
 */
export function ForgeMark({
  spark = true,
  sparkClassName,
  className,
  ...props
}: ForgeMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("h-5 w-5", className)}
      {...props}
    >
      <path
        d="M9 7.5C9 6.67157 9.67157 6 10.5 6H22.5C23.3284 6 24 6.67157 24 7.5C24 8.32843 23.3284 9 22.5 9H12V14H19.5C20.3284 14 21 14.6716 21 15.5C21 16.3284 20.3284 17 19.5 17H12V25C12 25.8284 11.3284 26.5 10.5 26.5C9.67157 26.5 9 25.8284 9 25V7.5Z"
        fill="currentColor"
      />
      {spark && (
        <path
          d="M23.5 18.5L27 22L23.5 25.5L20 22L23.5 18.5Z"
          fill="currentColor"
          className={sparkClassName}
        />
      )}
    </svg>
  );
}

const CHIP_SIZES = {
  xs: "h-5 w-5 rounded-[5px] [&_svg]:h-[15px] [&_svg]:w-[15px]",
  sm: "h-6 w-6 rounded-[6px] [&_svg]:h-[18px] [&_svg]:w-[18px]",
  md: "h-7 w-7 rounded-[7px] [&_svg]:h-[21px] [&_svg]:w-[21px]",
  lg: "h-10 w-10 rounded-[10px] [&_svg]:h-[30px] [&_svg]:w-[30px]",
} as const;

export type ForgeChipSize = keyof typeof CHIP_SIZES;

/**
 * Brand signature chip: the F. mark centred in a compact, subtly rounded
 * clay square. The F is warm ivory; the spark is struck in graphite so the
 * "F." still reads as two parts, like the original two-tone mark.
 */
export function ForgeChip({
  size = "sm",
  className,
}: {
  size?: ForgeChipSize;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center bg-clay-soft text-[#F7F3EA] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),inset_0_-1px_0_rgba(0,0,0,0.14)]",
        CHIP_SIZES[size],
        className,
      )}
    >
      <ForgeMark sparkClassName="text-[#2B2F2B]" />
    </span>
  );
}

const WORDMARK_SIZES: Record<ForgeChipSize, string> = {
  xs: "text-[13px]",
  sm: "text-[15px]",
  md: "text-[17px]",
  lg: "text-[22px]",
};

/** Brand signature: chip + "Forge" wordmark, optically aligned. */
export function Logo({
  className,
  size = "sm",
  withWordmark = true,
  wordmarkClassName,
}: {
  className?: string;
  size?: ForgeChipSize;
  withWordmark?: boolean;
  wordmarkClassName?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center",
        size === "lg" ? "gap-2.5" : "gap-2",
        className,
      )}
    >
      <ForgeChip size={size} />
      {withWordmark && (
        <span
          className={cn(
            "font-semibold leading-none tracking-[-0.025em] text-foreground",
            WORDMARK_SIZES[size],
            wordmarkClassName,
          )}
        >
          Forge
        </span>
      )}
    </span>
  );
}
