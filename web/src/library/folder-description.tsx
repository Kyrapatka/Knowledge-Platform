import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ExternalMarkdownLink } from "../external-markdown-link";

export function FolderDescription({
  value,
  compact = false,
}: {
  value: string;
  compact?: boolean;
}) {
  return (
    <div className={`folder-description-text ${compact ? "compact" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ExternalMarkdownLink,
          img: ({ alt }) => <span>{alt || ""}</span>,
        }}
      >
        {value}
      </ReactMarkdown>
    </div>
  );
}
