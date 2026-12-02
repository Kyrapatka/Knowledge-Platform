import type { ReactNode } from "react";

const unsafeURLText = /[\p{Cc}\p{Bidi_Control}]/u;

function externalURL(value: string) {
  const authority = /^https?:\/\/([^/?#]+)(?=[/?#]|$)/i.exec(value)?.[1];
  if (
    !authority ||
    authority.includes("@") ||
    value.includes("\\") ||
    /\s/u.test(value)
  ) {
    return null;
  }
  try {
    if (unsafeURLText.test(decodeURIComponent(value))) return null;
    const url = new URL(value);
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname &&
      url.origin !== window.location.origin &&
      !url.username &&
      !url.password
    ) {
      return url;
    }
  } catch {
    // Keep the label readable when its destination is invalid.
  }
  return null;
}

export function ExternalMarkdownLink({
  href,
  title,
  children,
}: {
  href?: string;
  title?: string;
  children?: ReactNode;
}) {
  const url = href ? externalURL(href) : null;
  if (!url) return <span>{children}</span>;
  return (
    <a href={url.href} title={title} target="_blank" rel="noopener noreferrer">
      {children} (<bdi dir="ltr">{url.host}</bdi>)
    </a>
  );
}
