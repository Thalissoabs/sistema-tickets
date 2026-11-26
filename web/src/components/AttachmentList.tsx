import { apiAssetUrl } from "../api/client";
import { formatBytes } from "../lib/attachments";
import { formatDateTime } from "../lib/format";
import type { Attachment } from "../types";

export function AttachmentList({ attachments }: { attachments: Attachment[] }) {
  if (attachments.length === 0) return null;

  return (
    <ul className="attachment-list">
      {attachments.map((attachment) => (
        <li key={attachment.id} className="attachment">
          <span className="attachment__icon" aria-hidden="true">
            ↓
          </span>
          <div className="attachment__meta">
            <a href={apiAssetUrl(attachment.downloadUrl)} download={attachment.originalName}>
              {attachment.originalName}
            </a>
            <span className="muted">
              {formatBytes(attachment.size)} · {attachment.uploader.name} ·{" "}
              {formatDateTime(attachment.createdAt)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
