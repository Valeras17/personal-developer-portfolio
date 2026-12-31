"use client";

import { useCallback, useEffect, useState } from "react";
import type { ContactMessageDto } from "@portfolio/shared";
import {
  deleteAdminContactMessage,
  fetchAdminContactMessages,
  formatAdminErrorMessage,
  formatUtcDateTime,
  updateAdminContactReadState,
} from "@/lib/admin-content-api";
import { useAdminAuth } from "./AdminAuthContext";

type ReadFilter = "all" | "unread" | "read";

const PAGE_LIMIT = 20;

export function AdminMessagesView() {
  const { client } = useAdminAuth();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ReadFilter>("all");
  const [page, setPage] = useState(1);

  const [messages, setMessages] = useState<ContactMessageDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadMessages = useCallback(
    async (targetFilter: ReadFilter = filter, targetPage: number = page) => {
      setLoading(true);
      setLoadError(null);

      const isReadParam =
        targetFilter === "unread" ? false : targetFilter === "read" ? true : undefined;

      const res = await fetchAdminContactMessages(client, {
        isRead: isReadParam,
        page: targetPage,
        limit: PAGE_LIMIT,
      });

      if (!res.ok) {
        if (res.error.status === 401) {
          setLoading(false);
          return;
        }
        setLoadError(formatAdminErrorMessage(res.error, "Unable to load contact messages."));
        setLoading(false);
        return;
      }

      setMessages(res.data.messages);
      setUnreadCount(res.data.unreadCount);
      setTotalCount(res.data.pagination.total);
      setTotalPages(res.data.pagination.totalPages);
      setSelectedId((prev) => {
        if (prev && res.data.messages.some((m) => m.id === prev)) {
          return prev;
        }
        return res.data.messages[0]?.id ?? null;
      });
      setLoading(false);
    },
    [client, filter, page],
  );

  useEffect(() => {
    void loadMessages(filter, page);
  }, [filter, page, loadMessages]);

  const handleChangeFilter = (next: ReadFilter) => {
    if (next === filter) return;
    setBanner(null);
    setConfirmDeleteId(null);
    setFilter(next);
    setPage(1);
  };

  const handleToggleRead = async (message: ContactMessageDto) => {
    if (busyId) return;
    setBanner(null);
    setBusyId(message.id);

    const nextIsRead = !message.isRead;
    try {
      const res = await updateAdminContactReadState(client, message.id, nextIsRead);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to update message read status."),
        });
        return;
      }

      setBanner({
        kind: "success",
        text: nextIsRead
          ? `Marked "${message.subject}" as read.`
          : `Marked "${message.subject}" as unread.`,
      });
      await loadMessages(filter, page);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (message: ContactMessageDto) => {
    if (busyId) return;
    setBanner(null);
    setBusyId(message.id);

    try {
      const res = await deleteAdminContactMessage(client, message.id);
      if (!res.ok) {
        if (res.error.status === 401) return;
        setBanner({
          kind: "error",
          text: formatAdminErrorMessage(res.error, "Unable to delete message."),
        });
        return;
      }

      setConfirmDeleteId(null);
      setBanner({ kind: "success", text: `Deleted message "${message.subject}".` });
      const nextPage = messages.length === 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      await loadMessages(filter, nextPage);
    } finally {
      setBusyId(null);
    }
  };

  const selectedMessage = selectedId ? (messages.find((m) => m.id === selectedId) ?? null) : null;

  return (
    <div className="admin-page">
      <header className="admin-page__header admin-page__header--row">
        <div className="admin-page__header-copy">
          <h1 className="admin-page__title">Messages</h1>
          <p className="admin-page__subtitle">
            Visitor inquiries submitted through /contact. {unreadCount} unread across the inbox.
          </p>
        </div>

        <button
          type="button"
          className="btn-secondary"
          onClick={() => void loadMessages(filter, page)}
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh inbox"}
        </button>
      </header>

      {banner && (
        <div
          className={`form-banner form-banner--${banner.kind}`}
          role={banner.kind === "error" ? "alert" : "status"}
          aria-live={banner.kind === "error" ? "assertive" : "polite"}
        >
          <p className="form-banner__text">
            {banner.kind === "error" ? "Error: " : ""}
            {banner.text}
          </p>
        </div>
      )}

      <div className="admin-list-toolbar">
        <div className="admin-filter-group" role="group" aria-label="Filter messages by read state">
          <button
            type="button"
            className="admin-filter-btn"
            aria-pressed={filter === "all"}
            onClick={() => handleChangeFilter("all")}
          >
            All
          </button>
          <button
            type="button"
            className="admin-filter-btn"
            aria-pressed={filter === "unread"}
            onClick={() => handleChangeFilter("unread")}
          >
            Unread ({unreadCount})
          </button>
          <button
            type="button"
            className="admin-filter-btn"
            aria-pressed={filter === "read"}
            onClick={() => handleChangeFilter("read")}
          >
            Read
          </button>
        </div>

        {!loading && !loadError && (
          <span className="admin-section-list__desc">
            Showing {messages.length} of {totalCount} {totalCount === 1 ? "message" : "messages"}
          </span>
        )}
      </div>

      {loading && (
        <div className="surface-sheet admin-sheet" role="status" aria-live="polite">
          <p className="admin-sheet__title">Loading inbox…</p>
        </div>
      )}

      {!loading && loadError && (
        <div className="form-banner form-banner--error admin-alert-row" role="alert">
          <p className="form-banner__text">Error: {loadError}</p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void loadMessages(filter, page)}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && messages.length === 0 && (
        <section className="state-notice" aria-label="Empty inbox">
          <h2 className="state-notice__title">
            {filter === "all"
              ? "No contact messages yet"
              : filter === "unread"
                ? "No unread messages"
                : "No read messages"}
          </h2>
          <p className="state-notice__description">
            {filter === "all"
              ? "Inquiries submitted through the public /contact form will appear here."
              : "Switch the filter above to inspect other messages."}
          </p>
        </section>
      )}

      {!loading && !loadError && messages.length > 0 && (
        <div className="admin-inbox-grid">
          <section className="surface-sheet admin-inbox-list-panel" aria-label="Message list">
            <ul className="admin-inbox-list">
              {messages.map((msg) => {
                const isSelected = msg.id === selectedMessage?.id;
                return (
                  <li key={msg.id} className="admin-inbox-list__item">
                    <button
                      type="button"
                      className={`admin-inbox-row${isSelected ? " admin-inbox-row--selected" : ""}${!msg.isRead ? " admin-inbox-row--unread" : ""}`}
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => {
                        setSelectedId(msg.id);
                        setConfirmDeleteId(null);
                      }}
                    >
                      <div className="admin-inbox-row__top">
                        <span className="admin-inbox-row__sender">{msg.name}</span>
                        <span
                          className={`admin-status-badge ${msg.isRead ? "admin-status-badge--draft" : "admin-status-badge--featured"}`}
                        >
                          {msg.isRead ? "Read" : "Unread"}
                        </span>
                      </div>
                      <span className="admin-inbox-row__subject">{msg.subject}</span>
                      <span className="admin-inbox-row__date">
                        {formatUtcDateTime(msg.createdAt)} UTC
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {totalPages > 1 && (
              <nav className="admin-pagination" aria-label="Inbox pagination">
                <button
                  type="button"
                  className="btn-secondary admin-compact-btn"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="admin-section-list__desc">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  className="btn-secondary admin-compact-btn"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </nav>
            )}
          </section>

          {selectedMessage && (
            <article
              className="surface-sheet admin-sheet admin-inbox-detail"
              aria-labelledby="admin-message-detail-heading"
            >
              <header className="admin-inbox-detail__header">
                <div className="admin-project-row-title">
                  <h2 id="admin-message-detail-heading" className="admin-sheet__title">
                    {selectedMessage.subject}
                  </h2>
                  <span
                    className={`admin-status-badge ${selectedMessage.isRead ? "admin-status-badge--draft" : "admin-status-badge--featured"}`}
                  >
                    {selectedMessage.isRead ? "Read" : "Unread"}
                  </span>
                </div>

                <dl className="admin-kv-grid">
                  <div className="admin-kv-item">
                    <dt>From</dt>
                    <dd>{selectedMessage.name}</dd>
                  </div>
                  <div className="admin-kv-item">
                    <dt>Email</dt>
                    <dd>
                      <a href={`mailto:${selectedMessage.email}`} className="admin-inline-link">
                        {selectedMessage.email}
                      </a>
                    </dd>
                  </div>
                  <div className="admin-kv-item">
                    <dt>Received (UTC)</dt>
                    <dd>{formatUtcDateTime(selectedMessage.createdAt)}</dd>
                  </div>
                  <div className="admin-kv-item">
                    <dt>Read status</dt>
                    <dd>
                      {selectedMessage.isRead && selectedMessage.readAt
                        ? `Read ${formatUtcDateTime(selectedMessage.readAt)} UTC`
                        : "Unread"}
                    </dd>
                  </div>
                </dl>
              </header>

              <div className="admin-inbox-body">
                <p className="admin-inbox-body__text">{selectedMessage.message}</p>
              </div>

              <div className="admin-item-actions">
                <button
                  type="button"
                  className="btn-primary admin-compact-btn"
                  onClick={() => void handleToggleRead(selectedMessage)}
                  disabled={busyId !== null}
                >
                  {busyId === selectedMessage.id
                    ? "Updating…"
                    : selectedMessage.isRead
                      ? "Mark as unread"
                      : "Mark as read"}
                </button>

                {confirmDeleteId === selectedMessage.id ? (
                  <>
                    <button
                      type="button"
                      className="btn-danger admin-compact-btn"
                      onClick={() => void handleDelete(selectedMessage)}
                      disabled={busyId === selectedMessage.id}
                    >
                      {busyId === selectedMessage.id ? "Deleting…" : "Confirm delete"}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary admin-compact-btn"
                      onClick={() => setConfirmDeleteId(null)}
                      disabled={busyId === selectedMessage.id}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary admin-compact-btn"
                    onClick={() => setConfirmDeleteId(selectedMessage.id)}
                    disabled={busyId !== null}
                  >
                    Delete message
                  </button>
                )}
              </div>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
