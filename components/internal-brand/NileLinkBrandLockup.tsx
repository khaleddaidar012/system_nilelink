import Image from "next/image"

type LockupProps = {
  tone?: "on-dark" | "on-light"
  compact?: boolean
  wordmarkHidden?: boolean
  size?: "sm" | "md" | "lg"
  className?: string
}

const markSizes = {
  sm: "h-9 w-9",
  md: "h-10 w-10",
  lg: "h-12 w-12",
} as const

const wordmarkHeights = {
  sm: "h-4",
  md: "h-[18px]",
  lg: "h-[22px]",
} as const

const subtitleSizes = {
  sm: "text-[8px]",
  md: "text-[9px]",
  lg: "text-[11px]",
} as const

export function NileLinkBrandLockup({
  tone = "on-dark",
  compact = false,
  wordmarkHidden = false,
  size = "md",
  className = "",
}: LockupProps) {
  const wordmarkSrc =
    tone === "on-dark"
      ? "/brand/nilelink/logos/wordmark-en-on-dark.svg"
      : "/brand/nilelink/logos/wordmark-en-on-light.svg"
  const subtitleColor =
    tone === "on-dark"
      ? "text-white/85"
      : "text-[#16273B]/75 dark:text-white/80"

  return (
    <span className={`inline-flex shrink-0 items-center gap-2.5 select-none ${className}`} dir="ltr">
      <Image
        src="/brand/nilelink/logos/mark-primary.svg"
        alt={compact || wordmarkHidden ? "NileLink Logistics" : ""}
        width={555}
        height={555}
        priority
        className={`${markSizes[size]} shrink-0 object-contain`}
      />
      {!compact && (
        <span aria-hidden={wordmarkHidden} className={`inline-flex flex-col justify-center leading-none transition-opacity duration-200 motion-reduce:transition-none ${wordmarkHidden ? "opacity-0" : "opacity-100"}`}>
          <Image
            src={wordmarkSrc}
            alt="NileLink Logistics"
            width={572}
            height={92}
            priority
            className={`${wordmarkHeights[size]} w-auto object-contain`}
          />
          <span
            aria-hidden="true"
            className="my-1 block h-[2px] w-full rounded-full bg-[#D96B38]"
          />
          <span
            aria-hidden="true"
            className={`flex w-full justify-between font-bold uppercase leading-none ${subtitleSizes[size]} ${subtitleColor}`}
          >
            {"LOGISTICS".split("").map((letter, idx) => (
              <span key={idx}>{letter}</span>
            ))}
          </span>
        </span>
      )}
    </span>
  )
}
