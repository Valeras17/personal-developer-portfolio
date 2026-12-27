import { useState } from "react";
import { AdminApiClient } from "./api-client.js";
import styles from "./AdminCms.module.css";
import type { CmsPermission, ContactMessageDto, MessageStatus } from "./types.js";

interface InboxSectionProps {
  api: AdminApiClient;
  permissions: ReadonlySet<CmsPermission>;
  messages: ContactMessageDto[];
  onRefresh: () => Promise<void>;
  onNotify: (kind: "success" | "error", text: string) => void;
}

const STATUS_LABELS: Record<MessageStatus, string> = {
  new: "New",
  read: "Read",
  replied: "Replied",
  archived: "Archived",
};

export function InboxSection({
  api,
  permissions,
  messages,
  onRefresh,
  onNotify,
}: InboxSectionProps) {
  const canWrite = permissions.has("inbox:write");
  const canDelete = permissions.has("inbox:delete");

  const [filter, setFilter] = useState<"all" | MessageStatus>("all");
  const [selectedId, setSelectedId] = useState<string | null>(messages[0]?.id ?? null);
  const [busy, setBusy] = useState(false);

  const filtered = messages.filter((m) => (filter === "all" ? true : m.messageStatus === filter));
  const selected = messages.find((m) => m.id === selectedId) ?? filtered[0] ?? null;

  const handleStatusChange = async (id: string, nextStatus: MessageStatus) => {
    if (!canWrite) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/messages/${id}`, {
        method: "PATCH",
        body: { messageStatus: nextStatus },
      });
      await onRefresh();
      onNotify("success", `Marked message as ${STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to update message status.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canDelete) return;
    setBusy(true);
    try {
      await api.requestJson(`/api/admin/messages/${id}`, { method: "DELETE" });
      if (selectedId === id) setSelectedId(null);
      await onRefresh();
      onNotify("success", "Deleted contact message.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to delete message.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="inbox-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h1 id="inbox-heading" className={styles.sectionTitle}>
            Contact inbox
          </h1>
          <p className={styles.sectionHint}>
            Local submissions from the public contact form. Replies are sent outside the CMS and
            tracked manually via message status.
          </p>
        </div>
      </div>

      <div className={styles.splitGrid}>
        <div className={styles.panel}>
          <div className={styles.listToolbar}>
            <div className={styles.segmented} role="tablist" aria-label="Filter messages by status">
              {(["all", "new", "read", "replied", "archived"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={filter === status}
                  className={`${styles.segmentedItem} ${
                    filter === status ? styles.segmentedItemActive : ""
                  }`}
                  onClick={() => setFilter(status)}
                >
                  {status === "all" ? "All" : STATUS_LABELS[status]}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <p className={styles.emptyText}>No contact messages match this filter.</p>
          ) : (
            <ul className={styles.recordList}>
              {filtered.map((msg) => (
                <li
                  key={msg.id}
                  className={`${styles.recordRow} ${styles.recordRowInteractive} ${
                    selected?.id === msg.id ? styles.recordRowSelected : ""
                  }`}
                  onClick={() => setSelectedId(msg.id)}
                >
                  <div className={styles.recordPrimary}>
                    <span className={styles.recordTitle}>
                      {msg.subject || "(No subject)"}
                    </span>
                    <span className={styles.recordSub}>
                      {msg.senderName} · {new Date(msg.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <span
                    className={`${styles.statusText} ${
                      msg.messageStatus === "new"
                        ? styles.statusDraft
                        : msg.messageStatus === "replied"
                          ? styles.statusPublished
                          : styles.statusNeutral
                    }`}
                  >
                    {STATUS_LABELS[msg.messageStatus]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={styles.panel}>
          {!selected ? (
            <p className={styles.emptyText}>Select a message from the inbox to inspect details.</p>
          ) : (
            <div>
              <h2 className={styles.subHeading}>{selected.subject || "(No subject)"}</h2>
              <p className={styles.recordSub}>
                From {selected.senderName} ({selected.senderEmail}) · Received{" "}
                {new Date(selected.createdAt).toLocaleString()}
              </p>

              <p className={styles.messageBody}>{selected.body}</p>

              <div className={styles.dividerSection}>
                <div className={styles.actionRow} style={{ paddingTop: 0 }}>
                  {canWrite && (
                    <label className={styles.field} style={{ minWidth: "12rem" }}>
                      <span className={styles.label}>Message status</span>
                      <select
                        className={styles.select}
                        disabled={busy}
                        value={selected.messageStatus}
                        onChange={(e) =>
                          void handleStatusChange(selected.id, e.target.value as MessageStatus)
                        }
                      >
                        <option value="new">New</option>
                        <option value="read">Read</option>
                        <option value="replied">Replied</option>
                        <option value="archived">Archived</option>
                      </select>
                    </label>
                  )}

                  {canDelete && (
                    <button
                      type="button"
                      className={styles.btnDanger}
                      style={{ alignSelf: "flex-end" }}
                      disabled={busy}
                      onClick={() => void handleDelete(selected.id)}
                    >
                      Delete message
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
