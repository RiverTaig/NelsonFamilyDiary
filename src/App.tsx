import { useEffect, useRef, useState, type FormEvent } from "react";
import { db, mutate, photoUrl, type DiaryPage, type Photo } from "./api";
import { orderPhotos } from "./diary-order";
import { IMAGE_FILE_ACCEPT, prepareUploadImage } from "./upload-image";

const sample: DiaryPage = {
  id: "preview",
  page_number: 1,
  title: "A place for every memory",
  entry_date: "",
  transcript:
    "Soon, these pages will hold your family’s own words.\n\nEach handwritten page will appear beside its transcription, preserving both the story and the handwriting that made it yours. Family photographs can be added along the way.\n\nThis is a preview of the reader, not a transcription from the diary.",
  needs_review: false,
  revision: 1,
};
const pageLabel = (page: DiaryPage) =>
  page.page_label || String(page.page_number).padStart(2, "0");
function Highlight({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const parts = text.split(
    new RegExp(
      `(${query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`,
      "gi",
    ),
  );
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === query.trim().toLowerCase() ? (
          <mark key={i}>{part}</mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
export default function App() {
  const [pages, setPages] = useState<DiaryPage[]>([]),
    [photos, setPhotos] = useState<Photo[]>([]);
  const [selected, setSelected] = useState(""),
    [query, setQuery] = useState(""),
    [reviewOnly, setReviewOnly] = useState(false);
  const [loading, setLoading] = useState(!!db),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [passcode, setPasscode] = useState(""),
    [inputCode, setInputCode] = useState(""),
    [unlock, setUnlock] = useState(false);
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(sample),
    [busy, setBusy] = useState(false);
  const [slide, setSlide] = useState(0),
    [caption, setCaption] = useState(""),
    [importing, setImporting] = useState(false);
  const [original, setOriginal] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState("");
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 800px)").matches,
  );
  const [entryPicker, setEntryPicker] = useState(false);
  const [mobileView, setMobileView] = useState<"text" | "images">("text");
  const pickerRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 800px)");
    const changed = () => setMobile(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    if (mobile) {
      setReviewOnly(false);
      setPasscode("");
      setEditing(false);
      setUnlock(false);
      setImporting(false);
      setOriginal(null);
    } else setEntryPicker(false);
  }, [mobile]);
  useEffect(() => {
    if (entryPicker) pickerRef.current?.showModal();
    else pickerRef.current?.close();
  }, [entryPicker]);
  const fileRef = useRef<HTMLInputElement>(null),
    scanRef = useRef<HTMLInputElement>(null);
  async function refresh() {
    if (!db) return;
    const [p, m] = await Promise.all([
      db.from("diary_pages").select("*").order("page_number"),
      db.from("diary_photos").select("*").order("created_at"),
    ]);
    if (p.error || m.error)
      throw new Error(
        "The diary could not be loaded. Please check the connection and try again.",
      );
    setPages(p.data);
    setPhotos(m.data);
    setSelected((prev) =>
      p.data.some((v) => v.id === prev) ? prev : p.data[0]?.id || "",
    );
  }
  useEffect(() => {
    refresh()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  const preview = !db;
  const all = preview ? [sample] : pages;
  const filtered = all.filter(
    (p) =>
      (!reviewOnly || p.needs_review) &&
      `${p.title} ${p.entry_date} ${p.transcript} ${p.page_label || p.page_number}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const page = all.find((p) => p.id === selected) || all[0];
  const images = orderPhotos(photos.filter((p) => p.page_id === page?.id));
  const current = images[slide];
  useEffect(() => {
    setSlide(0);
    setEditing(false);
    setOriginal(null);
  }, [selected]);
  async function perform(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }
  function select(id: string) {
    if (editing && !window.confirm("Discard your unsaved changes?")) return;
    setSelected(id);
    setEntryPicker(false);
    if (mobile) {
      setMobileView("text");
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }
  async function unlockEditor(e: FormEvent) {
    e.preventDefault();
    await perform(async () => {
      await mutate("verify", inputCode);
      setPasscode(inputCode);
      setInputCode("");
      setUnlock(false);
      setNotice("Family editing is unlocked for this visit.");
    });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    await perform(async () => {
      await mutate("update", passcode, { page: draft });
      await refresh();
      setEditing(false);
      setNotice("Your changes have been saved.");
    });
  }
  async function upload(file: File, isScan = false, pageId = page?.id) {
    if (!pageId) throw new Error("Choose a diary page first.");
    try {
      const image = await prepareUploadImage(file, () =>
        setUploadStatus("Converting HEIC photo…"),
      );
      setUploadStatus("Uploading photograph…");
      const data = await mutate("prepare-upload", passcode, {
        page_id: pageId,
        mime: image.type,
        is_scan: isScan,
        caption,
      });
      const result = await db!.storage
        .from("diary-images")
        .uploadToSignedUrl(data.path, data.token, image, {
          contentType: image.type,
        });
      if (result.error)
        throw new Error("The image upload failed. Please try again.");
      await mutate("finish-upload", passcode, { photo_id: data.photo_id });
      await refresh();
      setCaption("");
      setSlide(0);
      setNotice(
        isScan
          ? "The original scan has been added."
          : "Your photograph has been added.",
      );
    } finally {
      setUploadStatus("");
    }
  }
  async function createPage(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const scan = scanRef.current?.files?.[0];
    await perform(async () => {
      let preparedScan: File | undefined;
      try {
        if (scan)
          preparedScan = await prepareUploadImage(scan, () =>
            setUploadStatus("Converting HEIC photo…"),
          );
      } finally {
        setUploadStatus("");
      }
      const data = await mutate("create", passcode, {
        page_number: Number(form.get("page_number")),
        title: form.get("title"),
        entry_date: form.get("entry_date"),
        transcript: form.get("transcript"),
      });
      await refresh();
      setSelected(data.id);
      setImporting(false);
      if (preparedScan) await upload(preparedScan, true, data.id);
      setNotice(
        "Page added. Its initial transcription is preserved separately.",
      );
    });
  }
  return (
    <div className="site">
      <header>
        <a className="brand" href="#" onClick={(e) => e.preventDefault()}>
          <span className="brand-mark">
            N<span>✧</span>
          </span>
          <span>
            NELSON <b>FAMILY DIARY</b>
          </span>
        </a>
        <button
          className="mobile-only browse-button"
          onClick={() => setEntryPicker(true)}
        >
          Browse entries
        </button>
        {!mobile && (
          <button
            className="family-button"
            onClick={() => {
              if (passcode) {
                setPasscode("");
                setEditing(false);
                setNotice("Family editing is locked.");
              } else setUnlock(true);
            }}
          >
            {passcode ? "⌑ Lock editing" : "⌑ Family access"}
          </button>
        )}
      </header>
      <section className="intro">
        <div className="eyebrow">OUR WORDS. OUR HISTORY.</div>
        <h1>A life in her own words.</h1>
        <p>
          A family diary, lovingly preserved. Read the stories, explore the
          <br className="desktop" /> handwriting, and keep our memories close.
        </p>
        <div className="intro-rule">
          <span>✧</span>
        </div>
      </section>
      <main>
        {preview && (
          <div className="banner">
            A first look at the family diary{" "}
            <span>
              Connect Supabase and add the first scanned page to begin.
            </span>
          </div>
        )}
        {error && (
          <div role="alert" className="alert">
            {error}{" "}
            <button onClick={() => perform(refresh)}>Retry connection</button>
            <button aria-label="Dismiss error" onClick={() => setError("")}>
              ×
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className="notice">
            {notice}
            <button aria-label="Dismiss message" onClick={() => setNotice("")}>
              ×
            </button>
          </div>
        )}
        <div className="workspace">
          <aside>
            <div className="contents-heading">
              <h2>The diary</h2>
              <span>
                {all.length} {all.length === 1 ? "page" : "pages"}
              </span>
            </div>
            <label className="search">
              <span aria-hidden="true">⌕</span>
              <input
                aria-label="Search diary"
                placeholder="Search the memories…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button aria-label="Clear search" onClick={() => setQuery("")}>
                  ×
                </button>
              )}
            </label>
            <label className="review-filter">
              <input
                type="checkbox"
                checked={reviewOnly}
                onChange={(e) => setReviewOnly(e.target.checked)}
              />{" "}
              Needs a second look
            </label>
            <nav aria-label="Diary pages">
              {loading ? (
                <p className="empty">Opening the diary…</p>
              ) : filtered.length ? (
                filtered.map((p) => (
                  <button
                    className={`page-link ${page?.id === p.id ? "active" : ""}`}
                    key={p.id}
                    onClick={() => select(p.id)}
                  >
                    <span className="page-number">{pageLabel(p)}</span>
                    <span>
                      <strong>
                        <Highlight text={p.title} query={query} />
                      </strong>
                      <small>
                        {p.entry_date || "Date to be discovered"}
                        {p.needs_review ? " · Review needed" : ""}
                      </small>
                    </span>
                    <span className="arrow">›</span>
                  </button>
                ))
              ) : (
                <p className="empty">
                  {all.length
                    ? "No matching pages. Try another word."
                    : "The first chapter is still to come."}
                </p>
              )}
            </nav>
            {passcode && (
              <button className="add-page" onClick={() => setImporting(true)}>
                ＋ Add a diary page
              </button>
            )}
            <div className="aside-note">
              <span>✧</span>
              <p>
                Small moments.
                <br />A whole family’s story.
              </p>
            </div>
          </aside>
          <article>
            {page ? (
              <>
                <div className="entry-heading">
                  <div>
                    <div className="eyebrow">
                      THE FAMILY ARCHIVE <span>/</span> PAGE {pageLabel(page)}
                    </div>
                    <h2>{page.title}</h2>
                    <p>
                      {page.entry_date || "An undated memory"}
                      {page.needs_review && (
                        <span className="review-badge">
                          Needs a second look
                        </span>
                      )}
                    </p>
                  </div>
                  {passcode && !editing && (
                    <button
                      onClick={() => {
                        setDraft(page);
                        setEditing(true);
                      }}
                    >
                      Edit page ↗
                    </button>
                  )}
                </div>
                <div
                  className="mobile-only reading-switch"
                  aria-label="Reading view"
                >
                  <button
                    aria-pressed={mobileView === "text"}
                    onClick={() => setMobileView("text")}
                  >
                    Read entry
                  </button>
                  <button
                    aria-pressed={mobileView === "images"}
                    onClick={() => setMobileView("images")}
                  >
                    Photos & scan{images.length ? ` (${images.length})` : ""}
                  </button>
                </div>
                <div className={`reader mobile-view-${mobileView}`}>
                  <section className="image-panel" aria-label="Page images">
                    <div className="scan-frame">
                      {current ? (
                        <a
                          href={photoUrl(current)}
                          target="_blank"
                          rel="noreferrer"
                          title="Open full-size image"
                        >
                          <img
                            src={photoUrl(current)}
                            alt={
                              current.caption ||
                              (current.is_scan
                                ? `Original scan of diary page ${pageLabel(page)}`
                                : "Family photograph")
                            }
                          />
                        </a>
                      ) : (
                        <div className="scan-placeholder">
                          <span className="paper-icon">✎</span>
                          <h3>The handwriting belongs here.</h3>
                          <p>
                            {preview
                              ? "Your original diary scan will appear in this space."
                              : "No scan has been added to this page yet."}
                          </p>
                          <div className="faux-lines" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="carousel-bar">
                      <div>
                        <span className="eyebrow">
                          {current?.is_scan
                            ? "ORIGINAL DIARY SCAN"
                            : current
                              ? "FAMILY PHOTOGRAPH"
                              : "THE ORIGINAL PAGE"}
                        </span>
                        <p>
                          {current?.caption ||
                            (preview
                              ? "A window into the past"
                              : "Preserving every handwritten word")}
                        </p>
                      </div>
                      <div className="carousel-controls">
                        <button
                          aria-label="Previous image"
                          disabled={images.length < 2}
                          onClick={() =>
                            setSlide(
                              (slide - 1 + images.length) % images.length,
                            )
                          }
                        >
                          ←
                        </button>
                        <span>
                          {images.length ? slide + 1 : 0} / {images.length}
                        </span>
                        <button
                          aria-label="Next image"
                          disabled={images.length < 2}
                          onClick={() => setSlide((slide + 1) % images.length)}
                        >
                          →
                        </button>
                      </div>
                    </div>
                    {images.length > 1 && (
                      <div className="thumbnails">
                        {images.map((p, i) => (
                          <button
                            key={p.id}
                            aria-label={`Show ${p.is_scan ? "scan" : "photo"} ${i + 1}`}
                            aria-pressed={slide === i}
                            onClick={() => setSlide(i)}
                          >
                            <img src={photoUrl(p)} alt="" />
                          </button>
                        ))}
                      </div>
                    )}
                    {passcode && (
                      <div className="photo-upload">
                        <label>
                          Photo caption
                          <input
                            value={caption}
                            onChange={(e) => setCaption(e.target.value)}
                            maxLength={300}
                            disabled={busy}
                            placeholder="Who or what is in this photograph?"
                          />
                        </label>
                        <input
                          ref={fileRef}
                          type="file"
                          accept={IMAGE_FILE_ACCEPT}
                          disabled={busy}
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f)
                              perform(() =>
                                upload(f, !images.some((p) => p.is_scan)),
                              );
                            e.target.value = "";
                          }}
                        />
                        <button
                          disabled={busy}
                          onClick={() => fileRef.current?.click()}
                        >
                          {images.some((p) => p.is_scan)
                            ? "＋ Add a family photograph"
                            : "＋ Add the original scan"}
                        </button>
                        {uploadStatus && <p role="status">{uploadStatus}</p>}
                        <small>
                          JPEG, PNG, WebP, HEIC or HEIF · Up to 12 MB
                        </small>
                      </div>
                    )}
                  </section>
                  <section className="transcription">
                    <div className="transcript-label">
                      <span className="eyebrow">TRANSCRIPTION</span>
                      <span>Made for reading</span>
                    </div>
                    {editing ? (
                      <form onSubmit={save} className="edit-form">
                        <label>
                          Title
                          <input
                            required
                            maxLength={160}
                            value={draft.title}
                            onChange={(e) =>
                              setDraft({ ...draft, title: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Date as written
                          <input
                            maxLength={120}
                            value={draft.entry_date}
                            onChange={(e) =>
                              setDraft({ ...draft, entry_date: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Diary text
                          <textarea
                            required
                            rows={16}
                            maxLength={50000}
                            value={draft.transcript}
                            onChange={(e) =>
                              setDraft({ ...draft, transcript: e.target.value })
                            }
                          />
                        </label>
                        <label className="check-label">
                          <input
                            type="checkbox"
                            checked={draft.needs_review}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                needs_review: e.target.checked,
                              })
                            }
                          />{" "}
                          Needs a second look
                        </label>
                        <div className="button-row">
                          <button className="primary" disabled={busy}>
                            {busy ? "Saving…" : "Save changes"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="diary-text">
                        <Highlight text={page.transcript} query={query} />
                      </div>
                    )}
                    {page.page_notes && (
                      <details className="page-notes">
                        <summary>About this transcription</summary>
                        <p>{page.page_notes}</p>
                      </details>
                    )}
                    <div className="transcript-foot">
                      <span>✧</span>
                      <p>
                        Her handwriting. Her memories.
                        <br />
                        Preserved for the generations to come.
                      </p>
                    </div>
                    {passcode && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          perform(async () => {
                            const data = await mutate("original", passcode, {
                              page_id: page.id,
                            });
                            setOriginal(data.transcript);
                          })
                        }
                      >
                        View preserved original transcription
                      </button>
                    )}
                    {original !== null && (
                      <div className="original">
                        <h3>Preserved original transcription</h3>
                        <p>{original}</p>
                        <button onClick={() => setOriginal(null)}>
                          Close original
                        </button>
                      </div>
                    )}
                  </section>
                </div>
                <div className="entry-navigation">
                  <button
                    disabled={all.indexOf(page) === 0}
                    onClick={() => select(all[all.indexOf(page) - 1].id)}
                  >
                    ← Previous page
                  </button>
                  <span>PAGE {pageLabel(page)}</span>
                  <button
                    disabled={all.indexOf(page) === all.length - 1}
                    onClick={() => select(all[all.indexOf(page) + 1].id)}
                  >
                    Next page →
                  </button>
                </div>
              </>
            ) : (
              <div className="empty-state">
                <span>✧</span>
                <h2>
                  {loading
                    ? "Opening the diary…"
                    : "Every story begins with a page."}
                </h2>
                <p>
                  {loading
                    ? "Gathering the family memories."
                    : "The archive is ready for the first diary scan and transcription."}
                </p>
                {passcode && (
                  <button
                    className="primary"
                    onClick={() => setImporting(true)}
                  >
                    Add the first page
                  </button>
                )}
              </div>
            )}
          </article>
        </div>
      </main>
      {mobile && (
        <>
          <div
            className="mobile-entry-navigation"
            aria-label="Entry navigation"
          >
            <button
              aria-label="Previous entry"
              disabled={!page || all.indexOf(page) === 0}
              onClick={() => select(all[all.indexOf(page) - 1].id)}
            >
              ← Previous
            </button>
            <button onClick={() => setEntryPicker(true)} disabled={!page}>
              Page {page ? pageLabel(page) : "…"} ▴
            </button>
            <button
              aria-label="Next entry"
              disabled={!page || all.indexOf(page) === all.length - 1}
              onClick={() => select(all[all.indexOf(page) + 1].id)}
            >
              Next →
            </button>
          </div>
          <dialog
            ref={pickerRef}
            className="entry-picker"
            aria-labelledby="picker-title"
            onCancel={() => setEntryPicker(false)}
            onClose={() => setEntryPicker(false)}
          >
            <div className="picker-heading">
              <h2 id="picker-title">Choose an entry</h2>
              <button
                autoFocus
                aria-label="Close entry picker"
                onClick={() => setEntryPicker(false)}
              >
                ×
              </button>
            </div>
            <label className="picker-search">
              Search stories or page numbers
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="A name, place, or page number…"
              />
            </label>
            <div className="picker-summary">
              <span>{filtered.length} entries</span>
              {query && (
                <button onClick={() => setQuery("")}>Clear search</button>
              )}
            </div>
            <div className="picker-results">
              {loading ? (
                <p>Opening the diary…</p>
              ) : filtered.length ? (
                filtered.map((p) => (
                  <button
                    key={p.id}
                    className={`page-link ${page?.id === p.id ? "active" : ""}`}
                    aria-current={page?.id === p.id ? "page" : undefined}
                    onClick={() => select(p.id)}
                  >
                    <span className="page-number">{pageLabel(p)}</span>
                    <span>
                      <strong>
                        <Highlight text={p.title} query={query} />
                      </strong>
                      <small>{p.entry_date || "An undated memory"}</small>
                    </span>
                    <span className="arrow">›</span>
                  </button>
                ))
              ) : (
                <p className="empty">
                  No matching entries. Try another name, place, or page number.
                </p>
              )}
            </div>
            <p className="picker-note">
              To edit entries or add photos, open the diary on a desktop.
            </p>
          </dialog>
        </>
      )}
      <footer>
        <span>NELSON FAMILY DIARY</span>
        <div>
          <p>Keeping our stories in the family.</p>
          <a href={`${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`}>
            Open-source notices
          </a>
        </div>
        <span>
          Preserved with love <b>✧</b>
        </span>
      </footer>
      {unlock && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="unlock-title"
          >
            <button
              className="close"
              aria-label="Close family access"
              onClick={() => {
                setUnlock(false);
                setInputCode("");
              }}
            >
              ×
            </button>
            <div className="eyebrow">A LITTLE HELP FROM FAMILY</div>
            <h2 id="unlock-title">Keep the memories growing.</h2>
            <p>
              Enter the family passcode to correct a transcription or add a
              photograph.
            </p>
            <form onSubmit={unlockEditor}>
              <label>
                Family passcode
                <input
                  autoFocus
                  required
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                />
              </label>
              <button className="primary" disabled={busy}>
                {busy ? "Checking…" : "Unlock family editing"}
              </button>
            </form>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
      {importing && (
        <div className="modal-backdrop">
          <section
            className="modal import-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-title"
          >
            <button
              className="close"
              aria-label="Close new page"
              disabled={busy}
              onClick={() => setImporting(false)}
            >
              ×
            </button>
            <div className="eyebrow">GROW THE ARCHIVE</div>
            <h2 id="import-title">Add a diary page.</h2>
            <p>
              Paste the transcription of a scanned page. Use [unclear] wherever
              the handwriting needs a second look. The initial text is saved as
              a protected original.
            </p>
            <form onSubmit={createPage}>
              <div className="form-columns">
                <label>
                  Page number
                  <input
                    name="page_number"
                    required
                    type="number"
                    min="1"
                    max="10000"
                    defaultValue={
                      Math.max(0, ...pages.map((p) => p.page_number)) + 1
                    }
                  />
                </label>
                <label>
                  Date as written
                  <input
                    name="entry_date"
                    maxLength={120}
                    placeholder="Optional"
                  />
                </label>
              </div>
              <label>
                Title
                <input name="title" required maxLength={160} />
              </label>
              <label>
                Original transcription
                <textarea
                  name="transcript"
                  required
                  rows={8}
                  maxLength={50000}
                />
              </label>
              <label>
                Original scan (optional)
                <input
                  ref={scanRef}
                  type="file"
                  accept={IMAGE_FILE_ACCEPT}
                  disabled={busy}
                />
              </label>
              {uploadStatus && <p role="status">{uploadStatus}</p>}
              <button className="primary" disabled={busy}>
                {busy ? "Adding page…" : "Preserve this page"}
              </button>
            </form>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
