import { readFileSync } from "node:fs"
import { join } from "node:path"
import Link from "next/link"
import Image from "next/image"
import { ArticleContent } from "@/components/ArticleContent"
import type { Post } from "@/lib/blogData"

function renderPara(text: string, highlight?: string): React.ReactNode {
  if (!highlight || !text.includes(highlight)) return text
  const parts = text.split(highlight)
  return parts.flatMap((part, i) =>
    i < parts.length - 1
      ? [part, <span key={i} className="font-semibold text-[var(--violet)]">{highlight}</span>]
      : [part],
  )
}

export function BlogPost({ post }: { post: Post }) {
  const markdown = post.markdownFile
    ? readFileSync(join(process.cwd(), "content", "posts", post.markdownFile), "utf8")
    : null

  return (
    <article>
      <Link href="/blog" className="text-sm text-foreground/40 transition-colors hover:text-foreground/70">
        ← Writing
      </Link>

      <h1 className={markdown
        ? "mt-7 text-[2.125rem] font-semibold leading-[1.12] tracking-tight sm:text-[2.625rem]"
        : "mt-6 text-2xl font-semibold tracking-tight"}>
        {post.title}
      </h1>
      <p className={markdown ? "mt-3 text-sm text-foreground/55" : "mt-2 text-sm text-foreground/40"}>{post.date}</p>
      {post.source && (
        <a href={post.source.url} className="mt-3 inline-block text-sm font-medium text-[color:color-mix(in_srgb,var(--violet)_58%,white)] underline underline-offset-2">
          {post.source.label} ↗
        </a>
      )}

      {markdown ? (
        <div className="mt-7">
          <ArticleContent markdown={markdown} />
        </div>
      ) : (
        <div className="mt-7 space-y-5 text-[15px] leading-[1.75] text-foreground/75">
          {post.paragraphs?.map((para, i) => (
            <p key={i}>{renderPara(para, post.highlight)}</p>
          ))}
        </div>
      )}

      {post.image && (
        <figure className="mt-10">
          <Image
            src={post.image}
            alt={post.imageCaption ?? "Photo"}
            width={1200}
            height={1600}
            className="w-full rounded-lg object-cover ring-1 ring-white/10"
          />
          {post.imageCaption && (
            <figcaption className="mt-2 text-xs italic text-foreground/40">{post.imageCaption}</figcaption>
          )}
        </figure>
      )}
    </article>
  )
}
