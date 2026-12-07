import Image from "next/image"
import Markdown, { type Components } from "react-markdown"

const diagramHeights = new Map([
  ["/diagrams/omlx/cache.png", { desktop: 416, mobile: 374 }],
  ["/diagrams/omlx/timing.png", { desktop: 257, mobile: 243 }],
  ["/diagrams/omlx/routes.png", { desktop: 298, mobile: 259 }],
  ["/diagrams/omlx/order.png", { desktop: 342, mobile: 326 }],
  ["/diagrams/pytorch-mps/reservation.png", { desktop: 284, mobile: 345 }],
  ["/diagrams/pytorch-mps/allocator-path.png", { desktop: 241, mobile: 369 }],
])

const components: Components = {
  img({ src, alt }) {
    if (typeof src !== "string") return null
    const heights = diagramHeights.get(src)
    if (!heights) return null

    return (
      <picture className="block">
        <source
          media="(max-width: 599px)"
          srcSet={src.replace(/\.png$/, "-mobile.png")}
          width={360}
          height={heights.mobile}
        />
        <Image src={src} alt={alt ?? ""} width={640} height={heights.desktop} unoptimized
          className="block h-auto w-full rounded-xl"
        />
      </picture>
    )
  },
  pre({ children }) {
    return (
      <pre tabIndex={0} className="overflow-x-auto rounded-lg border border-[color:color-mix(in_srgb,var(--violet)_30%,#28222b)] bg-[#151418] p-4 font-mono text-xs leading-relaxed text-foreground/90">
        {children}
      </pre>
    )
  },
}

export function ArticleContent({ markdown }: { markdown: string }) {
  return (
    <div className="space-y-5 text-base leading-[1.75] text-foreground/80
      [&>p:first-child]:text-lg [&>p:first-child]:leading-relaxed [&>p:first-child]:text-foreground/90
      [&_a]:text-[color:color-mix(in_srgb,var(--violet)_58%,white)] [&_a]:underline [&_a]:underline-offset-2
      [&_blockquote]:rounded-r-md [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--violet)]
      [&_blockquote]:bg-[color:color-mix(in_srgb,var(--violet)_10%,transparent)] [&_blockquote]:px-4 [&_blockquote]:py-3
      [&_h2]:border-t [&_h2]:border-white/10 [&_h2]:pt-7 [&_h2]:text-xl [&_h2]:font-semibold
      [&_h2]:tracking-tight [&_h2]:text-foreground
      [&_p_code]:rounded [&_p_code]:bg-white/[0.07] [&_p_code]:px-1 [&_p_code]:text-[0.85em] [&_p_code]:text-[color:color-mix(in_srgb,var(--violet)_40%,white)]
      [&_strong]:font-semibold [&_strong]:text-foreground">
      <Markdown skipHtml components={components}>{markdown}</Markdown>
    </div>
  )
}
